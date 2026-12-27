'use strict';
// Things a page needs you to decide: leaving with unsaved text, opening another app, a login box, sharing the screen,
// choosing a passkey. The question is drawn by the Sultan window; everything waits for the answer without blocking.
const { ipcMain, webContents, desktopCapturer, shell } = require('electron');
const crypto = require('node:crypto');

// Windows can be tricked through these, so no page may ever open them (the same idea as Chrome's own list)
const NEVER = /^(https?|file|data|blob|javascript|vbscript|about|chrome|chrome-extension|view-source|ws|wss|ftp|res|shell|disk|disks|afp|hcp|mk|nntp|ie\.http|ms-help|ms-msdt|ms-officecmd|ms-appinstaller|ms-cxh|ms-cxh-full|search|search-ms|vnd\.ms\.radio|sultan.*):/i;

module.exports = function createPageAsks({ app, win, fromUI, recentGesture, lastLink, sameSite, isLocal, T, notify }) {
  const waiting = new Map(); // id -> { resolve, owner }
  const generations = new WeakMap(); // each page has a new token when it leaves
  const watched = new WeakSet();
  let session = {};
  let admissions = new WeakMap();
  const recentQuestions = 6, questionWindowMs = 30000;
  function siteLabel(value) {
    try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) ? u.origin : ''; }
    catch { return ''; }
  }
  // Keep the modal queue and permission bar from competing for attention on one tab.
  // Distinct questions of one type may queue; duplicate questions and excessive repeats are declined.
  function claimQuestion(contents, group, kind) {
    if (!contents) return () => {};
    if (!current(ownerOf(contents))) return null;
    let state = admissions.get(contents);
    if (!state) { state = { active: new Map(), recent: [] }; admissions.set(contents, state); }
    const now = Date.now();
    state.recent = state.recent.filter(t => now - t < questionWindowMs);
    if (state.active.size >= 3 || state.active.has(kind) || [...state.active.values()].some(g => g !== group) || state.recent.length >= recentQuestions) return null;
    state.recent.push(now);
    state.active.set(kind, group);
    let released = false;
    return () => { if (!released) { released = true; state.active.delete(kind); } };
  }
  function ownerOf(contents) {
    if (contents?.on && !watched.has(contents)) watchTab(contents);
    if (contents && !generations.has(contents)) generations.set(contents, {});
    return { contents, page: contents && generations.get(contents), session, window: win() };
  }
  function current(owner) {
    const { contents, page, window } = owner;
    return owner.session === session && !!window && !window.isDestroyed() && win() === window &&
      (!contents || (!contents.isDestroyed?.() && generations.get(contents) === page));
  }
  function cancel(contents) {
    generations.set(contents, {});
    admissions.delete(contents);
    for (const [id, pending] of waiting) if (pending.owner.contents === contents) {
      waiting.delete(id); pending.release(); pending.resolve(null);
    }
  }
  function ask(kind, data, owner = ownerOf()) {
    if (!current(owner)) return Promise.resolve(null);
    const release = claimQuestion(owner.contents, 'modal', kind);
    if (!release) return Promise.resolve(null);
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      waiting.set(id, { resolve, owner, release });
      try { owner.window.webContents.send('ask', { id, kind, ...data, ...(owner.contents ? { wcId: owner.contents.id } : {}) }); }
      catch { waiting.delete(id); release(); resolve(null); }
    }).then((answer) => current(owner) ? answer : null);
  }
  ipcMain.on('ask-answer', (e, id, answer) => {
    if (!fromUI(e) || !waiting.has(id)) return;
    const pending = waiting.get(id); waiting.delete(id); pending.release();
    pending.resolve(current(pending.owner) ? answer ?? null : null);
  });

  /* ---- "Leave this page?" ---- */
  // The engine wants an answer at once and can't wait, so the page stays first. If you choose to leave, it is let go
  // and what you were doing is done again.
  const mayLeave = new Map(), leaving = new Map();
  function onUnload(contents, e) {
    if (Date.now() - (mayLeave.get(contents.id) || 0) < 10000) return e.preventDefault(); // here this means: leave
    if (leaving.has(contents.id)) return;
    const owner = ownerOf(contents);
    leaving.set(contents.id, owner);
    const link = lastLink(contents);
    ask('leave', { site: siteLabel(contents.getURL()) }, owner).then((leave) => {
      if (leaving.get(contents.id) === owner) leaving.delete(contents.id);
      if (!leave || !current(owner)) return;
      mayLeave.set(contents.id, Date.now());
      const w = win();
      if (link) contents.loadURL(link, { httpReferrer: contents.getURL() }).catch(() => {});
      else if (w && !w.isDestroyed()) w.webContents.send('leave-again', contents.id);
    });
  }

  /* ---- email programs and other apps ---- */
  async function external(contents, url) {
    if (NEVER.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url) || url.length > 2048 || !recentGesture(contents)) return;
    const owner = ownerOf(contents);
    if (!current(owner)) return;
    if (!/^(mailto|tel):/i.test(url)) {
      const site = siteLabel(contents.getURL());
      const name = app.getApplicationNameForProtocol(url) || url.split(':')[0];
      if (!(await ask('app', { site, name: name.slice(0, 80) }, owner))) return;
    }
    if (!current(owner)) return;
    if (process.env.SULTAN_TEST_EXTERNAL) { console.log('EXTERNAL ' + url); return; } // automated tests only
    shell.openExternal(url).catch(() => notify(T('No app on this PC can open this link.')));
  }

  // A download that is a program
  const keepProgram = (page, name, contents) => ask('program', { site: siteLabel(page), name: name.slice(0, 120) }, ownerOf(contents));

  /* ---- login boxes (routers, company sites, proxies) ---- */
  const goingTo = new Map(); // tab id -> address of the page being opened
  app.on('login', (e, contents, details, info, callback) => {
    if (!contents || contents.isDestroyed()) return;
    e.preventDefault();
    const page = goingTo.get(contents.id) || contents.getURL();
    // Pictures and frames from another site can't ask for a password
    if (!info.isProxy && !sameSite(page, details.url)) return callback();
    const owner = ownerOf(contents);
    ask('login', { host: info.isProxy ? info.host + (info.port ? ':' + info.port : '') : siteLabel(details.url), proxy: !!info.isProxy, plain: !info.isProxy && /^http:/.test(details.url) && !isLocal(info.host) }, owner)
      .then((a) => (a && current(owner) ? callback(String(a.user), String(a.password)) : callback()));
  });

  /* ---- sharing the screen ---- */
  async function share(request, callback) {
    const frame = request.frame;
    const contents = frame && webContents.fromFrame(frame);
    if (!contents || contents.isDestroyed() || !recentGesture(contents) || !/^https:|^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(contents.getURL())) return callback(null);
    const owner = ownerOf(contents);
    // Asked for separately, so a window that can't be captured never hides the screens
    const get = (type) => {
      let timer;
      return Promise.race([desktopCapturer.getSources({ types: [type], thumbnailSize: { width: 240, height: 150 } }),
        new Promise((r) => { timer = setTimeout(() => r([]), 5000); })]).catch(() => []).finally(() => clearTimeout(timer));
    };
    const screens = await get('screen');
    if (!current(owner)) return callback(null);
    const sources = [...screens, ...await get('window')];
    if (!current(owner)) return callback(null);
    const shown = sources.slice(0, 40).map((s) => ({ id: s.id, name: s.name.slice(0, 80), picture: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL() }));
    const id = await ask('share', { site: siteLabel(contents.getURL()), sources: shown }, owner);
    const source = current(owner) && sources.find((s) => s.id === id);
    callback(source ? { video: source } : null);
  }

  /* ---- alert, confirm, prompt ---- */
  const talks = new Map(); // tab id -> { count, quiet, open }
  ipcMain.on('sultan:dialog', (e, kind, text, value) => {
    const contents = e.sender, w = win();
    if (contents.getType() !== 'webview' || !w || w.isDestroyed()) { e.returnValue = 'native'; return; }
    // Frames from other sites get none, as in Chrome
    let own = false; try { own = !!e.senderFrame && e.senderFrame.origin === contents.mainFrame.origin; } catch { /* gone */ }
    const talk = talks.get(contents.id) || { count: 0, quiet: false, open: 0 };
    talks.set(contents.id, talk);
    if (!own || talk.quiet || !['alert', 'confirm', 'prompt'].includes(kind)) { e.returnValue = null; return; }
    const owner = ownerOf(contents);
    talk.open++; talk.count++;
    const site = siteLabel(contents.getURL());
    ask('talk', { wcId: contents.id, site, type: kind, text: String(text), value: String(value), again: talk.count > 1 }, owner).then((a) => {
      talk.open--; if (!current(owner)) a = null;
      if (a && a.quiet) talk.quiet = true;
      try { e.returnValue = kind === 'prompt' ? (a && typeof a.value === 'string' ? a.value : null) : !!(a && a.yes); } catch { /* the page is gone */ }
    });
  });

  /* ---- passkeys ---- */
  // Windows shows its own window, but when a security key holds several accounts for a site, Sultan has to ask which
  // one. Without an answer the engine cancels the sign-in.
  async function passkey(e, details, callback) {
    e.preventDefault();
    const { accounts } = details;
    const owner = ownerOf();
    const id = accounts.length === 1 ? accounts[0].credentialId : await ask('passkey', { site: details.relyingPartyId, accounts: accounts.map((a) => ({ id: a.credentialId, name: String(a.name || a.displayName || '').slice(0, 120) })) }, owner);
    if (id && current(owner)) callback(String(id)); else callback();
  }

  // Company and government sites that know you by a certificate. Left alone, the engine would hand your first one, with
  // your name in it, to any site that asks.
  app.on('select-client-certificate', (e, contents, host, list, callback) => {
    e.preventDefault();
    const url = 'https://' + host; // it comes as host:port
    if (!contents || contents.isDestroyed() || !sameSite(goingTo.get(contents.id) || contents.getURL(), url)) return callback();
    const owner = ownerOf(contents);
    ask('passkey', { site: siteLabel(url), accounts: list.map((c) => ({ id: c.fingerprint, name: c.subjectName + ' (' + c.issuerName + ')' })) }, owner)
      .then((id) => { const c = current(owner) && list.find((x) => x.fingerprint === id); if (c) callback(c); else callback(); });
  });

  function watchTab(contents) {
    if (watched.has(contents)) return;
    watched.add(contents);
    function departed() {
      cancel(contents);
      talks.delete(contents.id);
      leaving.delete(contents.id);
    }
    contents.on('will-prevent-unload', (e) => onUnload(contents, e));
    contents.on('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isSameDocument) { departed(); goingTo.set(contents.id, e.url); }
    });
    contents.on('did-navigate', () => { departed(); goingTo.delete(contents.id); mayLeave.delete(contents.id); });
    function gone() { departed(); goingTo.delete(contents.id); mayLeave.delete(contents.id); }
    contents.on('render-process-gone', gone);
    contents.once('destroyed', gone);
  }

  return {
    talking: (contents) => !!talks.get(contents.id)?.open, external, keepProgram, closeAnyway: () => ask('close', {}), sendAgain: (contents) => ask('again', { site: siteLabel(contents?.getURL()) }, ownerOf(contents)), claimQuestion,
    watchSession(ses) { ses.on('select-webauthn-account', passkey); ses.setDisplayMediaRequestHandler((request, callback) => { share(request, callback).catch(() => callback(null)); }); },
    watchTab,
    forget() {
      session = {}; admissions = new WeakMap();
      for (const pending of waiting.values()) { pending.release(); pending.resolve(null); }
      waiting.clear(); talks.clear(); goingTo.clear(); mayLeave.clear(); leaving.clear();
    },
  };
};
