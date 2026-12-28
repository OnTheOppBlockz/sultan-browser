// Runs inside every web page, in an isolated world: the page itself can't see or call anything here.
// It only talks to the Sultan window (never to the page) through sendToHost.
const { ipcRenderer, contextBridge, webFrame } = require('electron');
ipcRenderer.on('rest', () => webFrame.clearCache()); // you left this tab a while ago (ui-tab-select.js)

// What Sultan adds (the autofill list) is built piece by piece with a style sheet of its own: strict
// pages such as YouTube refuse markup and styles given as text.
const dress = (root, css) => { const sheet = new CSSStyleSheet(); sheet.replaceSync(css); root.adoptedStyleSheets = [sheet]; };

/* ---------- what pages are shown about the browser (same code as signin-preload.js) ---------- */
/* IDENTITY-START */
(function sultanIdentity() {
  // Everywhere: a complete, ordinary Google Chrome (the engine underneath really is Chrome's), so Sultan
  // doesn't stand out and Google's sign-in doesn't take it for an "embedded" app browser.
  // Optional (Settings): on Google's sign-in pages only, an ordinary Firefox instead.
  let id = { google: 'chrome' };
  try { id = ipcRenderer.sendSync('sultan:identity') || id; } catch { /* keep the default */ }
  const googleSignIn = location.protocol === 'https:' && /^(accounts\.google\.com|accounts\.youtube\.com)$/i.test(location.hostname);
  const win = process.platform === 'win32', mac = process.platform === 'darwin';

  if (googleSignIn && id.google === 'firefox') {
    const v = 128 + Math.max(0, Math.floor((Date.now() - Date.UTC(2024, 6, 9)) / (28 * 864e5)));
    const plat = win ? ['Windows NT 10.0; Win64; x64', 'Win32', 'Windows NT 10.0; Win64; x64']
      : mac ? ['Macintosh; Intel Mac OS X 10.15', 'MacIntel', 'Intel Mac OS X 10.15'] : ['X11; Linux x86_64', 'Linux x86_64', 'Linux x86_64'];
    const ua = `Mozilla/5.0 (${plat[0]}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
    const ff = (ua, platform, oscpu) => {
      const P = Navigator.prototype;
      const set = (k, val) => { try { Object.defineProperty(P, k, { get: () => val, configurable: true }); } catch (e) { /* ignore */ } };
      set('userAgent', ua); set('appVersion', '5.0 (' + ua.slice(ua.indexOf('(') + 1, ua.indexOf(';')) + ')');
      set('platform', platform); set('vendor', ''); set('productSub', '20100101'); set('oscpu', oscpu);
      try { delete P.userAgentData; } catch (e) { /* ignore */ }
      try { delete window.chrome; } catch (e) { /* ignore */ }
    };
    try { contextBridge.executeInMainWorld({ func: ff, args: [ua, plat[1], plat[2]] }); } catch { /* the server still sees Firefox */ }
    return;
  }

  const chrome = (platformName) => {
    // functions made here look like the browser's own when a page inspects them
    const nativeToString = Function.prototype.toString;
    const disguised = new WeakMap();
    const fakeToString = function toString() { return disguised.has(this) ? 'function ' + disguised.get(this) + '() { [native code] }' : nativeToString.call(this); };
    disguised.set(fakeToString, 'toString');
    try { Object.defineProperty(Function.prototype, 'toString', { value: fakeToString, configurable: true, writable: true }); } catch (e) { /* ignore */ }
    const nat = (fn, name) => { disguised.set(fn, name || fn.name); return fn; };
    // The same for everything Sultan wraps below, until the page itself starts (see the last lines of this file)
    const RealProxy = Proxy;
    window.Proxy = function (target, handler) { const p = new RealProxy(target, handler); if (typeof target === 'function') disguised.set(p, disguised.get(target) || target.name); return p; };
    window.Proxy.real = RealProxy;

    // navigator.userAgentData: the brand list of Google Chrome
    const major = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || '0';
    const brands = [{ brand: 'Chromium', version: major }, { brand: 'Google Chrome', version: major }, { brand: 'Not_A Brand', version: '24' }];
    const full = brands.map((b) => ({ brand: b.brand, version: b.brand === 'Not_A Brand' ? '24.0.0.0' : major + '.0.0.0' }));
    if (typeof NavigatorUAData !== 'undefined') {
      const U = NavigatorUAData.prototype;
      try { Object.defineProperty(U, 'brands', { get: nat(function brands_() { return brands.map((b) => ({ ...b })); }, 'get brands'), configurable: true }); } catch (e) { /* ignore */ }
      const high = U.getHighEntropyValues;
      if (high) {
        U.getHighEntropyValues = nat(function getHighEntropyValues(hints) {
          return high.call(this, hints).then((v) => {
            v.brands = brands.map((b) => ({ ...b }));
            if ('fullVersionList' in v || (Array.isArray(hints) && hints.includes('fullVersionList'))) v.fullVersionList = full.map((b) => ({ ...b }));
            if ('uaFullVersion' in v) v.uaFullVersion = major + '.0.0.0';
            if (platformName && 'platform' in v) v.platform = platformName;
            return v;
          });
        });
      }
      const toJSON = U.toJSON;
      if (toJSON) U.toJSON = nat(function toJSON() { const o = toJSON.call(this); o.brands = brands.map((b) => ({ ...b })); return o; });
    }

    // window.chrome: what an ordinary Chrome page has (app, csi, loadTimes)
    const c = window.chrome || {};
    if (!c.app) {
      c.app = {
        isInstalled: false,
        InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
        RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
        getDetails: nat(function getDetails() { return null; }),
        getIsInstalled: nat(function getIsInstalled() { return false; }),
        runningState: nat(function runningState() { return 'cannot_run'; }),
      };
    }
    const t0 = performance.timeOrigin || Date.now();
    if (!c.csi) c.csi = nat(function csi() { return { startE: t0, onloadT: t0 + (performance.timing ? performance.timing.loadEventEnd - performance.timing.navigationStart : 0), pageT: performance.now(), tran: 15 }; });
    if (!c.loadTimes) {
      c.loadTimes = nat(function loadTimes() {
        const n = performance.getEntriesByType('navigation')[0] || {};
        const s = t0 / 1000;
        return { requestTime: s, startLoadTime: s, commitLoadTime: s + (n.responseStart || 0) / 1000, finishDocumentLoadTime: s + (n.domContentLoadedEventEnd || 0) / 1000,
          finishLoadTime: s + (n.loadEventEnd || 0) / 1000, firstPaintTime: s + (n.responseEnd || 0) / 1000, firstPaintAfterLoadTime: 0, navigationType: 'Other',
          wasFetchedViaSpdy: n.nextHopProtocol === 'h2', wasNpnNegotiated: n.nextHopProtocol === 'h2', npnNegotiatedProtocol: n.nextHopProtocol || 'unknown',
          wasAlternateProtocolAvailable: false, connectionInfo: n.nextHopProtocol || 'http/1.1' };
      });
    }
    if (!window.chrome) { try { Object.defineProperty(window, 'chrome', { value: c, writable: true, configurable: true, enumerable: true }); } catch (e) { /* ignore */ } }
  };
  try { contextBridge.executeInMainWorld({ func: chrome, args: [win ? 'Windows' : mac ? 'macOS' : 'Linux'] }); } catch { /* older engine */ }
})();
/* IDENTITY-END */

/* ---------- play, pause and skip on the keyboard or headphones (main.js, mediaKeys) ---------- */
(function sultanMediaKeys() {
  let toPage = null;
  ipcRenderer.on('media-key', (_e, action) => { if (toPage) try { toPage(action); } catch { /* the page is changing */ } });
  const patch = (connect) => {
    const handlers = new Map(); // what a music site offers for skipping
    const S = window.MediaSession && MediaSession.prototype;
    if (S) S.setActionHandler = new Proxy(S.setActionHandler, { apply(fn, self, args) { const r = Reflect.apply(fn, self, args); if (args[1]) handlers.set(args[0], args[1]); else handlers.delete(args[0]); return r; } });
    let paused = [];
    connect((action) => {
      if (action === 'nexttrack' || action === 'previoustrack') { const h = handlers.get(action); if (h) h({ action }); return; }
      const all = [], find = (root) => { all.push(...root.querySelectorAll('video, audio')); for (const e of root.querySelectorAll('*')) if (e.shadowRoot) find(e.shadowRoot); }; // also in players built as page components
      find(document);
      const playing = all.filter((m) => !m.paused && !m.ended && !(m.muted && m.loop));
      // Players without an element on the page only know their own handlers
      if (!all.length) { const s = navigator.mediaSession && navigator.mediaSession.playbackState, h = handlers.get(s === 'playing' ? 'pause' : 'play'); if (h && s !== 'none') h({ action: s === 'playing' ? 'pause' : 'play' }); return; }
      if (playing.length) { paused = playing; for (const m of playing) m.pause(); }
      else if (action === 'playpause') { for (const m of paused.length ? paused : all.filter((m) => m.currentTime > 0).slice(0, 1)) m.play().catch(() => {}); }
    });
  };
  try { contextBridge.executeInMainWorld({ func: patch, args: [(fn) => { toPage = fn; }] }); } catch { /* no keys here */ }
})();

/* ---------- alert, confirm, prompt ---------- */
// Drawn by Sultan (page-asks.js): the engine's own ones cover the whole window, can be repeated without end, and it has
// no prompt() at all. The page waits for the answer, as it expects.
(function sultanDialogs() {
  const patch = (show) => {
    const ask = (kind, args) => {
      const now = window.event && window.event.type;
      if (now === 'beforeunload' || now === 'pagehide' || now === 'unload') return null; // no browser shows them here
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      return show(kind, args.length ? String(args[0]) : '', args.length > 1 ? String(args[1]) : '');
    };
    const wrap = (name, answer) => { window[name] = new Proxy(window[name], { apply(fn, self, args) { const a = ask(name, args); return a === 'native' ? Reflect.apply(fn, self, args) : answer(a); } }); };
    wrap('alert', () => undefined);
    wrap('confirm', (a) => a === true);
    wrap('prompt', (a) => (typeof a === 'string' ? a : null));
  };
  try { contextBridge.executeInMainWorld({ func: patch, args: [(kind, text, value) => ipcRenderer.sendSync('sultan:dialog', kind, text.slice(0, 5000), value.slice(0, 2000))] }); } catch { /* the engine's own */ }
})();

/* ---------- camera, messages, location ...: "not asked yet" instead of "blocked" (main.js, sultan:perm-blocked) ---------- */
(function sultanPermissions() {
  if (!/^https?:$/.test(location.protocol)) return;
  const patch = (blocked, askFile, comeForward) => {
    if (!window.isSecureContext || !window.PermissionStatus) return;
    const KINDS = { camera: 'camera', video_capture: 'camera', microphone: 'microphone', audio_capture: 'microphone', geolocation: 'geolocation', notifications: 'notifications', 'clipboard-read': 'clipboard-read', clipboard_read: 'clipboard-read', midi: 'midi' };
    // a frame from another site may only ask when the page around it allows it
    const mayAsk = (kind) => {
      try { return (kind === 'notifications' ? window.top === window || !!window.top.document : document.featurePolicy.allowsFeature(kind)) && !blocked().includes(kind); } catch (e) { return false; }
    };
    const change = (obj, key, kindOf, word) => {
      const d = Object.getOwnPropertyDescriptor(obj, key);
      if (!d || !d.get) return;
      Object.defineProperty(obj, key, { ...d, get: new Proxy(d.get, { apply(get, self, args) { const v = Reflect.apply(get, self, args), kind = v === 'denied' && kindOf(self); return kind && mayAsk(kind) ? word : v; } }) });
    };
    change(PermissionStatus.prototype, 'state', (s) => KINDS[s.name], 'prompt');
    if (window.Notification) change(Notification, 'permission', () => 'notifications', 'default');
    // clicking a site's message brings its tab to the front
    if (window.Notification) window.Notification = new Proxy(Notification, { construct(fn, args, target) { const n = Reflect.construct(fn, args, target); n.addEventListener('click', (e) => { if (e.isTrusted) comeForward(); }); return n; } });
    // a page that wants to change a file you gave it: Sultan asks you, then the page's own call goes ahead
    const H = window.FileSystemHandle && FileSystemHandle.prototype, F = window.FileSystemFileHandle && FileSystemFileHandle.prototype;
    if (!H || !H.queryPermission) return;
    const query = H.queryPermission, wrap = (obj, key, apply) => { obj[key] = new Proxy(obj[key], { apply }); };
    const ready = async (handle) => (await query.call(handle, { mode: 'readwrite' })) === 'granted' || askFile();
    wrap(H, 'queryPermission', async (fn, self, args) => { const v = await Reflect.apply(fn, self, args); return v === 'denied' ? 'prompt' : v; });
    wrap(H, 'requestPermission', async (fn, self, args) => { if (args[0] && args[0].mode === 'readwrite') await ready(self); return Reflect.apply(fn, self, args); });
    wrap(F, 'createWritable', async (fn, self, args) => { await ready(self); return Reflect.apply(fn, self, args); });
  };
  try { contextBridge.executeInMainWorld({ func: patch, args: [() => ipcRenderer.sendSync('sultan:perm-blocked'), () => ipcRenderer.invoke('sultan:file-ask'), () => ipcRenderer.sendToHost('come-forward')] }); } catch { /* the page reads "blocked" */ }
})();

/* ---------- staying signed in on sites that keep it in their own storage (e.g. Discord) ---------- */
// Sultan's sessions live in memory, so a site's localStorage would be gone after every lock. With
// "Stay signed in" on, it's handed to Sultan's encrypted vault now and then, and given back here at the
// next visit, before the site's own code runs. Top-level secure pages only.
if (location.protocol === 'https:' && window.top === window) {
  // Many sites sign you in with Google's Firebase, which keeps that in a small database of its own. Its records travel with the rest.
  const FIREBASE = 'sultan:firebase', DB = 'firebaseLocalStorageDb', STORE = 'firebaseLocalStorage';
  let firebase = '';
  const readFirebase = async () => {
    if (document.visibilityState !== 'visible' || !(await indexedDB.databases()).some((d) => d.name === DB && d.version === 1)) return;
    const db = await new Promise((yes, no) => { const q = indexedDB.open(DB, 1); q.onsuccess = () => yes(q.result); q.onerror = no; q.onupgradeneeded = () => q.transaction.abort(); });
    try {
      const all = await new Promise((yes, no) => { const q = db.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => yes(q.result); q.onerror = no; });
      firebase = all.length ? JSON.stringify(all) : '';
      if (firebase.length > 500000) firebase = '';
    } finally { db.close(); }
  };
  try {
    const { [FIREBASE]: records, ...items } = ipcRenderer.sendSync('sultan:storage-get') || {};
    if (localStorage.length === 0) for (const [k, v] of Object.entries(items)) { try { localStorage.setItem(k, v); } catch { break; } }
    if (records) {
      // asked for before the site's own code runs, so the site waits until the records are in; an existing database is left alone
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => { const store = q.result.createObjectStore(STORE, { keyPath: 'fbase_key' }); for (const x of JSON.parse(records)) store.put(x); };
      q.onsuccess = () => q.result.close();
      firebase = records;
    }
  } catch { /* storage blocked on this page */ }
  let last = '';
  const keep = () => {
    try {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = localStorage.getItem(k); }
      if (firebase) out[FIREBASE] = firebase;
      const sig = JSON.stringify(out);
      if (sig === last) return;
      last = sig;
      ipcRenderer.send('sultan:storage-keep', out);
    } catch { /* storage blocked */ }
  };
  const look = () => readFirebase().catch(() => {}).then(keep);
  addEventListener('load', () => setTimeout(look, 3000));
  addEventListener('pagehide', keep);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); });
  setInterval(look, 20000);
}

/* ---------- Sultan's own start page: the "Add a site" tile asks the Sultan window to open its form ---------- */
if (location.protocol === 'file:' && /\/start\.html$/.test(location.pathname)) {
  addEventListener('message', e => {
    if (e.source !== window || !e.data) return;
    const { sultanStart: action, value } = e.data;
    if (['add-site', 'edit', 'remove', 'order', 'reopen', 'background'].includes(action)) {
      ipcRenderer.sendToHost('start-action', action, value);
    }
    if (action === 'search' && typeof value === 'string' && value.trim()) {
      ipcRenderer.sendToHost('start-action', action, value);
    }
  });
  ipcRenderer.on('start-list', (_, detail) => {
    window.dispatchEvent(new CustomEvent('sultan-start-list', { detail }));
    if (detail.dials && !detail.initial) showPictures();
  });
  // Speed-dial pictures (like Opera GX): Sultan hands them over from your encrypted vault
  const showPictures = async () => {
    let pics = [];
    try { pics = await ipcRenderer.invoke('start:pictures'); } catch { return; }
    if (!Array.isArray(pics) || !pics.length) return;
    for (const tile of document.querySelectorAll('a.tile')) {
      const p = pics.find((x) => x.url === tile.href);
      const card = tile.querySelector('.card');
      if (!p || !card || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.pic)) continue;
      card.style.backgroundImage = 'url("' + p.pic + '")';
      tile.classList.add('pic');
    }
  };
  const showWallpaper = async () => {
    if (!document.body || !document.body.classList.contains('my-wallpaper')) return;
    let pic = '';
    try { pic = await ipcRenderer.invoke('start:wallpaper'); } catch { return; }
    const box = document.getElementById('mywp');
    if (!box || typeof pic !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(pic)) return;
    box.style.backgroundImage = 'url("' + pic + '")';
    box.classList.add('on');
  };
  const startExtras = () => { showPictures(); showWallpaper(); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', startExtras, { once: true }); else startExtras();
}

/* ---------- no "use Chrome instead" prompts from Google inside Sultan ---------- */
// Google's own sites push their browser with pop-overs ("Entscheide dich für Chrome", "Try Chrome").
// They are recognised by their download link or buttons and simply hidden; nothing is clicked or sent.
(function sultanNoBrowserPitch() {
  if (!/(^|\.)(google\.[a-z.]{2,6}|youtube\.com|gmail\.com)$/i.test(location.hostname)) return;
  if (/^\/(intl\/[^/]+\/)?chrome(\/|$)/i.test(location.pathname)) return; // Google's own Chrome page, if you go there yourself
  const DOWNLOAD = /\/chrome(\/|\?|$)|chrome\/(download|browser)|dl\.google\.com\/chrome|google\.com\/intl\/[^/]+\/chrome/i;
  const PITCH = /(chrome (herunterladen|installieren|testen|nutzen|verwenden)|download chrome|get chrome|try chrome|install chrome|use chrome|switch to chrome|f[üu]r chrome|chrome[^.]{0,40}browser von google|browser von google|google['’]s browser|chrome nicht nutzen)/i;
  const DISMISS = /(chrome nicht nutzen|nicht jetzt|nein,? danke|no,? thanks|not now|maybe later|sp[äa]ter|don['’]t switch)/i;
  // the pop-over around an element: a dialog, or the first box laid over the page
  const boxOf = (start) => {
    let box = start.closest('[role="dialog"],[role="alertdialog"],[aria-modal="true"]');
    if (!box) {
      for (let n = start, i = 0; n && n !== document.body && i < 10; n = n.parentElement, i++) {
        const cs = getComputedStyle(n);
        if (cs.position === 'fixed' || cs.position === 'absolute' || cs.position === 'sticky') { box = n; break; }
      }
    }
    if (!box) {
      // a card in the page itself: the biggest box around it that holds little more than the pitch
      for (let n = start.parentElement, i = 0; n && n !== document.body && i < 12; n = n.parentElement, i++) {
        if ((n.textContent || '').length > 700) break;
        box = n;
      }
    }
    if (!box || box === document.body || box === document.documentElement) return null;
    const r = box.getBoundingClientRect();
    if (r.width * r.height > innerWidth * innerHeight * 0.85) return null; // never the whole page
    return box;
  };
  // hidden only when that very box is about Chrome
  const hideIfPitch = (start) => {
    const box = boxOf(start);
    if (!box || box.dataset.sultanHidden) return;
    const text = box.textContent || '';
    if (!/chrome/i.test(text) || !(PITCH.test(text) || [...box.querySelectorAll('a[href]')].some((a) => DOWNLOAD.test(a.href)))) return;
    box.dataset.sultanHidden = '1';
    box.style.setProperty('display', 'none', 'important');
  };
  const scan = () => {
    try {
      for (const a of document.querySelectorAll('a[href]')) if (DOWNLOAD.test(a.href)) hideIfPitch(a);
      for (const b of document.querySelectorAll('button, [role="button"]')) {
        const t = (b.textContent || '').trim();
        if (t.length <= 60 && (DISMISS.test(t) || PITCH.test(t))) hideIfPitch(b);
      }
    } catch { /* page busy */ }
  };
  let timer = null;
  const soon = () => { if (!timer) timer = setTimeout(() => { timer = null; scan(); }, 150); };
  const start = () => { scan(); new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();

/* ---------- fingerprinting protection (as in Brave) ---------- */
// Canvas pictures, WebGL graphics details, audio processing and the processor count are what sites read to
// recognise a PC without cookies. Each site gets slightly changed values (the same on that site until Sultan
// locks, different on every other site), so the readouts can't be used to follow you around.
(function sultanFingerprint() {
  if (!/^https?:$/.test(location.protocol)) return;
  let fp = null;
  try { fp = ipcRenderer.sendSync('sultan:fp'); } catch { return; }
  if (!fp) return;
  const farble = (seed, cores) => {
    const rng = (s) => () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const wrap = (obj, name, make) => {
      if (!obj) return;
      const orig = obj[name];
      if (typeof orig !== 'function') return;
      try { Object.defineProperty(obj, name, { value: new Proxy(orig, { apply: make(orig) }), configurable: true, writable: true }); } catch (e) { /* leave it */ }
    };
    // a few pixels change by one shade: invisible, but the picture's "signature" differs per site
    const shake = (data, w, h) => {
      const n = w * h;
      if (!n || n > 16e6) return;
      const r = rng(seed ^ (w * 73856093) ^ (h * 19349663));
      const count = Math.min(400, Math.max(4, Math.floor(n / 50)));
      for (let i = 0; i < count; i++) {
        const px = Math.floor(r() * n) * 4, ch = Math.floor(r() * 3);
        if (data[px + 3] === 0) continue; // empty pixels stay empty
        data[px + ch] = data[px + ch] ^ 1;
      }
    };
    const C2D = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
    const getImageData = C2D && C2D.getImageData;
    wrap(C2D, 'getImageData', (orig) => (t, self, args) => {
      const img = Reflect.apply(orig, self, args);
      try { shake(img.data, img.width, img.height); } catch (e) { /* unchanged */ }
      return img;
    });
    const shaken = (canvas) => {
      const w = canvas.width, h = canvas.height;
      if (!w || !h || w * h > 16e6 || !getImageData) return null;
      const copy = document.createElement('canvas');
      copy.width = w; copy.height = h;
      const ctx = copy.getContext('2d');
      ctx.drawImage(canvas, 0, 0);
      const img = Reflect.apply(getImageData, ctx, [0, 0, w, h]);
      shake(img.data, w, h);
      ctx.putImageData(img, 0, 0);
      return copy;
    };
    const HC = window.HTMLCanvasElement && HTMLCanvasElement.prototype;
    for (const name of ['toDataURL', 'toBlob']) {
      wrap(HC, name, (orig) => (t, self, args) => {
        let c = null;
        try { c = shaken(self); } catch (e) { c = null; } // a canvas with pictures from other sites can't be read: left as it is
        return Reflect.apply(orig, c || self, args);
      });
    }
    // WebGL: the graphics card's exact name is replaced by a common one
    const GPU = { 37445: 'Google Inc. (Intel)', 37446: 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)' };
    for (const G of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      if (!G) continue;
      wrap(G.prototype, 'getParameter', (orig) => (t, self, args) => (args[0] in GPU ? GPU[args[0]] : Reflect.apply(orig, self, args)));
      wrap(G.prototype, 'readPixels', (orig) => (t, self, args) => {
        const out = Reflect.apply(orig, self, args);
        try { const d = args[6]; if (d && d.length && args[2] > 0 && args[3] > 0) shake(d, args[2], args[3]); } catch (e) { /* unchanged */ }
        return out;
      });
    }
    // Audio: sound processed by the page is changed by an amount far below hearing
    const done = new WeakSet();
    const AB = window.AudioBuffer && AudioBuffer.prototype;
    wrap(AB, 'getChannelData', (orig) => (t, self, args) => {
      const data = Reflect.apply(orig, self, args);
      try {
        if (!done.has(data) && data.length <= 500000) {
          done.add(data);
          const r = rng(seed ^ data.length);
          for (let i = 0; i < data.length; i++) data[i] = data[i] * (1 + (r() - 0.5) * 2e-7);
        }
      } catch (e) { /* unchanged */ }
      return data;
    });
    const AN = window.AnalyserNode && AnalyserNode.prototype;
    wrap(AN, 'getFloatFrequencyData', (orig) => (t, self, args) => {
      const out = Reflect.apply(orig, self, args);
      try { const d = args[0], r = rng(seed); for (let i = 0; i < d.length; i++) d[i] += (r() - 0.5) * 1e-4; } catch (e) { /* unchanged */ }
      return out;
    });
    // Processor count and memory: common values instead of your PC's exact ones
    const N = Navigator.prototype;
    const pick = Math.max(2, Math.min(cores, [4, 6, 8][seed % 3]));
    for (const [k, v] of [['hardwareConcurrency', pick], ['deviceMemory', 8]]) {
      const d = Object.getOwnPropertyDescriptor(N, k);
      if (!d || !d.get) continue;
      try { Object.defineProperty(N, k, { get: new Proxy(d.get, { apply: () => v }), configurable: true, enumerable: d.enumerable }); } catch (e) { /* leave it */ }
    }
  };
  try { contextBridge.executeInMainWorld({ func: farble, args: [fp.seed >>> 0, fp.cores || 4] }); } catch { /* page left as it is */ }
})();

/* ---------- uBlock Origin's anti-ad scripts for this site (as in Brave / uBlock) ---------- */
// Asked for synchronously and run in the page itself before any of its own scripts.
(function sultanScriptlets() {
  if (!/^https?:$/.test(location.protocol)) return;
  let code = '';
  try { code = ipcRenderer.sendSync('sultan:scriptlets', location.href) || ''; } catch { return; }
  if (!code) return;
  // Run synchronously in the page's own world, before any of its scripts. The function is rebuilt from its
  // text inside the page by Electron, so the site's script rules (CSP) can't block it.
  try { contextBridge.executeInMainWorld({ func: new Function(code) }); return; } catch { /* fall back below */ }
  try { webFrame.executeJavaScript(code).catch(() => {}); } catch { /* page gone */ }
})();


// Only https sites (and localhost for testing) are ever autofilled or captured
const secureContext = () => location.protocol === 'https:' || location.hostname === 'localhost';
const isTop = () => window.top === window;

function visible(el) {
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
}

// All input boxes in the order you see them, also those inside page components (open shadow roots), as many newer sites have
function inputsIn(root) {
  const out = [], walk = (from) => {
    for (let w = document.createTreeWalker(from, 1), n = w.nextNode(); n; n = w.nextNode()) { if (n.localName === 'input') out.push(n); if (n.shadowRoot) walk(n.shadowRoot); }
  };
  walk(root);
  // A form also owns boxes that stand somewhere else on the page (form="its id"). Asked this way, because a box named "elements" would hide the list
  if (root.localName === 'form') {
    const all = formBoxes.call(root), away = [...all].filter((n) => n.localName === 'input' && !out.includes(n));
    if (away.length) { out.push(...away); out.sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)); }
  }
  return out;
}
const formBoxes = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'elements').get;
// "Show password" turns the box into a plain one: it stays a password box for Sultan
const secrets = new WeakSet();
const isSecret = (input) => { if (input.type === 'password') secrets.add(input); return secrets.has(input); };
const passwordFields = (root = document) => inputsIn(root).filter((input) => isSecret(input) && visible(input));

const isPlain = (input) => !input.disabled && !isSecret(input) && /^(text|email|tel|)$/i.test(input.getAttribute('type') || '') && visible(input);
// The password of an account: not a code that is good for one time, nor one of several boxes for a single digit each
const isAccount = (input) => !input.disabled && input.autocomplete !== 'one-time-code' && input.maxLength !== 1;
// The username box: the one the site calls that, otherwise the closest text-like box before the password. Or a list of your accounts
function usernameFor(password) {
  const form = password.form, named = (input) => /\busername\b/.test(input.autocomplete);
  const inputs = inputsIn(form || document).filter((input) => input === password || isPlain(input));
  const before = inputs.slice(0, Math.max(0, inputs.indexOf(password))), list = form && form.querySelector('select[autocomplete~="username"]');
  return (list && visible(list) && list) || before.findLast(named) || before.at(-1) || (form && inputs.find(named)) || null;
}

// First step of a two-step sign-in: an email/username box with no password box yet
function usernameOnly(scope) {
  return inputsIn(scope).find((input) => {
    if (!input.value || !isPlain(input)) return false;
    const hint = [input.type, input.name, input.id, input.autocomplete, input.placeholder].join(' ');
    return /email|user|login|account|phone|mail/i.test(hint);
  });
}

function setValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
  setter.call(input, value); // goes around frameworks that watch the value property
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/* ---------- autofill ---------- */

let askedFor = 0;
let boxes = []; // the password boxes found last: moving the mouse must not search the page each time
function scan() {
  if (!isTop() || !secureContext()) return;
  boxes = passwordFields();
  const count = boxes.length;
  if (count > 0 && askedFor === 0) ipcRenderer.sendToHost('logins-request', location.origin);
  askedFor = count;
}

// The login waits here until you do something: scripts on the page (trackers, or something smuggled in) can read a password
// the moment it is in a field, so it only goes in when you move onto the form, click or type, and only where you can see it.
let waiting = null; // your accounts for this site, the one saved last first
let filled = null;  // { user, password, value, logins } what Sultan put in, so that another name of yours brings its own password
ipcRenderer.on('logins-fill', (_e, creds, origin) => {
  if (origin !== location.origin || !isTop() || !secureContext() || !creds || !creds.length) return;
  waiting = creds;
});
function seeThrough(node) {
  let shown = 1;
  for (let el = node; el; el = el.parentElement || el.getRootNode().host) shown *= Number(getComputedStyle(el).opacity);
  return shown < 0.2;
}
function reallyVisible(input) {
  if (!visible(input)) return false;
  if (seeThrough(input)) return false;
  const r = input.getBoundingClientRect(), x = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2, y = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2;
  if (r.width < 20 || r.height < 8 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
  const root = input.getRootNode(), at = (root.elementFromPoint ? root : document).elementFromPoint(x, y);
  return !!at && (at === input || !!input.labels && [...input.labels].some((l) => l.contains(at))); // (its label may lie over it)
}
// Where the form sends what is in it: 'here', 'elsewhere' (another site) or 'open' (readable for everyone on the way)
function sentTo(form) {
  if (!form) return 'here';
  try {
    const to = new URL(form.getAttribute('action') || location.href, document.baseURI), site = (h) => h.split('.').slice(/\.(?:[a-z]{2,3}|gouv|govt)\.[a-z]{2}$/.test('.' + h) ? -3 : -2).join('.'); // shop.co.uk, not co.uk
    if (to.protocol === 'http:' && to.origin !== location.origin) return 'open';
    return !/^https?:$/.test(to.protocol) || site(to.hostname) === site(location.hostname) ? 'here' : 'elsewhere';
  } catch { return 'elsewhere'; }
}
function fillWaiting(e) {
  if (e.isTrusted && e.type === 'pointerdown' && isTop()) scheduleScan(); // a sign-in that was there but hidden, and opens with this click
  if (!waiting || !e.isTrusted) return;
  const password = boxes.find((p) => p.isConnected && !p.value && isAccount(p) && p.autocomplete !== 'new-password' && reallyVisible(p));
  if (!password) return;
  const form = password.form, to = sentTo(form), user = usernameFor(password);
  const at = e.composedPath()[0], near = form || password.parentElement || password.getRootNode().host; // (at: also inside a component)
  const on = at instanceof Node && (at === password || at === user || near.contains(at) || near.contains(e.target));
  if (to === 'open' || (e.type === 'pointermove' && !on)) return;
  if (e.type === 'keydown' && e.key.length === 1 && (at === password || at === user)) return; // you type it yourself: that letter would end up behind what Sultan puts in
  if (to === 'elsewhere' && !(e.type === 'pointerdown' && (at === password || at === user))) return; // only when you ask for it by clicking the field
  const logins = waiting, login = accountFor(logins, user);
  if (!login) return; // you typed a name Sultan doesn't know (yet)
  waiting = null;
  if (user && !user.value) setValue(user, login.username);
  setValue(password, login.password);
  filled = { user, password, value: login.password, logins };
}
const accountFor = (logins, user) => (user && user.value ? logins.find((l) => l.username.toLowerCase() === user.value.trim().toLowerCase()) : logins[0]);
// You change the name to another account of yours: its password replaces the one Sultan put in, never one you typed
window.addEventListener('input', (e) => {
  if (!filled || !e.isTrusted || e.composedPath()[0] !== filled.user || filled.password.value !== filled.value) return;
  const login = accountFor(filled.logins, filled.user);
  if (login && login.password !== filled.value) { filled.value = login.password; setValue(filled.password, login.password); }
}, true);
for (const type of ['pointerdown', 'pointermove', 'keydown']) window.addEventListener(type, fillWaiting, { capture: true, passive: true });

let scanTimer;
const scheduleScan = () => { scanTimer ||= setTimeout(() => { scanTimer = 0; scan(); }, 350); }; // (not "once it is quiet": some pages never are)

// Lets the Sultan window tell a successful sign-in (no password box any more) from a failed one
// (one box less than when you signed in counts too: another form, to register for example, may still be there)
let whenSent = 0;
const reportState = () => { if (!isTop() || !secureContext()) return; const now = passwordFields().length; ipcRenderer.sendToHost('logins-state', now < whenSent ? 0 : now); };

if (isTop()) document.addEventListener('DOMContentLoaded', () => { // sign-in forms in frames are never filled, so nobody looks for them there
  scan();
  new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(reportState, 700);
});

/* ---------- capture (ask to save after you sign in) ---------- */

let lastSent = '';
function capture(scope) {
  if (!isTop() || !secureContext()) return;
  scope = scope || document;
  // Changing a password: the new one counts, not the old one above it. It is marked as new, or typed twice
  const typed = passwordFields(scope).filter((p) => p.value && isAccount(p));
  const password = typed.find((p) => p.autocomplete === 'new-password') || typed.find((p, i) => typed.some((q, j) => j > i && q.value === p.value)) || typed[0];
  if (!password) {
    const first = usernameOnly(scope);
    if (first) ipcRenderer.sendToHost('logins-username', { origin: location.origin, username: first.value });
    return;
  }
  const user = usernameFor(password);
  const username = user ? user.value : '';
  const key = username + '\u0000' + password.value;
  if (key === lastSent) return;
  lastSent = key; whenSent = passwordFields().length;
  ipcRenderer.sendToHost('logins-capture', { origin: location.origin, username, password: password.value });
  setTimeout(reportState, 1600); // sign-ins that don't reload the page
}

document.addEventListener('submit', (e) => capture(e.target), true);
document.addEventListener('click', (e) => {
  const at = e.composedPath()[0], button = at && at.closest && at.closest('button, input[type=submit], input[type=button], [role=button]');
  if (button) capture((button.getRootNode() === document && button.form) || document);
}, true);
document.addEventListener('keydown', (e) => {
  const at = e.composedPath()[0];
  if (e.key === 'Enter' && at && at.tagName === 'INPUT') capture((at.getRootNode() === document && at.form) || document);
}, true);

/* ---------- redirect guard: tell Sultan which links you really clicked ---------- */
// Sent synchronously, so it always arrives before the navigation it explains.
function intent(url, link = false) {
  try {
    const u = new URL(url, location.href);
    if (u.protocol === 'http:' || u.protocol === 'https:') ipcRenderer.sendSync('nav-intent', u.href, link);
  } catch { /* not a link */ }
}
// A click on a picture that is no link: the thumbnail of a video, say. Not an invisible layer laid over the page.
function onPicture(e) {
  if (!isTop() || e.type !== 'pointerdown' || !(e.target instanceof Element) || e.target.closest('a[href], area[href]')) return false;
  for (let el = e.target, i = 0; el && el !== document.body && i < 4; el = el.parentElement, i++) {
    const pic = el.matches('img, video, picture') ? el : el.querySelector('img, video, [style*="background-image"]'), r = el.getBoundingClientRect();
    if (r.width * r.height > innerWidth * innerHeight / 2) return false;
    if (pic && r.width > 40 && reallyVisible(pic)) return true;
  }
  return false;
}
// ... or on a button you can see: "Play", "Next"
function onButton(e) {
  if (!isTop() || !(e.target instanceof Element)) return false;
  const b = e.target.closest('button, [role="button"], input:is([type="button"], [type="submit"], [type="image"])'), r = b && b.getBoundingClientRect();
  return !!b && !b.closest('a[href]') && r.width * r.height < innerWidth * innerHeight / 4 && !seeThrough(b) && !!(b.innerText || b.value || b.ariaLabel || b.title || b.querySelector('svg, img') || '').toString().trim();
}
// Any real click, tap or key press, in any frame: without one, a page can't open a pop-up
const gesture = (e) => { if (e.isTrusted && (e.type !== 'keydown' || (!e.repeat && ['Enter', ' '].includes(e.key)))) { try { ipcRenderer.sendSync('nav-gesture', onPicture(e), onButton(e)); } catch { /* closing */ } } };
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, gesture, true);
// Did the page use this key itself? Asked once all its own handlers have run (main.js, pageKeyHandler)
window.addEventListener('keydown', (e) => {
  if (e.isTrusted && (e.ctrlKey || e.altKey || /^F\d/.test(e.key))) setTimeout(() => ipcRenderer.send('page-key', e.code || e.key.toLowerCase(), e.defaultPrevented), 0);
}, true);
const linkOf = (target) => target && target.closest && target.closest('a[href], area[href]');
const onPointer = (e) => {
  if (!e.isTrusted) return;               // only real clicks by you, never clicks faked by the page
  if (!isTop()) return;                   // clicks inside frames (ads, embedded players) never vouch for a page-wide navigation
  const a = linkOf(e.target);
  if (a) intent(a.href, !e.ctrlKey && !e.shiftKey && !e.metaKey && e.button === 0 && a.target !== '_blank');
};
document.addEventListener('click', onPointer, true);
document.addEventListener('auxclick', onPointer, true);   // middle-click: open in new tab
document.addEventListener('submit', (e) => {
  if (!e.isTrusted || !isTop()) return;
  const form = e.target;
  intent((e.submitter && e.submitter.getAttribute('formaction')) || form.getAttribute('action') || location.href);
}, true);
// The engine leaves this script out of a frame that its page touched while it was still empty. Clicks in there have to count
// too, so the page around it listens for them. (Only once it has loaded: touching it earlier would cause just that.)
window.sultanHere = true;
document.addEventListener('load', (e) => {
  const f = e.target;
  if (f?.tagName !== 'IFRAME' || !/^https?:/.test(f.src) || f.hasAttribute('srcdoc')) return;
  try {
    const inner = f.contentWindow;
    if (inner.sultanHere) return; // another site's frame ends here: it always has its own
    inner.sultanHere = true;
    for (const type of ['pointerdown', 'keydown']) inner.addEventListener(type, gesture, true);
  } catch { /* another site */ }
}, true);

// Has this page anything to show, or does it only pass you on? (click-trail.js) Asked at the moment it leads somewhere,
// which comes before Sultan decides. And does it carry the adult label? That counts before the page's players load.
if (isTop() && /^https?:$/.test(location.protocol)) {
  window.addEventListener('beforeunload', () => {
    if (document.body && document.querySelectorAll('p, li, article, h2, h3, td, img, video, input:not([type=hidden])').length > 15) ipcRenderer.sendSync('page-shown');
  }, true);
  const head = new MutationObserver(() => {
    if (!document.head) return;
    const adult = document.head.querySelector('meta[name="rating" i]:is([content*="adult" i], [content*="mature" i], [content*="RTA-5042" i])');
    if (adult) ipcRenderer.sendSync('page-adult');
    if (adult || document.body) head.disconnect();
  });
  head.observe(document, { childList: true, subtree: true });
}

/* ---------- remember speed and volume per site ---------- */
// Media events don't bubble, so listen in the capture phase. Changes made by the site while a video
// is starting up, or by Sultan applying your saved values, are ignored: only your own changes count.
if (isTop()) {
  const quiet = new WeakMap(); // video -> time until which changes are ignored
  const hush = (e) => quiet.set(e.target, Date.now() + 1500);
  for (const type of ['loadstart', 'loadedmetadata', 'play', 'emptied']) document.addEventListener(type, hush, true);
  let last = '';
  const report = (e) => {
    const m = e.target;
    if (!(m instanceof HTMLMediaElement) || m.tagName !== 'VIDEO') return;
    if (Date.now() < (quiet.get(m) || 0)) return;
    const applied = Number(document.documentElement.dataset.sultanApplied || 0);
    if (Date.now() - applied < 1500) return;
    if (m.readyState < 2 || m.duration < 20) return; // previews and ad snippets don't count
    const pref = e.type === 'ratechange' ? { rate: m.playbackRate } : (m.muted || m.volume === 0 ? null : { volume: m.volume });
    if (!pref) return;
    const sig = JSON.stringify(pref);
    if (sig === last) return;
    last = sig;
    ipcRenderer.sendToHost('video-pref', pref);
  };
  document.addEventListener('ratechange', report, true);
  document.addEventListener('volumechange', report, true);
}

/* ---------- private videos: remember where you stopped ---------- */
if (isTop() && location.protocol === 'sultan-video:') {
  let lastSent = 0;
  const send = (v, force) => {
    if (!v || !Number.isFinite(v.duration) || v.duration < 30) return;
    if (!force && Date.now() - lastSent < 5000) return;
    lastSent = Date.now();
    // Near the end counts as watched: start from the beginning next time
    const t = v.currentTime > v.duration - 15 ? 0 : v.currentTime;
    ipcRenderer.sendToHost('private-pos', { id: location.pathname.split('/')[1], t: Math.floor(t) });
  };
  document.addEventListener('timeupdate', (e) => { if (e.target.tagName === 'VIDEO') send(e.target, false); }, true);
  document.addEventListener('pause', (e) => { if (e.target.tagName === 'VIDEO') send(e.target, true); }, true);
  document.addEventListener('ended', (e) => { if (e.target.tagName === 'VIDEO') send(e.target, true); }, true);
  window.addEventListener('pagehide', () => send(document.querySelector('video'), true));
}

/* ---------- Sultan's own pages (start page, error page) in your language ---------- */
if (location.protocol === 'file:') {
  try { contextBridge.exposeInMainWorld('sultanPage', { i18n: () => ipcRenderer.sendSync('sultan:i18n'), allowHttp: (u) => ipcRenderer.sendSync('sultan:allow-http', String(u)), cert: (u, allow) => ipcRenderer.sendSync('sultan:cert', String(u), !!allow) }); } catch { /* English */ }
}

/* ---------- autofill: your saved addresses and cards, offered under form fields ---------- */
if (isTop() && (location.protocol === 'https:' || (location.protocol === 'http:' && /^(localhost|127\.0\.0\.1|.+\.localhost)$/.test(location.hostname)))) {
  const AC = {
    name: 'name', 'given-name': 'first', 'family-name': 'last', 'additional-name': 'skip', organization: 'org',
    'street-address': 'street', 'address-line1': 'street', 'address-line2': 'skip', 'address-line3': 'skip',
    'postal-code': 'zip', 'address-level2': 'city', 'address-level1': 'state', country: 'country', 'country-name': 'country',
    email: 'email', tel: 'phone', 'tel-national': 'phone',
    'cc-name': 'cc-name', 'cc-number': 'cc-number', 'cc-exp': 'cc-exp', 'cc-exp-month': 'cc-month', 'cc-exp-year': 'cc-year', 'cc-csc': 'skip',
  };
  const GUESS = [
    ['skip', /cvc|cvv|csc|security.?code|pr[uü]fziffer|kartenpr[uü]f/i],
    ['cc-number', /card.?(num|no\b)|cc.?num|cardnumber|kartennummer|num[eé]ro.?(de.?)?carte|n[uú]mero.?(de.?)?tarjeta|numero.?carta/i],
    ['cc-name', /name.?on.?card|card.?holder|cardholder|karteninhaber|ccname|titulaire|titular/i],
    ['cc-month', /(exp|ablauf).*(month|monat|mm\b)|cc.?month|card.?month/i],
    ['cc-year', /(exp|ablauf).*(year|jahr|yy)|cc.?year|card.?year/i],
    ['cc-exp', /expir|exp.?date|ablaufdatum|g[uü]ltig.?bis|valid.?thr|mm.?\/.?yy|caducidad|scadenza/i],
    ['email', /e.?mail|courriel|correo/i],
    ['phone', /phone|\btel\b|telephone|mobile|handy|telefon|t[eé]l[eé]fono|cellulare/i],
    ['zip', /\bzip|postal|post.?code|\bplz\b|postleitzahl|code.?postal|c[oó]digo.?postal|\bcap\b|\bcep\b/i],
    ['city', /\bcity\b|town|\bort\b|\bstadt\b|ciudad|ville|citt[aà]|wohnort/i],
    ['state', /\bstate\b|province|region|bundesland|county|provincia/i],
    ['country', /country|\bland\b|pa[ií]s|\bpays\b|paese/i],
    ['first', /first.?name|given.?name|vorname|fname|pr[eé]nom|nombre(?!.*apellido)/i],
    ['last', /last.?name|surname|family.?name|nachname|lname|apellido|cognome/i],
    ['org', /company|organi[sz]ation|firma|unternehmen|empresa|soci[eé]t[eé]/i],
    ['house', /house.?(n|\b)|haus.?n|\bhnr\b|street.?num|huisnummer|num[eé]ro.?(de.?)?(rue|calle|maison)|num.?civico/i],
    ['street', /street|address|addr|stra(ss|ß)e|anschrift|adresse|direcci[oó]n|indirizzo|line.?1/i],
    ['name', /full.?name|your.?name|\bname\b|vollst[aä]ndiger.?name/i],
  ];
  const ADDRESS_KINDS = ['name', 'first', 'last', 'org', 'street', 'zip', 'city', 'state', 'country', 'email', 'phone'];
  const labelText = (el) => {
    let t = '';
    if (el.id) { try { const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (l) t += ' ' + l.textContent; } catch { /* odd id */ } }
    const wrap = el.closest('label');
    if (wrap) t += ' ' + wrap.textContent;
    return t.slice(0, 200);
  };
  const fieldKind = (el) => {
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'SELECT')) return null;
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (el.tagName === 'INPUT' && !/^(text|email|tel|number|search|)$/.test(type)) return null;
    if (el.disabled || el.readOnly) return null;
    const ac = (el.getAttribute('autocomplete') || '').toLowerCase().trim().split(/\s+/).pop();
    if (ac === 'off' || ac === 'new-password') { /* many sites switch it off for no reason: guess anyway */ } else if (AC[ac]) return AC[ac] === 'skip' ? null : AC[ac];
    if (type === 'email') return 'email';
    if (type === 'tel') return 'phone';
    const hint = [el.name, el.id, el.getAttribute('placeholder'), el.getAttribute('aria-label'), labelText(el)].join(' ');
    for (const [k, re] of GUESS) if (re.test(hint)) return k === 'skip' ? null : k;
    return null;
  };
  const scopeOf = (el) => el.form || el.closest('form') || document;
  const fieldsIn = (scope) => [...scope.querySelectorAll('input, select')].map((el) => ({ el, kind: fieldKind(el) })).filter((f) => f.kind && visible(f.el));
  const kindFor = (el) => {
    const k = fieldKind(el);
    if (!k) return null;
    if (k.startsWith('cc-')) return 'card';
    const fields = fieldsIn(scopeOf(el)).filter((f) => ADDRESS_KINDS.includes(f.kind));
    return fields.length >= 2 ? 'address' : null; // a lone email or name box (sign-ins, newsletters) isn't an address form
  };
  const setField = (el, v) => {
    if (v === undefined || v === null || v === '') return;
    v = String(v);
    if (el.tagName === 'SELECT') {
      const low = v.toLowerCase();
      const opt = [...el.options].find((o) => o.value.toLowerCase() === low || o.textContent.trim().toLowerCase() === low)
        || [...el.options].find((o) => low.length > 2 && (o.textContent.trim().toLowerCase().startsWith(low) || low.startsWith(o.textContent.trim().toLowerCase()) && o.textContent.trim().length > 2))
        || (/^\d+$/.test(v) ? [...el.options].find((o) => Number(o.value) === Number(v) || Number(o.textContent) === Number(v) || o.value.slice(-2) === v.slice(-2) && /^\d{2,4}$/.test(o.value)) : null);
      if (!opt) return;
      el.value = opt.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (el.value) return; // never overwrite what's already there
    setValue(el, v);
  };
  // "section-a shipping street-address": which of several addresses on the page a field belongs to
  const partOf = (el) => (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/).filter((t) => /^section-|^(shipping|billing)$/.test(t)).join(' ');
  const fill = (kind, rec, scope, target) => {
    const parts = String(rec.name || '').trim().split(/\s+/), part = partOf(target);
    const fields = fieldsIn(scope).filter(({ el }) => !partOf(el) || partOf(el) === part);
    // The house number has a box of its own on some pages: "Main Street 42" or "42 Main Street"
    let street = rec.street, house = '';
    if (fields.some((f) => f.kind === 'house')) {
      const no = /^(.*\S)[\s,]+(\d+\s?[a-z]?(?:\s?[-/]\s?\d+\s?[a-z]?)?)$/i.exec(street || ''), first = /^(\d+\s?[a-z]?(?:[-/]\d+)?),?\s+(\D.*)$/i.exec(street || '');
      if (no) [, street, house] = no; else if (first) [, house, street] = first;
    }
    // A card number over several small boxes: each gets its piece
    const pieces = new Map(), boxes = fields.filter((f) => f.kind === 'cc-number').map((f) => [f.el, Number(f.el.getAttribute('maxlength'))]);
    if (kind === 'card' && boxes.length > 1 && boxes.every(([, n]) => n > 0 && n <= 6)) { let at = 0; for (const [el, n] of boxes) { pieces.set(el, String(rec.number || '').slice(at, at + n)); at += n; } }
    for (const { el, kind: k } of fields) {
      if (kind === 'card') {
        const mm = rec.expMonth ? String(rec.expMonth).padStart(2, '0') : '', yy = rec.expYear ? String(rec.expYear) : '';
        const max = Number(el.getAttribute('maxlength')) || 0;
        const val = { 'cc-name': rec.name, 'cc-number': pieces.size ? pieces.get(el) : rec.number, 'cc-month': el.tagName === 'SELECT' ? String(rec.expMonth || '') : mm,
          'cc-year': el.tagName === 'SELECT' ? yy : (max === 2 ? yy.slice(-2) : yy), 'cc-exp': mm && yy ? mm + '/' + (max && max >= 7 ? yy : yy.slice(-2)) : '' }[k];
        setField(el, val);
      } else {
        const val = { name: rec.name, first: parts[0], last: parts.slice(1).join(' '), org: rec.org, street, house, zip: rec.zip, city: rec.city, state: rec.state, country: rec.country, email: rec.email, phone: rec.phone }[k];
        setField(el, val);
      }
    }
  };

  // the little list under the field (in a closed shadow root the page can't read or restyle)
  let host = null, box = null, forEl = null, hideTimer = 0, labels = null;
  const hide = () => { if (host) host.style.display = 'none'; forEl = null; };
  const show = (el, kind, items) => {
    if (!host) {
      host = document.createElement('div');
      host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;left:0;top:0;';
      const root = host.attachShadow({ mode: 'closed' });
      dress(root, '.b{min-width:240px;max-width:360px;background:#0a0a0a;color:#f5f5f5;border:1px solid #6d4bd1;border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.45);font:13px system-ui,"Segoe UI",sans-serif;padding:4px;overflow:hidden}'
        + '.i{display:block;width:100%;text-align:left;background:none;border:0;color:inherit;padding:7px 10px;border-radius:5px;cursor:pointer;font:inherit}.i:hover,.i:focus,.i.sel{background:linear-gradient(90deg,#3b2a6e,#17112b);outline:none}'
        + '.s{display:block;opacity:.65;font-size:12px;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.f{border-top:1px solid #2a2a2a;margin-top:4px;padding-top:4px}.m{opacity:.8;font-size:12px}');
      root.append(document.createElement('div'));
      root.lastChild.className = 'b';
      box = root.querySelector('.b');
      box.addEventListener('mousedown', (e) => e.preventDefault()); // keep the focus in the field
      document.documentElement.appendChild(host);
    }
    if (!labels) { try { labels = ipcRenderer.sendSync('sultan:autofill-labels') || {}; } catch { labels = {}; } }
    box.replaceChildren();
    for (const it of items) {
      const b = document.createElement('button');
      b.className = 'i'; b.type = 'button';
      b.append(document.createTextNode(it.label || ''));
      const s = document.createElement('span'); s.className = 's'; s.textContent = it.sub || '';
      b.append(s);
      b.addEventListener('click', async () => {
        const target = forEl;
        hide();
        let rec = null;
        try { rec = await ipcRenderer.invoke('sultan:autofill-get', kind, it.id); } catch { rec = null; }
        if (rec && target) fill(kind, rec, scopeOf(target), target);
      });
      box.append(b);
    }
    const m = document.createElement('button');
    m.className = 'i f m'; m.type = 'button'; m.textContent = labels.manage || 'Manage addresses and cards\u2026';
    m.addEventListener('click', () => { hide(); ipcRenderer.sendToHost('autofill-manage'); });
    box.append(m);
    const r = el.getBoundingClientRect();
    host.style.display = 'block';
    host.style.left = Math.max(4, Math.min(r.left, innerWidth - 260)) + 'px';
    host.style.top = (r.bottom + 4 + 220 > innerHeight && r.top > 230 ? r.top - 4 - box.offsetHeight : r.bottom + 4) + 'px';
    forEl = el;
  };
  document.addEventListener('focusin', async (e) => {
    const el = e.target;
    if (!e.isTrusted || !el || el === forEl) return;
    const kind = kindFor(el);
    if (!kind) { hide(); return; }
    let items = [];
    try { items = await ipcRenderer.invoke('sultan:autofill-list', kind); } catch { items = []; }
    if (document.activeElement !== el || !items || !items.length) return;
    clearTimeout(hideTimer);
    show(el, kind, items.slice(0, 6));
  }, true);
  document.addEventListener('focusout', () => { clearTimeout(hideTimer); hideTimer = setTimeout(hide, 180); }, true);
  document.addEventListener('keydown', (e) => {
    if (!forEl || !e.isTrusted || e.isComposing) return; // only your own keys: a page must not pick an entry for you
    const rows = [...box.children], at = rows.findIndex((r) => r.classList.contains('sel'));
    if (e.key === 'Escape') hide();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (e.target !== forEl || forEl.tagName === 'SELECT') return;
      const next = e.key === 'ArrowDown' ? (at + 1) % rows.length : (at <= 0 ? rows.length : at) - 1;
      rows.forEach((r, i) => r.classList.toggle('sel', i === next));
    } else if (e.key === 'Enter' && at >= 0) rows[at].click();
    else return;
    if (e.key !== 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  document.addEventListener('input', (e) => { if (e.isTrusted && e.target === forEl && e.target.value) hide(); }, true);
  addEventListener('scroll', () => { if (forEl) hide(); }, true);

  // after you fill in a form yourself, Sultan offers to save the address or card (never the security code)
  let lastOffer = '';
  const captureForm = (scope) => {
    if (!scope) return;
    const got = {};
    for (const { el, kind } of fieldsIn(scope)) {
      const v = el.tagName === 'SELECT' ? (el.selectedOptions[0] ? el.selectedOptions[0].textContent.trim() : '') : el.value.trim();
      if (v && !got[kind]) got[kind] = v;
      else if (v && kind === 'cc-number' && /^\d{2,6}$/.test(v)) got[kind] += v; // a number over several boxes
    }
    if (got.street && got.house) got.street += ' ' + got.house;
    let offer = null;
    const digits = (got['cc-number'] || '').replace(/[\s-]/g, '');
    if (/^\d{12,19}$/.test(digits)) {
      let m = got['cc-month'], y = got['cc-year'];
      if (got['cc-exp']) { const mt = got['cc-exp'].match(/(\d{1,2})\s*[/.-]\s*(\d{2,4})/); if (mt) { m = mt[1]; y = mt[2]; } }
      offer = { kind: 'card', rec: { name: got['cc-name'] || '', number: digits, expMonth: Number(m) || 0, expYear: Number(y) || 0 } };
    } else if (got.street && (got.city || got.zip)) {
      offer = { kind: 'address', rec: { name: got.name || [got.first, got.last].filter(Boolean).join(' '), org: got.org || '', street: got.street, zip: got.zip || '', city: got.city || '', state: got.state || '', country: got.country || '', email: got.email || '', phone: got.phone || '' } };
    }
    if (!offer) return;
    const sig = JSON.stringify(offer);
    if (sig === lastOffer) return;
    lastOffer = sig;
    ipcRenderer.sendToHost('autofill-capture', offer);
  };
  document.addEventListener('submit', (e) => { if (e.isTrusted) captureForm(e.target); }, true);
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const b = e.target && e.target.closest && e.target.closest('button, input[type=submit], [role=button]');
    if (b && (b.type === 'submit' || b.getAttribute('role') === 'button' || b.tagName === 'BUTTON')) captureForm(b.form || b.closest('form'));
  }, true);
}

/* ---------- two fingers on a touchpad ---------- */
// A pinch arrives as small wheel movements with Ctrl (a mouse wheel moves in big steps and is handled by the engine).
// Pages that use it themselves, like maps, keep it.
let pinched = 0;
window.addEventListener('wheel', (e) => {
  if (!e.isTrusted || !e.ctrlKey || e.defaultPrevented || e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50) return;
  pinched += e.deltaY;
  if (Math.abs(pinched) < 25) return;
  ipcRenderer.sendToHost('pinch', pinched < 0 ? 1 : -1);
  pinched = 0;
}, { passive: true });

// Last: pages get the engine's own Proxy (see the identity block)
try { contextBridge.executeInMainWorld({ func: () => { if (window.Proxy.real) window.Proxy = window.Proxy.real; } }); } catch { /* none was put there */ }
