// Camera, microphone, location, messages and files: what a site may do, asked once and remembered.
// main.js shares its state and helpers through ctx.
const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { frameOwner, frameCurrent, permissionFrame } = require('./page-asks');

module.exports = (ctx) => {
/* ---------- site permissions: camera, microphone, location, notifications ---------- */
// Asked once per site in a bar above the page; the answer is kept with the site's other ctx.settings (encrypted).
const ASKABLE = { media: 1, geolocation: 1, notifications: 1, 'clipboard-read': 1, midi: 1 };
// Never a question in Chrome either: keeping the screen on (recipes, videos), protected films (Netflix)
const ALWAYS = { fullscreen: 1, 'clipboard-sanitized-write': 1, pointerLock: 1, 'screen-wake-lock': 1, mediaKeySystem: 1 };
// The engine only knows yes and no, so a site nobody has answered yet would read "blocked" and never ask (Meet, WhatsApp).
// Pages learn from here what you really blocked; the rest reads "not asked yet" (guest-preload.js).
ipcMain.on('sultan:perm-blocked', (e, ...args) => {
  if (args.length) { e.returnValue = Object.keys(PERM_KINDS); return; }
  const from = e.senderFrame ? e.senderFrame.url : '';
  e.returnValue = Object.keys(PERM_KINDS).filter((k) => ctx.mode !== 'real' || sitePerm(from, k) === 'block');
});
const PERM_KINDS = { camera: 1, microphone: 1, geolocation: 1, notifications: 1, 'clipboard-read': 1, midi: 1 };
const pendingPerms = new Map(); // id -> one question, possibly several callbacks from that same document
let permSeq = 0;
function permKinds(permission, details) {
  if (permission !== 'media') return [permission];
  const types = (details && details.mediaTypes) || [];
  const out = [];
  if (types.includes('video')) out.push('camera');
  if (types.includes('audio')) out.push('microphone');
  return out.length ? out : ['camera', 'microphone'];
}
function sitePerm(origin, kind) {
  let host = '';
  try { host = new URL(origin).hostname; } catch { return ''; }
  const p = ctx.videoPrefs[ctx.siteKey(host)];
  return (p && p.perms && p.perms[kind]) || '';
}
function setSitePerm(host, kind, value) {
  const k = ctx.siteKey(host);
  if (!k) return;
  const cur = { ...(ctx.videoPrefs[k] || {}) };
  const perms = { ...(cur.perms || {}) };
  if (value) perms[kind] = value; else delete perms[kind];
  if (Object.keys(perms).length) cur.perms = perms; else delete cur.perms;
  if (Object.keys(cur).length) ctx.videoPrefs[k] = cur; else delete ctx.videoPrefs[k];
  ctx.saveVault();
}
// A pop-up window can't show Sultan's note about which site fills the screen, so none may: it could draw a false lock screen
const popUp = (wc) => { try { return ctx.signInWins.has(BrowserWindow.fromWebContents(wc)); } catch { return false; } };
// A question belongs to the page that asked. Once the tab shows another page, an answer must not count for the old one any more
const watchedTabs = new WeakSet();
function finishQuestion(id, allow, remember = false, notify = false) {
  const p = pendingPerms.get(id);
  if (!p) return;
  pendingPerms.delete(id); clearTimeout(p.timer);
  if (!p.session || p.session !== ctx.unlocked || ctx.mode !== 'real' || p.window !== ctx.mainWin || !p.window || p.window.isDestroyed() || !frameCurrent(p.wc, p.binding)) { allow = false; remember = false; }
  if (remember) {
    try { for (const k of p.kinds) setSitePerm(p.host, k, allow ? 'allow' : 'block'); }
    catch { allow = false; } // still settle every callback if saving fails
  }
  for (const cb of p.callbacks) { try { cb(!!allow); } catch { /* gone */ } }
  if (notify && ctx.mainWin && !ctx.mainWin.isDestroyed()) {
    try { ctx.mainWin.webContents.send('perm-over', id); } catch { /* window gone */ }
  }
}
function watchMoves(wc) {
  if (watchedTabs.has(wc)) return;
  watchedTabs.add(wc);
  const departed = () => {
    for (const [id, p] of pendingPerms) if (p.wc === wc) finishQuestion(id, false, false, true);
  };
  const childDeparted = () => {
    for (const [id, p] of pendingPerms) if (p.wc === wc && !p.binding.top) finishQuestion(id, false, false, true);
  };
  wc.on('did-start-navigation', (e) => {
    if (e.isSameDocument) return;
    if (e.isMainFrame) departed(); else childDeparted();
  });
  wc.on('did-frame-navigate', (e) => { if (e.isMainFrame === false) childDeparted(); });
  wc.on('did-navigate', departed);
  wc.on('render-process-gone', departed);
  wc.once('destroyed', departed);
}
// A page that keeps asking is told no: six permission questions in half a minute are enough
const asked = new WeakMap();
function asksTooOften(wc) {
  const recent = (asked.get(wc) || []).filter((t) => Date.now() - t < 30000);
  if (recent.length < 6) recent.push(Date.now()); else return true;
  asked.set(wc, recent);
  return false;
}
function enqueueQuestion(wc, cb, host, site, kinds, file, binding, key = null) {
  const session = ctx.unlocked;
  if (!session || !frameCurrent(wc, binding)) { cb(false); return; }
  // Only identical top-level document requests share an answer; never files or ambiguous frames.
  if (key) for (const p of pendingPerms.values()) {
    if (p.wc === wc && p.key === key && p.binding.frame === binding.frame && p.session === session && p.window === ctx.mainWin) {
      if (p.callbacks.length >= 6) cb(false); else p.callbacks.push(cb);
      return;
    }
  }
  if (asksTooOften(wc)) { cb(false); return; }
  const id = ++permSeq;
  const timer = setTimeout(() => finishQuestion(id, false, false, true), 120000);
  pendingPerms.set(id, { callbacks: [cb], timer, host, kinds, wc, key, binding, session, window: ctx.mainWin });
  watchMoves(wc);
  try { ctx.mainWin.webContents.send('perm-ask', { id, wcId: wc.id, host: site, kinds, ...(file ? { file } : {}) }); }
  catch { finishQuestion(id, false); }
}
function permissionRequest(wc, permission, cb, details = {}) {
  // An email address or a link for another app: Sultan ctx.asks and opens it itself
  if (permission === 'openExternal') {
    cb(false);
    if (ctx.mode === 'real' && wc && !wc.isDestroyed() && wc.getType() === 'webview' && details.externalURL) {
      const binding = permissionFrame(wc, details);
      if (binding) ctx.asks.external(wc, details.externalURL, binding);
    }
    return;
  }
  if (ALWAYS[permission]) return cb(permission !== 'fullscreen' || !popUp(wc));
  if (permission === 'display-capture') return cb(!!wc && !wc.isDestroyed() && ctx.mode === 'real'); // the picker is the question (page-asks.js)
  if (!ASKABLE[permission] || ctx.mode !== 'real' || !wc || wc.isDestroyed() || wc.getType() !== 'webview') return cb(false);
  const binding = permissionFrame(wc, details);
  if (!binding) return cb(false);
  const origin = binding.site;
  let host = '', site = '';
  try { const u = new URL(origin); if (u.protocol !== 'https:' && !ctx.localAddress(u.hostname)) return cb(false); host = u.hostname; site = u.origin === 'null' ? host : u.origin; } catch { return cb(false); }
  const kinds = permKinds(permission, details);
  const answers = kinds.map((k) => sitePerm(origin, k));
  if (answers.every((a) => a === 'allow')) return cb(true);
  if (answers.some((a) => a === 'block')) return cb(false);
  if (!ctx.mainWin || ctx.mainWin.isDestroyed()) return cb(false);
  let key = null;
  // A URL is insufficient to identify an iframe. Only a positively identified main frame may coalesce.
  if (details.isMainFrame === true && details.requestingUrl) {
    try {
      const requested = new URL(details.requestingUrl), top = new URL(wc.getURL());
      if (requested.href === top.href) key = JSON.stringify([requested.href, permission, kinds]);
    } catch { /* no shared question */ }
  }
  enqueueQuestion(wc, cb, host, site, kinds, undefined, binding, key);
}
// Files you give a page (photo and text editors): reading one you picked or dropped is fine, changing it is asked once per
// file. The engine doesn't wait for an answer here, so the page ctx.asks through guest-preload.js and then tries again.
const mayChange = new Set(); // origin and path
const wantsChange = new Map(); // origin -> the path just asked about
function fileCheck(origin, { fileAccessType, filePath }) {
  if (ctx.mode !== 'real' || !filePath) return false;
  if (fileAccessType === 'readable') return true;
  for (let p = filePath; ; p = path.dirname(p)) { if (mayChange.has(ctx.originOf(origin) + p)) return true; if (p === path.dirname(p)) break; }
  wantsChange.set(ctx.originOf(origin), filePath);
  return false;
}
ipcMain.handle('sultan:file-ask', (e, ...args) => {
  if (args.length) return false;
  const wc = e.sender, binding = frameOwner(wc, e.senderFrame);
  if (!binding) return false;
  const origin = ctx.originOf(binding.site), file = wantsChange.get(origin);
  if (!origin || !file || ctx.mode !== 'real' || wc.getType() !== 'webview' || !ctx.recentGesture(wc) || !ctx.mainWin || ctx.mainWin.isDestroyed()) return false;
  wantsChange.delete(origin);
  return new Promise((resolve) => {
    const host = new URL(origin).hostname;
    const cb = (yes) => { if (yes) mayChange.add(origin + file); resolve(!!yes); };
    enqueueQuestion(wc, cb, host, binding.site, [], path.basename(file), binding);
  });
});
function permissionCheck(wc, permission, requestingOrigin, details = {}) {
  if (permission === 'fileSystem') return fileCheck(requestingOrigin, details);
  if (ALWAYS[permission]) return permission !== 'fullscreen' || !popUp(wc);
  if (!ASKABLE[permission] || ctx.mode !== 'real') return false;
  if (wc && !wc.isDestroyed() && wc.getType() !== 'webview') return false;
  const one = permission === 'media' && { video: 'camera', audio: 'microphone' }[details.mediaType];
  return (one ? [one] : permKinds(permission)).some((k) => sitePerm(requestingOrigin, k) === 'allow');
}
ipcMain.on('perm:answer', (e, id, allow, remember) => {
  if (!ctx.fromUI(e) || !Number.isSafeInteger(id) || id <= 0) return;
  if (typeof allow !== 'boolean' || typeof remember !== 'boolean') return finishQuestion(id, false, false);
  finishQuestion(id, allow, remember);
});
ipcMain.handle('perm:list', (e, ...args) => {
  if (!ctx.fromUI(e) || args.length) return [];
  return Object.entries(ctx.videoPrefs).filter(([, v]) => v && v.perms && Object.keys(v.perms).length)
    .map(([site, v]) => ({ site, perms: { ...v.perms } })).sort((a, b) => a.site.localeCompare(b.site));
});
ipcMain.handle('perm:set', (e, site, kind, value) => {
  if (!ctx.fromUI(e) || typeof site !== 'string' || !site || site.length > 120 || /\s/.test(site) ||
      !['camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read', 'midi'].includes(kind) ||
      !['allow', 'block', ''].includes(value)) return false;
  setSitePerm(site, kind, value);
  return true;
});
// Locking: nobody is asked any more, and what files a page may change is forgotten
function forgetAsks() {
  mayChange.clear(); wantsChange.clear();
  for (const id of pendingPerms.keys()) finishQuestion(id, false, false, true);
}

return { permissionRequest, permissionCheck, forgetAsks, sitePerm };
};
