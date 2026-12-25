'use strict';
// Things a page needs you to decide: leaving with unsaved text, opening another app, a login box, sharing the screen,
// choosing a passkey. The question is drawn by the Sultan window; everything waits for the answer without blocking.
const { ipcMain, webContents, desktopCapturer, shell } = require('electron');
const crypto = require('node:crypto');

// Windows can be tricked through these, so no page may ever open them (the same idea as Chrome's own list)
const NEVER = /^(https?|file|data|blob|javascript|vbscript|about|chrome|chrome-extension|view-source|ws|wss|ftp|res|shell|disk|disks|afp|hcp|mk|nntp|ie\.http|ms-help|ms-msdt|ms-officecmd|ms-appinstaller|ms-cxh|ms-cxh-full|search|search-ms|vnd\.ms\.radio|sultan.*):/i;

module.exports = function createPageAsks({ app, win, fromUI, recentGesture, lastLink, sameSite, isLocal, T, notify }) {
  const waiting = new Map(); // id -> resolve
  function ask(kind, data) {
    const w = win();
    if (!w || w.isDestroyed()) return Promise.resolve(null);
    const id = crypto.randomUUID();
    return new Promise((resolve) => { waiting.set(id, resolve); w.webContents.send('ask', { id, kind, ...data }); });
  }
  ipcMain.on('ask-answer', (e, id, answer) => { if (!fromUI(e) || !waiting.has(id)) return; const done = waiting.get(id); waiting.delete(id); done(answer ?? null); });

  /* ---- "Leave this page?" ---- */
  // The engine wants an answer at once and can't wait, so the page stays first. If you choose to leave, it is let go
  // and what you were doing is done again.
  const mayLeave = new Map(), leaving = new Set();
  function onUnload(contents, e) {
    if (Date.now() - (mayLeave.get(contents.id) || 0) < 10000) return e.preventDefault(); // here this means: leave
    if (leaving.has(contents.id)) return;
    leaving.add(contents.id);
    const link = lastLink(contents);
    ask('leave', { wcId: contents.id }).then((leave) => {
      leaving.delete(contents.id);
      if (!leave || contents.isDestroyed()) return;
      mayLeave.set(contents.id, Date.now());
      const w = win();
      if (link) contents.loadURL(link, { httpReferrer: contents.getURL() }).catch(() => {});
      else if (w && !w.isDestroyed()) w.webContents.send('leave-again', contents.id);
    });
  }

  /* ---- email programs and other apps ---- */
  async function external(contents, url) {
    if (NEVER.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url) || url.length > 2048 || !recentGesture(contents)) return;
    if (!/^(mailto|tel):/i.test(url)) {
      let site = '';
      try { site = new URL(contents.getURL()).hostname; } catch { /* a page of its own */ }
      const name = app.getApplicationNameForProtocol(url) || url.split(':')[0];
      if (!(await ask('app', { site, name: name.slice(0, 80) }))) return;
    }
    if (process.env.SULTAN_TEST_EXTERNAL) { console.log('EXTERNAL ' + url); return; } // automated tests only
    shell.openExternal(url).catch(() => notify(T('No app on this PC can open this link.')));
  }

  // A download that is a program
  const keepProgram = (contents, name) => { let site = ''; try { site = new URL(contents.getURL()).hostname; } catch { /* a page of its own */ } return ask('program', { site, name: name.slice(0, 120) }); };

  /* ---- login boxes (routers, company sites, proxies) ---- */
  const goingTo = new Map(); // tab id -> address of the page being opened
  app.on('login', (e, contents, details, info, callback) => {
    if (!contents || contents.isDestroyed()) return;
    e.preventDefault();
    const page = goingTo.get(contents.id) || contents.getURL();
    // Pictures and frames from another site can't ask for a password
    if (!info.isProxy && !sameSite(page, details.url)) return callback();
    ask('login', { host: info.host + (info.port && ![80, 443].includes(info.port) ? ':' + info.port : ''), proxy: !!info.isProxy, plain: !info.isProxy && /^http:/.test(details.url) && !isLocal(info.host) })
      .then((a) => (a ? callback(String(a.user), String(a.password)) : callback()));
  });

  /* ---- sharing the screen ---- */
  async function share(request, callback) {
    const frame = request.frame;
    const contents = frame && webContents.fromFrame(frame);
    if (!contents || contents.isDestroyed() || !recentGesture(contents) || !/^https:|^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(contents.getURL())) return callback(null);
    // Asked for separately, so a window that can't be captured never hides the screens
    const get = (type) => Promise.race([desktopCapturer.getSources({ types: [type], thumbnailSize: { width: 240, height: 150 } }), new Promise((r) => setTimeout(() => r([]), 5000))]).catch(() => []);
    const sources = [...await get('screen'), ...await get('window')];
    const shown = sources.slice(0, 40).map((s) => ({ id: s.id, name: s.name.slice(0, 80), picture: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL() }));
    const id = await ask('share', { site: new URL(contents.getURL()).hostname, sources: shown });
    const source = sources.find((s) => s.id === id);
    callback(source ? { video: source } : null);
  }

  /* ---- alert, confirm, prompt ---- */
  const talks = new Map(); // tab id -> { count, quiet, open }
  ipcMain.on('sultan:dialog', (e, kind, text, value) => {
    const contents = e.sender, w = win();
    if (contents.getType() !== 'webview' || !w || w.isDestroyed()) { e.returnValue = 'native'; return; }
    // Frames from other sites get none, as in Chrome
    let own = false; try { own = !!e.senderFrame && e.senderFrame.origin === contents.mainFrame.origin; } catch { /* gone */ }
    const talk = talks.get(contents.id) || { count: 0, quiet: false, open: false };
    talks.set(contents.id, talk);
    if (!own || talk.quiet || !['alert', 'confirm', 'prompt'].includes(kind)) { e.returnValue = null; return; }
    talk.open = true; talk.count++;
    let site = ''; try { site = new URL(contents.getURL()).hostname; } catch { /* a page of its own */ }
    ask('talk', { wcId: contents.id, site, type: kind, text: String(text), value: String(value), again: talk.count > 1 }).then((a) => {
      talk.open = false; if (a && a.quiet) talk.quiet = true;
      try { e.returnValue = kind === 'prompt' ? (a && typeof a.value === 'string' ? a.value : null) : !!(a && a.yes); } catch { /* the page is gone */ }
    });
  });

  /* ---- passkeys ---- */
  // Windows shows its own window, but when a security key holds several accounts for a site, Sultan has to ask which
  // one. Without an answer the engine cancels the sign-in.
  async function passkey(e, details, callback) {
    e.preventDefault();
    const { accounts } = details;
    const id = accounts.length === 1 ? accounts[0].credentialId : await ask('passkey', { site: details.relyingPartyId, accounts: accounts.map((a) => ({ id: a.credentialId, name: String(a.name || a.displayName || '').slice(0, 120) })) });
    if (id) callback(String(id)); else callback();
  }

  // Company and government sites that know you by a certificate. Left alone, the engine would hand your first one, with
  // your name in it, to any site that asks.
  app.on('select-client-certificate', (e, contents, host, list, callback) => {
    e.preventDefault();
    const url = 'https://' + host; // it comes as host:port
    if (!contents || contents.isDestroyed() || !sameSite(goingTo.get(contents.id) || contents.getURL(), url)) return callback();
    ask('passkey', { site: new URL(url).hostname, accounts: list.map((c) => ({ id: c.fingerprint, name: c.subjectName + ' (' + c.issuerName + ')' })) })
      .then((id) => { const c = list.find((x) => x.fingerprint === id); if (c) callback(c); else callback(); });
  });

  return {
    talking: (contents) => !!talks.get(contents.id)?.open, external, keepProgram, closeAnyway: () => ask('close', {}), sendAgain: () => ask('again', {}),
    watchSession(ses) { ses.on('select-webauthn-account', passkey); ses.setDisplayMediaRequestHandler((request, callback) => { share(request, callback).catch(() => callback(null)); }); },
    watchTab(contents) {
      contents.on('will-prevent-unload', (e) => onUnload(contents, e));
      contents.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) goingTo.set(contents.id, e.url); });
      contents.on('did-navigate', () => talks.delete(contents.id));
      contents.once('destroyed', () => { talks.delete(contents.id); goingTo.delete(contents.id); mayLeave.delete(contents.id); leaving.delete(contents.id); });
    },
    forget() { for (const done of waiting.values()) done(null); waiting.clear(); },
  };
};
