'use strict';
// Chrome extensions (off by default). The engine loads them and runs their content scripts, workers and blocking
// rules; this file installs them, shows their buttons and answers the calls in extension-preload.js.
const fs = require('node:fs');
const path = require('node:path');
const replaceFile = require('./replace-file');
const crypto = require('node:crypto');
const files = require('./extension-files');
const rules = require('./extension-rules');

const STAND_IN = 'sultan-stand-in';
const WINDOW = 1; // Sultan has one window
const PAGE = /^chrome-extension:\/\/([a-p]{32})\//;
// What an extension saves for itself. Everything else in the session folder came from websites and is erased.
const KEEP = /^(Local Extension Settings|Sync Extension Settings|Extension State|Extension Rules|Extension Scripts|DNR Extension Rules|Preferences|Local State|Secure Preferences)$/;

module.exports = function createExtensions({ app, ipcMain, BrowserWindow, dialog, partition, session, win, real, T, openTab, notify, adopt, protect, icon, isInternal, sameSite }) {
  const home = path.join(app.getPath('userData'), 'extensions');
  const listFile = path.join(home, 'list.json');
  const sessionDir = path.join(app.getPath('userData'), 'Partitions', partition.replace('persist:', ''));
  let list = {};                 // folder name -> { on, menus, isNew }
  const running = new Map();     // extension id -> { dir, ext, m, action, tabAction, listens, workers, waiting, granted }
  const pages = new Map();       // webContents id -> { id, win, popup } for windows showing extension pages
  let active = null, ses = null;

  let queue = Promise.resolve(), generation = 0, readable = true;
  const serial = (job) => {
    const current = queue.then(job);
    queue = current.catch(() => {});
    return current;
  };
  const entryName = (dir) => /^[a-f0-9]{12}$/.test(dir);
  const removeTree = (dir) => fs.rmSync(dir, { recursive: true, force: true });
  function readList() {
    try {
      const loaded = JSON.parse(fs.readFileSync(listFile, 'utf8'));
      if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded)) throw new Error('Invalid extension list');
      list = Object.fromEntries(Object.entries(loaded).filter(([dir, entry]) => entryName(dir) && entry && typeof entry === 'object' && !Array.isArray(entry)));
      readable = true;
    } catch (e) {
      readable = e.code === 'ENOENT';
      if (readable) list = {};
    }
  }
  function saveList() {
    if (!readable) throw new Error('Extension list unavailable');
    fs.mkdirSync(home, { recursive: true });
    const temp = listFile + '.tmp';
    try {
      fs.writeFileSync(temp, JSON.stringify(list), { flush: true });
      replaceFile(temp, listFile);
    } catch (e) { try { fs.rmSync(temp, { force: true }); } catch {} throw e; }
  }
  // An install stages its files here before moving the old version. The list rename is the commit.
  // Recovery repeats safely if the process exits again during cleanup.
  function recoverInstall(folder) {
    const journal = path.join(folder, 'journal.json');
    if (!fs.existsSync(journal)) { removeTree(folder); return; }
    const { dir, token, update } = JSON.parse(fs.readFileSync(journal, 'utf8'));
    if (!entryName(dir) || typeof token !== 'string' || typeof update !== 'boolean') throw new Error('Invalid install journal');
    const root = path.join(home, dir), old = path.join(folder, 'previous');
    if (list[dir] && list[dir].installToken === token) { removeTree(folder); return; }
    if (update && fs.existsSync(old)) { removeTree(root); replaceFile(old, root); }
    else if (!update) removeTree(root);
    removeTree(folder);
  }
  function recover() {
    let names = [];
    try { names = fs.readdirSync(home); } catch (e) { if (e.code !== 'ENOENT') console.error('Extension recovery unavailable'); return; }
    for (const name of names) {
      const folder = path.join(home, name);
      try {
        if (/^\.install-[a-f0-9]{12}$/.test(name)) recoverInstall(folder);
        else if (/^\.removed-[a-f0-9]{12}$/.test(name)) {
          const dir = name.slice('.removed-'.length), root = path.join(home, dir);
          if (!list[dir]) removeTree(folder);
          else if (!fs.existsSync(root)) replaceFile(folder, root);
        }
      } catch { console.error('Extension recovery incomplete'); }
    }
  }

  /* ---- website data never outlives the session ---- */
  // Runs before the session is opened: also covers a crash or a power cut.
  function cleanDisk() {
    let names = [];
    try { names = fs.readdirSync(sessionDir); } catch { return; }
    for (const name of names) {
      if (KEEP.test(name)) continue;
      const full = path.join(sessionDir, name);
      if (name === 'IndexedDB') {
        for (const db of fs.readdirSync(full)) if (!db.startsWith('chrome-extension_')) fs.rmSync(path.join(full, db), { recursive: true, force: true });
      } else fs.rmSync(full, { recursive: true, force: true });
    }
  }
  async function wipeSites() {
    await ses.clearData({ excludeOrigins: Object.values(list).filter((x) => x.id).map((x) => 'chrome-extension://' + x.id) });
    await ses.clearCache();
    await ses.clearAuthCache();
  }

  /* ---- pictures and texts ---- */
  const TYPES = { png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon' };
  function picture(root, value) {
    if (typeof value === 'string' && /^data:image\/png;base64,[\w+/=]+$/.test(value)) return value.length < 300000 ? value : '';
    if (value && typeof value === 'object') { const sizes = Object.keys(value).sort((a, b) => a - b); value = value[sizes.find((s) => s >= 32) || sizes[sizes.length - 1]]; }
    if (typeof value !== 'string') return '';
    const file = path.join(root, value.replace(/^chrome-extension:\/\/[a-p]{32}/, ''));
    const type = TYPES[path.extname(file).slice(1).toLowerCase()];
    if (!type || !file.startsWith(root + path.sep)) return '';
    try { return 'data:' + type + ';base64,' + fs.readFileSync(file).toString('base64'); } catch { return ''; }
  }

  /* ---- tabs ---- */
  const main = (code) => { const w = win(); return w && !w.isDestroyed() ? w.webContents.executeJavaScript(code).catch(() => null) : Promise.resolve(null); };
  const seesUrl = (x, wcId, url) => (x.m.permissions || []).includes('tabs') || files.allowsHost(x.m, url) || x.granted === wcId;
  function shape(x, t) {
    const out = { id: t.wc, index: t.index, windowId: WINDOW, highlighted: t.active, active: t.active, selected: t.active, pinned: !!t.pinned, audible: !!t.audible,
      mutedInfo: { muted: !!t.muted }, incognito: false, discarded: false, frozen: false, autoDiscardable: true, groupId: -1, status: t.loading ? 'loading' : 'complete' };
    if (t.own || seesUrl(x, t.wc, t.url)) { out.url = isInternal(t.url) ? 'chrome://newtab/' : t.url; out.title = t.title; if (t.fav) out.favIconUrl = t.fav; }
    return out;
  }
  async function allTabs(x) {
    const tabs = (await main('extensionTabs()')) || [];
    for (const [id, p] of pages) {
      if (p.popup || p.id !== x.ext.id || p.win.isDestroyed()) continue;
      tabs.push({ wc: id, index: tabs.length, active: false, url: p.win.webContents.getURL(), title: p.win.getTitle(), own: true });
    }
    return tabs.map((t) => shape(x, t));
  }
  const { webContents } = require('electron');
  const guest = (id) => { const wc = webContents.fromId(Number(id)); return wc && !wc.isDestroyed() && wc.session === ses && wc.getType() === 'webview' ? wc : null; };
  const fail = (text) => { throw new Error(text); };
  const target = async (x, id) => {
    if (id === null || id === undefined) id = active;
    if (pages.has(id) && pages.get(id).id === x.ext.id) return pages.get(id).win.webContents;
    return guest(id) || fail('No tab with id: ' + id + '.');
  };
  const oneTab = async (x, id) => (await allTabs(x)).find((t) => t.id === id);

  /* ---- windows showing an extension's own pages ---- */
  function openPage(x, url, { popup = false, at = null, width = 900, height = 680 } = {}) {
    const parent = win();
    if (!parent || parent.isDestroyed()) return null;
    if (!url.startsWith('chrome-extension://' + x.ext.id + '/')) return null; // a popup set to a website or a file
    if (popup) for (const p of pages.values()) if (p.popup && !p.win.isDestroyed()) p.win.close();
    const w = new BrowserWindow({ parent, show: false, width: popup ? 320 : width, height: popup ? 200 : height, frame: !popup, resizable: !popup, skipTaskbar: popup,
      autoHideMenuBar: true, icon: icon(), title: x.ext.name, backgroundColor: '#ffffff',
      webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, enablePreferredSizeMode: popup } });
    const wc = w.webContents, id = wc.id;
    pages.set(id, { id: x.ext.id, win: w, popup });
    adopt(w);
    protect(w);
    w.once('closed', () => { pages.delete(id); if (!popup) emit('tabs.onRemoved', () => [id, { windowId: WINDOW, isWindowClosing: true }]); });
    wc.setWindowOpenHandler(({ url: next }) => { go(x, next); return { action: 'deny' }; });
    wc.on('will-navigate', (e) => { if (!e.url.startsWith('chrome-extension://' + x.ext.id + '/')) { e.preventDefault(); go(x, e.url); } });
    if (popup) {
      const place = (width, height) => {
        const area = parent.getContentBounds();
        width = Math.min(800, Math.max(120, Math.ceil(width))); height = Math.min(600, Math.max(60, Math.ceil(height)));
        const right = at ? area.x + Math.round(at.right) : area.x + area.width - 16;
        w.setBounds({ x: Math.max(area.x, right - width), y: area.y + Math.round(at ? at.bottom : 80) + 4, width, height });
      };
      place(320, 200);
      wc.on('preferred-size-changed', (_e, size) => { if (size.width && size.height) place(size.width, size.height); });
      w.on('blur', () => { if (!process.env.SULTAN_KEEP_POPUPS && !wc.isDevToolsOpened()) setImmediate(() => { if (!w.isDestroyed()) w.close(); }); });
    }
    w.once('ready-to-show', () => w.show());
    wc.loadURL(url).catch(() => {});
    return w;
  }
  // An extension may open web pages (as tabs) and its own pages (as windows), nothing else
  function go(x, url, focus = true) {
    const own = 'chrome-extension://' + x.ext.id + '/';
    let full;
    try { full = new URL(url || 'chrome://newtab/', own).href; } catch { return null; }
    if (full.startsWith(own)) return openPage(x, full);
    if (/^https?:/.test(full)) openTab(full, focus);
    else if (/^(chrome:\/\/newtab|about:blank)/.test(full)) openTab('', focus);
    else fail('Not allowed to open this address.');
    return null;
  }

  /* ---- events ---- */
  // make(x) gives the arguments for one extension, or null when it may not know
  function emit(name, make, only) {
    for (const x of running.values()) {
      if (only && x !== only) continue;
      let args;
      try { args = make(x); } catch { continue; }
      if (!args) continue;
      for (const p of pages.values()) if (p.id === x.ext.id && !p.win.isDestroyed()) try { p.win.webContents.send('ext:event', name, args); } catch {}
      deliver(x, name, args);
    }
  }
  // Workers sleep. One that listens to this event is woken, and gets it once it has added its listener again.
  function deliver(x, name, args) {
    if (!x.m.background || !x.m.background.service_worker) return;
    if (x.worker && x.worker.listens.has(name)) { try { x.worker.sw.send('ext:event', name, args); return; } catch { x.worker = null; } }
    if (x.started && !x.listens.has(name)) return; // before its first start nobody knows what it listens to
    if (x.waiting.length < 200) x.waiting.push([name, args]);
    wake(x);
  }
  const wake = (x) => { try { ses.serviceWorkers.startWorkerForScope('chrome-extension://' + x.ext.id + '/').catch(() => {}); } catch {} };

  /* ---- toolbar buttons ---- */
  let drawTimer = null;
  function draw() {
    if (drawTimer) return;
    drawTimer = setTimeout(() => { drawTimer = null; const w = win(); if (w && !w.isDestroyed()) try { w.webContents.send('ext-actions', buttons()); } catch {} }, 60);
  }
  const look = (x, tabId) => ({ ...x.action, ...(x.tabAction.get(tabId === undefined ? active : tabId) || {}) });
  function buttons() {
    if (!real()) return [];
    return [...running.values()].filter((x) => x.m.action).map((x) => {
      const a = look(x);
      return { id: x.ext.id, name: x.ext.name, title: a.title || x.ext.name, icon: a.icon, badge: a.badge, color: a.color, enabled: a.enabled };
    });
  }
  function change(x, tabId, patch) {
    if (typeof tabId === 'number') x.tabAction.set(tabId, { ...x.tabAction.get(tabId), ...patch }); else x.action = { ...x.action, ...patch };
    draw();
  }
  // A click lets it see that one tab, if it asked for that
  const grant = (x, id) => { if ((x.m.permissions || []).includes('activeTab')) x.granted = id; };
  async function press(x, at) {
    grant(x, active);
    const a = look(x);
    if (a.enabled === false) return;
    if (a.popup) openPage(x, new URL(a.popup, 'chrome-extension://' + x.ext.id + '/').href, { popup: true, at });
    else { const tab = await oneTab(x, active); emit('action.onClicked', () => [tab], x); }
  }
  const color = (c) => (Array.isArray(c) ? 'rgb(' + c.slice(0, 3).map((n) => Number(n) || 0).join() + ')' : /^#[\da-f]{3,8}$|^[a-z]{3,20}$/i.test(String(c)) ? String(c) : '');

  /* ---- right-click menus ---- */
  const menusOf = (x) => (list[x.dir].menus = Array.isArray(list[x.dir].menus) ? list[x.dir].menus : []);
  const cleanMenu = (m) => ({ id: m.id, title: String(m.title || '').slice(0, 200), type: ['normal', 'checkbox', 'radio', 'separator'].includes(m.type) ? m.type : 'normal', checked: !!m.checked,
    contexts: Array.isArray(m.contexts) ? m.contexts.map(String) : ['page'], parentId: m.parentId, enabled: m.enabled !== false, visible: m.visible !== false,
    documentUrlPatterns: Array.isArray(m.documentUrlPatterns) ? m.documentUrlPatterns.map(String) : undefined });
  function menuFor(wc, params) {
    if (!real()) return [];
    const kinds = new Set(['all', params.linkURL && 'link', params.selectionText && 'selection', params.isEditable && 'editable', params.mediaType !== 'none' && params.mediaType].filter(Boolean));
    if (kinds.size === 1) kinds.add('page');
    if (params.frameURL && params.frameURL !== params.pageURL) kinds.add('frame');
    const out = [];
    for (const x of running.values()) {
      const all = menusOf(x);
      const build = (parentId) => all.filter((m) => m.parentId === parentId && m.visible && m.contexts.some((c) => kinds.has(c))
        && (!m.documentUrlPatterns || m.documentUrlPatterns.some((p) => files.matches(p, params.pageURL)))).map((m) => {
        if (m.type === 'separator') return { type: 'separator' };
        const inner = build(m.id);
        return { label: m.title.replace('%s', params.selectionText.trim().slice(0, 30)).replace(/&(?!&)/g, ''), type: inner.length ? 'submenu' : m.type, checked: m.checked, enabled: m.enabled,
          ...(inner.length ? { submenu: inner } : { click: async () => {
            grant(x, wc.id);
            const was = m.checked;
            if (m.type === 'checkbox') m.checked = !m.checked;
            if (m.type === 'radio') for (const other of all) if (other.type === 'radio' && other.parentId === m.parentId) other.checked = other === m;
            const info = { menuItemId: m.id, parentMenuItemId: m.parentId, pageUrl: params.pageURL, frameUrl: params.frameURL || undefined, frameId: 0, linkUrl: params.linkURL || undefined,
              srcUrl: params.srcURL || undefined, mediaType: params.mediaType === 'none' ? undefined : params.mediaType, selectionText: params.selectionText || undefined, editable: params.isEditable,
              ...(m.type === 'normal' ? {} : { checked: m.checked, wasChecked: was }) };
            const tab = await oneTab(x, wc.id);
            emit('contextMenus.onClicked', () => [info, tab], x);
          } }) };
      });
      const top = build(undefined);
      if (top.length === 1) out.push(top[0]); else if (top.length) out.push({ label: x.ext.name.replace(/&(?!&)/g, ''), submenu: top });
    }
    return out;
  }

  /* ---- blocking rules ---- */
  const statics = (x) => (x.m.declarative_net_request && Array.isArray(x.m.declarative_net_request.rule_resources) ? x.m.declarative_net_request.rule_resources : []);
  const enabledLists = (x, entry = list[x.dir]) => (Array.isArray(entry.rulesets) ? entry.rulesets : statics(x).filter((r) => r && r.enabled).map((r) => r.id));
  function compileRules(x, report, entry = list[x.dir]) {
    const enabled = enabledLists(x, entry);
    const read = (r) => { try { const file = path.join(x.root, r.path); const data = file.startsWith(x.root + path.sep) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []; return Array.isArray(data) ? data : []; } catch { return []; } };
    const key = JSON.stringify(enabled);
    if (key !== x.ruleKey) { x.ruleKey = key; x.staticRules = rules.build(statics(x).filter((r) => r && enabled.includes(r.id)).flatMap(read)); }
    if (report) x.ownRules = rules.build([...(report.dynamic || []), ...(report.session || [])]);
    x.rules = [x.staticRules, ...(x.ownRules ? [x.ownRules] : [])];
  }
  // Harmless replacements for a tracker's script or picture, from the extension's files. The engine refuses to send a
  // website's request there directly, so they get an address of Sultan's own that nobody can guess.
  const standIns = new Map(); // address -> { file, type }
  function standIn(x, name) {
    const file = path.join(x.root, name.replace(/[?#].*$/, ''));
    const type = { ...TYPES, js: 'text/javascript', css: 'text/css', txt: 'text/plain', html: 'text/html', json: 'application/json', mp3: 'audio/mpeg', mp4: 'video/mp4' }[path.extname(file).slice(1).toLowerCase()];
    if (!type || !file.startsWith(x.root + path.sep) || !fs.existsSync(file)) return ''; // the request is stopped instead
    if (!x.standIns.has(file)) {
      const address = STAND_IN + '://' + crypto.randomBytes(12).toString('hex') + '/';
      x.standIns.set(file, address);
      standIns.set(address, { file, type });
    }
    return x.standIns.get(file);
  }
  function decide(details) {
    let redirect = null;
    for (const x of running.values()) {
      if (!x.rules) continue;
      const page = details.webContents && !details.webContents.isDestroyed() ? details.webContents.getURL() : '';
      let from = details.referrer || page;
      try { if (details.frame && /^https?:/.test(details.frame.url) && details.resourceType !== 'subFrame') from = details.frame.url; } catch { /* frame is gone */ }
      if (details.resourceType === 'mainFrame') from = '';
      const answer = rules.decide(x.rules, { url: details.url, type: details.resourceType, method: details.method, from, page, tab: details.webContentsId }, sameSite, 'chrome-extension://' + x.ext.id);
      if (answer && answer.cancel) return answer;
      const own = 'chrome-extension://' + x.ext.id + '/';
      if (answer && answer.redirectURL.startsWith(own)) { const stand = standIn(x, answer.redirectURL.slice(own.length)); if (!stand) return { cancel: true }; answer.redirectURL = stand; }
      redirect = redirect || answer;
    }
    return redirect || {};
  }

  /* ---- cookies ---- */
  const cookieUrl = (c) => 'http' + (c.secure ? 's' : '') + '://' + String(c.domain || '').replace(/^\./, '') + (c.path || '/');
  const cookieOut = (c) => ({ name: c.name, value: c.value, domain: c.domain, hostOnly: !!c.hostOnly, path: c.path, secure: !!c.secure, httpOnly: !!c.httpOnly, session: !!c.session, sameSite: c.sameSite, expirationDate: c.expirationDate, storeId: '0' });
  const needHost = (x, url) => { if (!files.allowsHost(x.m, url)) fail('No host permissions for cookies at url: "' + url + '".'); };
  async function findCookie(x, d) { needHost(x, d.url); return (await ses.cookies.get({ url: d.url, name: String(d.name) })).sort((a, b) => b.path.length - a.path.length)[0]; }

  const frameId = (f) => (f.parent ? f.frameTreeNodeId : 0);
  const frameOut = (f) => ({ frameId: frameId(f), parentFrameId: f.parent ? frameId(f.parent) : -1, url: f.url, errorOccurred: false, processId: f.processId, documentLifecycle: 'active', frameType: f.parent ? 'sub_frame' : 'outermost_frame' });
  const windowOut = async (x, more) => { const w = win(); const b = w.getBounds(); return { id: WINDOW, focused: w.isFocused(), top: b.y, left: b.x, width: b.width, height: b.height, incognito: false, type: 'normal', state: w.isMaximized() ? 'maximized' : 'normal', alwaysOnTop: false, ...(more && more.populate ? { tabs: await allTabs(x) } : {}) }; };

  /* ---- the calls ---- */
  // Extra access an extension may ask for later. Everything it lists as "optional" waits until you say yes
  const has = (x, name) => (x.m.permissions || []).includes(name) || (list[x.dir].allowed || []).includes(name);
  const mayAsk = (x, name) => Object.values(NEEDS).includes(name) && (x.m.optional_permissions || []).includes(name);
  const names = (p, key) => (p && Array.isArray(p[key]) ? p[key].map(String) : []);
  const NEEDS = { cookies: 'cookies', webNavigation: 'webNavigation', contextMenus: 'contextMenus', notifications: 'notifications' };
  const calls = {
    'tabs.query': async (x, q) => {
      q = q || {};
      const patterns = q.url ? [].concat(q.url) : null;
      return (await allTabs(x)).filter((t) => ['active', 'pinned', 'audible', 'highlighted', 'status', 'index'].every((k) => q[k] === undefined || q[k] === null || q[k] === t[k])
        && (q.windowId === undefined || q.windowId === null || q.windowId === WINDOW || q.windowId === -2) && (q.muted === undefined || q.muted === t.mutedInfo.muted)
        && (!patterns || (t.url && patterns.some((p) => files.matches(p, t.url) || p === t.url))) && (!q.title || t.title === q.title));
    },
    'tabs.get': async (x, id) => (await oneTab(x, id)) || fail('No tab with id: ' + id + '.'),
    'tabs.getCurrent': async (x, _a, from) => (from && pages.has(from) && !pages.get(from).popup ? oneTab(x, from) : undefined),
    'tabs.create': async (x, p) => {
      const w = go(x, p && p.url, !p || p.active !== false);
      if (w) return oneTab(x, w.webContents.id);
      await new Promise((r) => setTimeout(r, 300)); // the new tab needs a moment to exist
      const tabs = (await allTabs(x)).filter((t) => !pages.has(t.id));
      return tabs.reduce((a, b) => (!a || b.id > a.id ? b : a), undefined);
    },
    'tabs.update': async (x, id, p) => {
      if (id && typeof id === 'object') { p = id; id = null; }
      const wc = await target(x, id);
      if (p && p.url) { if (!/^https?:/.test(p.url)) go(x, p.url); else wc.loadURL(p.url).catch(() => {}); }
      if (p && (p.active || p.highlighted)) { if (pages.has(wc.id)) pages.get(wc.id).win.focus(); else await main('extensionTab(' + wc.id + ', "activate")'); }
      if (p && typeof p.muted === 'boolean') wc.setAudioMuted(p.muted);
      return oneTab(x, wc.id);
    },
    'tabs.remove': async (x, ids) => { for (const id of [].concat(ids)) { const wc = await target(x, id); if (pages.has(wc.id)) pages.get(wc.id).win.close(); else await main('extensionTab(' + wc.id + ', "close")'); } },
    'tabs.reload': async (x, id, p) => { if (id && typeof id === 'object') { p = id; id = null; } const wc = await target(x, id); if (p && p.bypassCache) wc.reloadIgnoringCache(); else wc.reload(); },
    'tabs.goBack': async (x, id) => (await target(x, id)).navigationHistory.goBack(),
    'tabs.goForward': async (x, id) => (await target(x, id)).navigationHistory.goForward(),
    'tabs.duplicate': async (x, id) => { const wc = await target(x, id); openTab(wc.getURL(), true); },
    'tabs.move': async (x, id) => oneTab(x, [].concat(id)[0]),
    'tabs.highlight': async (x) => windowOut(x),
    'tabs.captureVisibleTab': async (x, _w, o) => {
      const wc = guest(active), url = wc && wc.getURL();
      const may = () => files.allowsHost(x.m, url) || x.granted === wc.id;
      if (!wc || !may()) fail('Either the \'<all_urls>\' or \'activeTab\' permission is required.');
      const shot = await wc.capturePage();
      if (!real() || wc.isDestroyed() || active !== wc.id || wc.getURL() !== url || !may()) fail('The tab changed.'); // while the picture was taken
      return o && o.format === 'jpeg' ? 'data:image/jpeg;base64,' + shot.toJPEG(Math.min(100, Math.max(1, Number(o.quality) || 90))).toString('base64') : shot.toDataURL();
    },
    'tabs.detectLanguage': async (x, id) => { const wc = await target(x, id); return (await wc.executeJavaScript('document.documentElement.lang').catch(() => '')) || 'und'; },

    'windows.get': async (x, _id, o) => windowOut(x, o),
    'windows.getAll': async (x, o) => [await windowOut(x, o)],
    'windows.getCurrent': async (x, o) => windowOut(x, o),
    'windows.getLastFocused': async (x, o) => windowOut(x, o),
    'windows.create': async (x, p) => {
      const url = [].concat((p && p.url) || '')[0];
      const own = url && new URL(url, 'chrome-extension://' + x.ext.id + '/').href;
      if (own && own.startsWith('chrome-extension://' + x.ext.id + '/')) {
        const size = (n, d) => Math.min(1600, Math.max(200, Number(n) || d));
        const w = openPage(x, own, { width: size(p.width, 900), height: size(p.height, 680) });
        return { ...(await windowOut(x)), tabs: [await oneTab(x, w.webContents.id)] };
      }
      go(x, url);
      return windowOut(x);
    },
    'windows.update': async (x, _id, p) => { if (p && p.focused) win().focus(); return windowOut(x); },
    'windows.remove': async () => undefined, // an extension never closes Sultan

    'runtime.openOptionsPage': async (x) => { if (!options(x)) fail('Could not create an options page.'); },
    'runtime.getContexts': async (x) => {
      const origin = 'chrome-extension://' + x.ext.id, base = { incognito: false, documentOrigin: origin, frameId: 0 };
      const open = [...pages].filter(([, p]) => p.id === x.ext.id && !p.win.isDestroyed()).map(([id, p]) => ({ ...base, contextType: p.popup ? 'POPUP' : 'TAB', contextId: String(id), documentUrl: p.win.webContents.getURL(), tabId: p.popup ? -1 : id, windowId: WINDOW }));
      return x.worker ? [...open, { ...base, contextType: 'BACKGROUND', contextId: 'worker', tabId: -1, windowId: -1, frameId: -1 }] : open;
    },
    'commands.getAll': async (x) => Object.entries(x.m.commands || {}).map(([name, c]) => ({ name, description: String((c && c.description) || ''), shortcut: '' })),

    'action.setBadgeText': async (x, d) => change(x, d.tabId, { badge: String(d.text ?? '').slice(0, 6) }),
    'action.setBadgeBackgroundColor': async (x, d) => change(x, d.tabId, { color: color(d.color) }),
    'action.setTitle': async (x, d) => change(x, d.tabId, { title: String(d.title || '').slice(0, 200) }),
    'action.setPopup': async (x, d) => change(x, d.tabId, { popup: String(d.popup || '') }),
    'action.setIcon': async (x, d) => { const icon = picture(x.root, d.path); if (icon) change(x, d.tabId, { icon }); },
    'action.enable': async (x, id) => change(x, id, { enabled: true }),
    'action.disable': async (x, id) => change(x, id, { enabled: false }),
    'action.getBadgeText': async (x, d) => look(x, (d && d.tabId) ?? null).badge || '',
    'action.getBadgeBackgroundColor': async () => [0, 0, 0, 0],
    'action.getTitle': async (x, d) => look(x, (d && d.tabId) ?? null).title || x.ext.name,
    'action.getPopup': async (x, d) => { const p = look(x, (d && d.tabId) ?? null).popup; return p ? new URL(p, 'chrome-extension://' + x.ext.id + '/').href : ''; },
    'action.isEnabled': async (x, id) => look(x, id).enabled !== false,
    'action.openPopup': async (x) => { const p = look(x).popup; if (p) openPage(x, new URL(p, 'chrome-extension://' + x.ext.id + '/').href, { popup: true }); },

    'rules.report': async (x, r) => compileRules(x, r),
    'declarativeNetRequest.getEnabledRulesets': async (x) => enabledLists(x),
    'declarativeNetRequest.updateEnabledRulesets': async (x, o) => {
      const known = new Set(statics(x).map((r) => r.id)), off = new Set((o && o.disableRulesetIds) || []), on = (o && o.enableRulesetIds) || [];
      for (const id of [...off, ...on]) if (!known.has(id)) fail('Invalid ruleset id: ' + id + '.');
      list[x.dir].rulesets = [...new Set([...enabledLists(x).filter((id) => !off.has(id)), ...on])];
      saveList();
      compileRules(x);
    },
    'rules.changed': async (x) => { emit('rules.changed', () => [], x); },

    'contextMenus.create': async (x, m) => {
      const all = menusOf(x);
      if (all.some((o) => o.id === m.id)) fail('Cannot create item with duplicate id ' + m.id);
      if (all.length < 500) { all.push(cleanMenu(m)); saveList(); }
    },
    'contextMenus.update': async (x, id, p) => { const all = menusOf(x), i = all.findIndex((o) => o.id === id); if (i < 0) fail('Cannot find menu item with id ' + id); all[i] = cleanMenu({ ...all[i], ...p, id }); saveList(); },
    'contextMenus.remove': async (x, id) => { list[x.dir].menus = menusOf(x).filter((o) => o.id !== id && o.parentId !== id); saveList(); },
    'contextMenus.removeAll': async (x) => { list[x.dir].menus = []; saveList(); },

    'cookies.get': async (x, d) => { const c = await findCookie(x, d); return c ? cookieOut(c) : null; },
    'cookies.getAll': async (x, d) => {
      const filter = {};
      for (const k of ['url', 'name', 'domain', 'path', 'secure', 'session']) if (d && d[k] !== undefined && d[k] !== null) filter[k] = d[k];
      return (await ses.cookies.get(filter)).filter((c) => files.allowsHost(x.m, cookieUrl(c))).map(cookieOut);
    },
    'cookies.set': async (x, d) => {
      needHost(x, d.url);
      const c = { url: d.url };
      for (const k of ['name', 'value', 'domain', 'path', 'secure', 'httpOnly', 'expirationDate', 'sameSite']) if (d[k] !== undefined && d[k] !== null) c[k] = d[k];
      await ses.cookies.set(c);
      return cookieOut(await findCookie(x, d));
    },
    'cookies.remove': async (x, d) => { needHost(x, d.url); await ses.cookies.remove(d.url, String(d.name)); return { url: d.url, name: d.name, storeId: '0' }; },
    'cookies.getAllCookieStores': async (x) => [{ id: '0', tabIds: (await allTabs(x)).map((t) => t.id) }],

    'webNavigation.getAllFrames': async (x, d) => { const wc = await target(x, d.tabId); return wc.mainFrame.framesInSubtree.map(frameOut).filter((f) => files.allowsHost(x.m, f.url) || f.url === 'about:blank'); },
    'webNavigation.getFrame': async (x, d) => (await calls['webNavigation.getAllFrames'](x, d)).find((f) => f.frameId === d.frameId) || null,

    'permissions.getAll': async (x) => ({ permissions: [...new Set([...(x.m.permissions || []).filter((p) => !/:|^<all_urls>$/.test(p)), ...(list[x.dir].allowed || [])])], origins: files.hostPatterns(x.m) }),
    'permissions.contains': async (x, p) => names(p, 'permissions').every((n) => has(x, n)) && names(p, 'origins').every((o) => files.hostPatterns(x.m).some((h) => h === o || h === '<all_urls>' || h === '*://*/*')),
    'permissions.request': async (x, p) => {
      if (await calls['permissions.contains'](x, p)) return true;
      const extra = names(p, 'permissions').filter((n) => !has(x, n));
      if (!extra.length || !extra.every((n) => mayAsk(x, n)) || !await calls['permissions.contains'](x, { origins: names(p, 'origins') }) || x.asking || x.refused) return false;
      x.asking = true;
      try {
        const yes = process.env.SULTAN_EXTENSION_PATH ? 0 : (await dialog.showMessageBox(win(), { type: 'question', buttons: [T('Allow'), T('Block')], defaultId: 1, cancelId: 1, noLink: true,
          message: x.m.name.slice(0, 80), detail: T('This extension asks for more access:') + ' ' + extra.join(', ') })).response;
        if (yes !== 0) { x.refused = true; return false; } // it can't keep asking until Sultan locks
        if (!real() || running.get(x.ext.id) !== x) return false;
        list[x.dir].allowed = [...(list[x.dir].allowed || []), ...extra];
        saveList();
        emit('permissions.onAdded', () => [{ permissions: extra, origins: [] }], x);
        return true;
      } finally { x.asking = false; }
    },
    'permissions.remove': async (x, p) => {
      const gone = names(p, 'permissions').filter((n) => (list[x.dir].allowed || []).includes(n));
      if (!gone.length) return false;
      list[x.dir].allowed = list[x.dir].allowed.filter((n) => !gone.includes(n));
      saveList();
      emit('permissions.onRemoved', () => [{ permissions: gone, origins: [] }], x);
      return true;
    },

    'notifications.create': async (x, id, o) => { if (id && typeof id === 'object') { o = id; id = null; } notify(x.ext.name + ': ' + [o && o.title, o && o.message].filter(Boolean).join(' \u2013 ').slice(0, 200)); return id || crypto.randomUUID(); },
    'notifications.update': async () => true,
    'notifications.clear': async () => true,
    'notifications.getAll': async () => ({}),
    'notifications.getPermissionLevel': async () => 'granted',
  };
  async function answer(x, name, args, from) {
    try {
      const need = NEEDS[String(name).split('.')[0]];
      if (!x || !real() || !Object.hasOwn(calls, name)) fail('Not supported in Sultan: ' + name);
      if (need && !has(x, need)) fail('The extension has no permission for ' + need + '.');
      const list = Array.isArray(args) ? args : [];
      return { value: await (name === 'tabs.getCurrent' ? calls[name](x, null, from) : calls[name](x, ...list)) };
    } catch (e) { return { error: String((e && e.message) || e) }; }
  }
  // Pages: only an extension's own pages, in Sultan's own windows or offscreen, and never a website
  const owner = (e) => { const id = e.senderFrame && e.sender.session === ses && (PAGE.exec(e.senderFrame.url) || [])[1]; return running.get(id); };
  ipcMain.handle('ext:call', (e, name, args) => answer(owner(e), name, args, e.sender.id));

  function watchWorkers() {
    ses.serviceWorkers.on('running-status-changed', ({ versionId, runningStatus }) => {
      if (runningStatus === 'starting') {
        let sw;
        try { sw = ses.serviceWorkers.getWorkerFromVersionID(versionId); } catch { return; }
        const id = sw && (PAGE.exec(sw.scope) || [])[1];
        if (!id) return;
        const listens = new Set();
        sw.ipc.handle('ext:call', (_e, name, args) => answer(running.get(id), name, args));
        sw.ipc.on('ext:listen', (_e, name) => {
          const x = running.get(id);
          listens.add(String(name));
          if (!x) return;
          x.worker = { versionId, sw, listens };
          if (!x.started) { x.started = true; setTimeout(() => { x.waiting = x.waiting.filter((w) => x.listens.has(w[0])); }, 1000); }
          x.listens.add(String(name));
          // Other listeners for the same event are usually added right after the first
          setTimeout(() => { if (running.get(id) !== x || !x.worker || x.worker.versionId !== versionId) return; const ready = x.waiting.filter((w) => w[0] === name); x.waiting = x.waiting.filter((w) => w[0] !== name); for (const [n, a] of ready) { try { sw.send('ext:event', n, a); } catch { /* stopped again */ } } }, 20);
        });
      } else if (runningStatus === 'stopped' || runningStatus === 'stopping') {
        for (const x of running.values()) if (x.worker && x.worker.versionId === versionId) x.worker = null;
      }
    });
  }

  // Events from Sultan's tabs
  function watchTab(wc) {
    const id = wc.id;
    const sees = (x, url) => files.allowsHost(x.m, url) || (x.m.permissions || []).includes('tabs');
    const updated = async (info) => {
      if (!running.size) return;
      const t = ((await main('extensionTabs()')) || []).find((o) => o.wc === id);
      if (t) emit('tabs.onUpdated', (x) => { const tab = shape(x, t); const seen = { ...info }; if (!tab.url) { delete seen.url; delete seen.title; } return Object.keys(seen).length ? [id, seen, tab] : null; });
    };
    const nav = (name, frame, url, more) => emit('webNavigation.' + name, (x) => (sees(x, url) ? [{ tabId: id, url, frameId: frame ? frameId(frame) : 0, parentFrameId: frame && frame.parent ? frameId(frame.parent) : -1, timeStamp: Date.now(), processId: -1, documentLifecycle: 'active', frameType: frame && frame.parent ? 'sub_frame' : 'outermost_frame', ...more }] : null));
    wc.on('did-start-navigation', (e) => {
      if (e.isSameDocument || !/^https?:/.test(e.url)) return;
      nav('onBeforeNavigate', e.frame, e.url);
      if (e.isMainFrame) { for (const x of running.values()) { if (x.granted === id) x.granted = null; x.tabAction.delete(id); } draw(); updated({ status: 'loading', url: e.url }); }
    });
    wc.on('did-frame-navigate', (_e, url, _c, _t, isMain, pid, rid) => { if (!/^https?:/.test(url)) return; let f = null; if (!isMain) { try { f = require('electron').webFrameMain.fromId(pid, rid); } catch { /* gone */ } if (!f) return; } nav('onCommitted', f, url, { transitionType: 'link', transitionQualifiers: [] }); });
    wc.on('dom-ready', () => nav('onDOMContentLoaded', null, wc.getURL()));
    wc.on('did-finish-load', () => { nav('onCompleted', null, wc.getURL()); updated({ status: 'complete' }); });
    wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) { nav('onHistoryStateUpdated', null, url, { transitionType: 'link', transitionQualifiers: [] }); updated({ url }); } });
    wc.on('did-fail-load', (_e, code, text, url, isMain) => { if (isMain && /^https?:/.test(url)) nav('onErrorOccurred', null, url, { error: text || 'net::ERR_' + code }); });
    wc.on('page-title-updated', (_e, title) => updated({ title }));
    wc.on('audio-state-changed', (e) => updated({ audible: e.audible }));
    setTimeout(async () => { const t = ((await main('extensionTabs()')) || []).find((o) => o.wc === id); if (t) emit('tabs.onCreated', (x) => [shape(x, t)]); }, 100);
    wc.once('destroyed', () => { for (const x of running.values()) x.tabAction.delete(id); emit('tabs.onRemoved', () => [id, { windowId: WINDOW, isWindowClosing: false }]); });
  }

  /* ---- load, install, remove ---- */
  function options(x) {
    const page = (x.m.options_ui && x.m.options_ui.page) || x.m.options_page;
    if (typeof page === 'string') openPage(x, new URL(page, 'chrome-extension://' + x.ext.id + '/').href);
    return !!page;
  }
  async function load(dir, entry = list[dir]) {
    const ticket = generation, root = path.join(home, dir);
    const m = files.readManifest(root), previous = list[dir], next = { ...entry };
    const was = next.version;
    let ext;
    try {
      ext = await ses.extensions.loadExtension(root);
      if (generation !== ticket) throw new Error('Extension session ended');
      const x = { dir, root, ext, m, listens: new Set(), waiting: [], standIns: new Map(), worker: null, granted: null, tabAction: new Map(),
        action: { title: (m.action && typeof m.action.default_title === 'string' && !m.action.default_title.startsWith('__MSG_') && m.action.default_title) || '', popup: (m.action && m.action.default_popup) || '', icon: picture(root, (m.action && m.action.default_icon) || m.icons) || picture(root, m.icons), badge: '', color: '', enabled: true } };
      if (was !== m.version) delete next.rulesets;
      next.version = m.version; next.id = ext.id;
      // Build before publishing: a failed setup must never leave a half-loaded entry.
      if ((m.permissions || []).some((p) => /^declarativeNetRequest/.test(p))) compileRules(x, null, next);
      if (!previous || JSON.stringify(previous) !== JSON.stringify(next)) {
        list[dir] = next;
        try { saveList(); } catch (e) { if (previous) list[dir] = previous; else delete list[dir]; throw e; }
      }
      running.set(ext.id, x);
      x.listens.add('rules.changed').add('runtime.onInstalled').add('runtime.onStartup');
      if (was !== m.version) deliver(x, 'runtime.onInstalled', [was ? { reason: 'update', previousVersion: was } : { reason: 'install' }]);
      else deliver(x, 'runtime.onStartup', []);
      draw();
      return x;
    } catch (e) {
      if (ext) try { ses.extensions.removeExtension(ext.id); } catch {}
      throw e;
    }
  }
  function unload(x) {
    ses.extensions.removeExtension(x.ext.id);
    running.delete(x.ext.id);
    for (const [id, p] of pages) if (p.id === x.ext.id) {
      pages.delete(id);
      try { if (!p.win.isDestroyed()) p.win.destroy(); } catch {}
    }
    for (const address of x.standIns.values()) standIns.delete(address);
    x.standIns.clear(); x.waiting.length = 0; x.tabAction.clear(); x.worker = null;
    draw();
  }
  const byDir = (dir) => [...running.values()].find((x) => x.dir === dir);

  async function install(ticket) {
    const w = win();
    let file = process.env.SULTAN_EXTENSION_PATH;
    if (ticket !== generation || !readable || !real()) return { ok: false, error: 'Not available.' };
    if (!file) {
      const r = await dialog.showOpenDialog(w, { title: T('Choose an extension file'), properties: ['openFile'], filters: [{ name: T('Extension'), extensions: ['zip', 'crx'] }] });
      if (r.canceled) return { ok: false, cancelled: true };
      file = r.filePaths[0];
    }
    const token = crypto.randomBytes(6).toString('hex');
    const folder = path.join(home, '.install-' + token), temp = path.join(folder, 'package');
    let old, stopped = false, journaled = false;
    try {
      if (!readable || ticket !== generation || (await fs.promises.stat(file)).size > 200 * 1024 * 1024) throw new files.PackageError('That isn\u2019t an extension Sultan can read.');
      fs.mkdirSync(temp, { recursive: true });
      files.unpack(await fs.promises.readFile(file), temp);
      const m = files.readManifest(temp);
      const can = files.reach(m);
      const text = can === 'all' ? T('It can read and change everything on every website, including what you type and your passwords.')
        : can.length ? T('It can read and change your data on these sites:') + ' ' + can.slice(0, 8).join(', ') : T('It does not ask for access to websites.');
      if (!process.env.SULTAN_EXTENSION_PATH) {
        const { response } = await dialog.showMessageBox(w, { type: 'warning', buttons: [T('Add extension'), T('Cancel')], defaultId: 1, cancelId: 1, noLink: true,
          message: m.name.slice(0, 80) + ' ' + m.version.slice(0, 20), detail: text + '\n\n' + T('Only add extensions you trust, downloaded from the maker\u2019s own page. Sultan can\u2019t check them for you.') });
        if (response !== 0) { removeTree(folder); return { ok: false, cancelled: true }; }
      }
      if (!real() || w !== win() || ticket !== generation) throw new files.PackageError('Not available.');
      old = Object.keys(list).find((d) => { try { return files.readManifest(path.join(home, d)).name === m.name; } catch { return false; } });
      const to = old || token, root = path.join(home, to);
      fs.writeFileSync(path.join(folder, 'journal.tmp'), JSON.stringify({ dir: to, token, update: !!old }), { flush: true });
      replaceFile(path.join(folder, 'journal.tmp'), path.join(folder, 'journal.json'));
      journaled = true;
      if (old) {
        const x = byDir(old);
        if (x) { unload(x); stopped = true; }
        replaceFile(root, path.join(folder, 'previous'));
      }
      replaceFile(temp, root);
      await load(to, { ...list[to], on: true, installToken: token });
      try { removeTree(folder); } catch { /* committed: recovered on next start */ }
      return { ok: true, list: overview() };
    } catch (e) {
      try {
        if (journaled) recoverInstall(folder); else removeTree(folder);
        if (old && stopped && list[old] && list[old].on && ticket === generation) await load(old);
      } catch { console.error('Extension rollback incomplete'); }
      return { ok: false, error: e instanceof files.PackageError ? e.message : T('The extension couldn\u2019t be added:') + ' ' + String(e.message).slice(0, 200) };
    }
  }
  function overview() {
    return Object.keys(list).map((dir) => {
      const root = path.join(home, dir);
      let m;
      try { m = files.readManifest(root); } catch { return { dir, name: dir, version: '', on: false, icon: '', reach: [], options: false }; }
      return { dir, name: m.name.slice(0, 80), version: m.version, on: !!byDir(dir), icon: picture(root, m.icons), reach: files.reach(m), options: !!(byDir(dir) && ((m.options_ui && m.options_ui.page) || m.options_page)) };
    });
  }
  async function set(dir, action, ticket) {
    if (!readable || ticket !== generation || !real() || !Object.hasOwn(list, dir)) return overview();
    const x = byDir(dir), entry = list[dir];
    try {
      if (action === 'options') { if (x) options(x); }
      else if (action === 'on') { if (!x) await load(dir, { ...entry, on: true }); }
      else if (action === 'off' || action === 'remove') {
        if (x) unload(x);
        const root = path.join(home, dir), removed = path.join(home, '.removed-' + dir);
        let moved = false;
        try {
          if (action === 'off') list[dir] = { ...entry, on: false };
          else {
            if (fs.existsSync(root)) { replaceFile(root, removed); moved = true; }
            delete list[dir];
          }
          saveList();
        } catch (e) {
          list[dir] = entry;
          if (moved) replaceFile(removed, root);
          if (x && ticket === generation) await load(dir);
          throw e;
        }
        if (action === 'remove') {
          const id = entry.id || (x && x.ext.id);
          if (id) {
            await ses.clearStorageData({ origin: 'chrome-extension://' + id }).catch(() => {});
            for (const kind of ['Local Extension Settings', 'Sync Extension Settings']) try { fs.rmSync(path.join(sessionDir, kind, id), { recursive: true, force: true }); } catch {}
          }
          try { removeTree(removed); } catch { /* retry on next start */ }
        }
      }
    } catch (e) { notify(String(e.message).slice(0, 200)); }
    return overview();
  }

  return {
    decide, cleanDisk, wipeSites, menuFor, buttons, overview,
    install() { const ticket = generation; return serial(() => install(ticket)); },
    set(dir, action) { const ticket = generation; return serial(() => set(dir, action, ticket)); },
    attach() {
      ses = session();
      ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'extension-preload.js') });
      ses.registerPreloadScript({ type: 'service-worker', filePath: path.join(__dirname, 'extension-preload.js') });
      watchWorkers();
      ses.protocol.handle(STAND_IN, async (request) => {
        const it = standIns.get(request.url);
        return it ? new Response(await fs.promises.readFile(it.file), { headers: { 'content-type': it.type, 'access-control-allow-origin': '*' } }) : Response.error();
      });
      ses.cookies.on('changed', (_e, cookie, cause, removed) => emit('cookies.onChanged', (x) => (has(x, 'cookies') && files.allowsHost(x.m, cookieUrl(cookie)) ? [{ cookie: cookieOut(cookie), cause: cause === 'inserted' ? 'explicit' : cause, removed }] : null)));
      app.on('web-contents-created', (_e, wc) => { if (wc.getType() === 'webview') watchTab(wc); });
    },
    start() {
      const ticket = generation;
      return serial(async () => {
        if (ticket !== generation) return;
        readList();
        if (!readable) return;
        recover();
        for (const dir of Object.keys(list)) {
          if (ticket !== generation) break;
          if (list[dir].on && !byDir(dir)) await load(dir).catch(() => console.error('Extension not loaded'));
        }
      });
    },
    stop() { generation++; for (const x of [...running.values()]) try { unload(x); } catch { console.error('Extension could not be unloaded'); } active = null; },
    activated(id) { active = id; draw(); emit('tabs.onActivated', () => [{ tabId: id, windowId: WINDOW }]); },
    press(id, at) { const x = running.get(id); if (x) press(x, at); },
    // "Erase everything": the extensions, their settings and the session folder (what is still open goes at the next start)
    erase() { this.stop(); list = {}; fs.rmSync(home, { recursive: true, force: true }); for (const kind of ['Local Extension Settings', 'Sync Extension Settings', 'IndexedDB']) try { fs.rmSync(path.join(sessionDir, kind), { recursive: true, force: true }); } catch { /* in use */ } },
  };
};
module.exports.STAND_IN = STAND_IN;
