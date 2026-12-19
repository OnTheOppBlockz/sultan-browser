// Runs inside every web page, in an isolated world: the page itself can't see or call anything here.
// It only talks to the Sultan window (never to the page) through sendToHost.
const { ipcRenderer, contextBridge } = require('electron');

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

/* ---------- staying signed in on sites that keep it in their own storage (e.g. Discord) ---------- */
// Sultan's sessions live in memory, so a site's localStorage would be gone after every lock. With
// "Stay signed in" on, it's handed to Sultan's encrypted vault now and then, and given back here at the
// next visit, before the site's own code runs. Top-level secure pages only.
if (location.protocol === 'https:' && window.top === window) {
  try {
    const items = ipcRenderer.sendSync('sultan:storage-get');
    if (items && typeof items === 'object' && localStorage.length === 0) for (const [k, v] of Object.entries(items)) { try { localStorage.setItem(k, v); } catch { break; } }
  } catch { /* storage blocked on this page */ }
  let last = '';
  const keep = () => {
    try {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = localStorage.getItem(k); }
      const sig = JSON.stringify(out);
      if (sig === last) return;
      last = sig;
      ipcRenderer.send('sultan:storage-keep', out);
    } catch { /* storage blocked */ }
  };
  addEventListener('load', () => setTimeout(keep, 3000));
  addEventListener('pagehide', keep);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); });
  setInterval(keep, 20000);
}

/* ---------- Sultan's own start page: the "Add a site" tile asks the Sultan window to open its form ---------- */
if (location.protocol === 'file:' && /\/start\.html$/.test(location.pathname)) {
  addEventListener('message', (e) => { if (e.source === window && e.data && e.data.sultanStart === 'add-site') ipcRenderer.sendToHost('start-add-site'); });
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

/* ---------- video pop-out (like Opera GX): a button on the video you point at ---------- */
// Runs in Sultan's isolated world; the button lives in a closed shadow root the page can't reach or style.
(function sultanVideoPopout() {
  let enabled = true;
  try { enabled = (ipcRenderer.sendSync('sultan:identity') || {}).popout !== false; } catch { /* keep on */ }
  if (!enabled || !/^https?:$/.test(location.protocol)) return;
  let host = null, btn = null, target = null, hideTimer = null;
  const build = () => {
    host = document.createElement('div');
    host.style.cssText = 'position:fixed;z-index:2147483647;left:0;top:0;width:0;height:0;pointer-events:none;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = '<style>button{pointer-events:auto;position:fixed;display:flex;align-items:center;gap:6px;padding:6px 12px 6px 10px;border:0;border-radius:3px;'
      + 'background:rgba(12,10,16,.86);color:#fff;font:600 12px "Segoe UI",system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.5);'
      + 'opacity:0;transition:opacity .15s;transform:translateX(-50%)}button.on{opacity:1}button:hover{background:rgba(250,30,78,.92)}'
      + 'svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}</style>'
      + '<button type="button" title="Pop out: watch in a small window that stays on top"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/></svg>Pop out</button>';
    btn = root.querySelector('button');
    btn.addEventListener('click', async (e) => {
      e.preventDefault(); e.stopPropagation();
      const v = target;
      hide();
      if (!v) return;
      try { if (document.pictureInPictureElement === v) await document.exitPictureInPicture(); else { v.disablePictureInPicture = false; await v.requestPictureInPicture(); } } catch { /* the site blocks it */ }
    }, true);
    (document.documentElement || document).appendChild(host);
  };
  const hide = () => { clearTimeout(hideTimer); if (btn) btn.classList.remove('on'); target = null; };
  const showFor = (v) => {
    if (document.fullscreenElement) return;
    const r = v.getBoundingClientRect();
    if (r.width < 240 || r.height < 135 || r.bottom < 0 || r.top > innerHeight) return;
    if (!host || !host.isConnected) build();
    target = v;
    btn.style.left = Math.round(r.left + r.width / 2) + 'px';
    btn.style.top = Math.round(Math.max(4, r.top) + 10) + 'px';
    btn.classList.add('on');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, 2600);
  };
  // The video under the pointer (sites often lay transparent controls over it)
  const videoAt = (x, y) => {
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && r.width >= 240) return v;
    }
    return null;
  };
  let last = 0;
  addEventListener('pointermove', (e) => {
    const now = Date.now();
    if (now - last < 120) return;
    last = now;
    if (btn && e.composedPath && e.composedPath().includes(btn)) { clearTimeout(hideTimer); return; }
    const v = videoAt(e.clientX, e.clientY);
    if (v) showFor(v); else if (target) hide();
  }, { capture: true, passive: true });
  addEventListener('scroll', () => { if (target) hide(); }, { capture: true, passive: true });
})();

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
  try { require('electron').webFrame.executeJavaScript(code).catch(() => {}); } catch { /* page gone */ }
})();


// Only https sites (and localhost for testing) are ever autofilled or captured
const secureContext = () => location.protocol === 'https:' || location.hostname === 'localhost';
const isTop = () => window.top === window;

function visible(el) {
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
}

const passwordFields = (root = document) => [...root.querySelectorAll('input[type=password]')].filter(visible);

// The username box is the closest text-like input before the password box
function usernameFor(password) {
  const scope = password.form || document;
  let found = null;
  for (const input of scope.querySelectorAll('input')) {
    if (input === password || !visible(input)) continue;
    if (!/^(text|email|tel|)$/i.test(input.getAttribute('type') || '')) continue;
    if (input.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING) found = input;
  }
  return found;
}

// First step of a two-step sign-in: an email/username box with no password box yet
function usernameOnly(scope) {
  return [...scope.querySelectorAll('input')].find((input) => {
    if (!visible(input) || !input.value) return false;
    if (!/^(text|email|tel|)$/i.test(input.getAttribute('type') || '')) return false;
    const hint = [input.type, input.name, input.id, input.autocomplete, input.placeholder].join(' ');
    return /email|user|login|account|phone|mail/i.test(hint);
  });
}

function setValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
  setter.call(input, value); // goes around frameworks that watch the value property
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/* ---------- autofill ---------- */

let askedFor = 0;
function scan() {
  if (!isTop() || !secureContext()) return;
  const count = passwordFields().length;
  if (count > 0 && askedFor === 0) ipcRenderer.sendToHost('logins-request', location.origin);
  askedFor = count;
}

ipcRenderer.on('logins-fill', (_e, creds) => {
  if (!isTop() || !secureContext() || !creds || !creds.length) return;
  const [login] = creds; // most recently used account for this site
  const password = passwordFields().find((p) => !p.value);
  if (!password) return;
  const user = usernameFor(password);
  if (user && !user.value) setValue(user, login.username);
  setValue(password, login.password);
});

let scanTimer;
const scheduleScan = () => { clearTimeout(scanTimer); scanTimer = setTimeout(scan, 350); };

// Lets the Sultan window tell a successful sign-in (no password box any more) from a failed one
const reportState = () => { if (isTop() && secureContext()) ipcRenderer.sendToHost('logins-state', passwordFields().length); };

document.addEventListener('DOMContentLoaded', () => {
  scan();
  new MutationObserver(scheduleScan).observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(reportState, 700);
});

/* ---------- capture (ask to save after you sign in) ---------- */

let lastSent = '';
function capture(scope) {
  if (!isTop() || !secureContext()) return;
  scope = scope || document;
  const password = passwordFields(scope).find((p) => p.value);
  if (!password) {
    const first = usernameOnly(scope);
    if (first) ipcRenderer.sendToHost('logins-username', { origin: location.origin, username: first.value });
    return;
  }
  const user = usernameFor(password);
  const username = user ? user.value : '';
  const key = username + '\u0000' + password.value;
  if (key === lastSent) return;
  lastSent = key;
  ipcRenderer.sendToHost('logins-capture', { origin: location.origin, username, password: password.value });
  setTimeout(reportState, 1600); // sign-ins that don't reload the page
}

document.addEventListener('submit', (e) => capture(e.target), true);
document.addEventListener('click', (e) => {
  const button = e.target && e.target.closest && e.target.closest('button, input[type=submit], input[type=button], [role=button]');
  if (button) capture(button.form || document);
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') capture(e.target.form || document);
}, true);

/* ---------- redirect guard: tell Sultan which links you really clicked ---------- */
// Sent synchronously, so it always arrives before the navigation it explains.
function intent(url) {
  try {
    const u = new URL(url, location.href);
    if (u.protocol === 'http:' || u.protocol === 'https:') ipcRenderer.sendSync('nav-intent', u.href);
  } catch { /* not a link */ }
}
const linkOf = (target) => target && target.closest && target.closest('a[href], area[href]');
const onPointer = (e) => {
  if (!e.isTrusted) return;               // only real clicks by you, never clicks faked by the page
  if (!isTop()) return;                   // clicks inside frames (ads, embedded players) never vouch for a page-wide navigation
  const a = linkOf(e.target);
  if (a) intent(a.href);
};
document.addEventListener('click', onPointer, true);
document.addEventListener('auxclick', onPointer, true);   // middle-click: open in new tab
document.addEventListener('submit', (e) => {
  if (!e.isTrusted || !isTop()) return;
  const form = e.target;
  intent((e.submitter && e.submitter.getAttribute('formaction')) || form.getAttribute('action') || location.href);
}, true);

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
