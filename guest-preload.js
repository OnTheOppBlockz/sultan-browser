// Runs inside every web page, in an isolated world: the page itself can't see or call anything here.
// It only talks to the Sultan window (never to the page) through sendToHost.
const { ipcRenderer, contextBridge } = require('electron');

/* ---------- Google sign-in: shown as Firefox (same code as signin-preload.js) ---------- */
(function sultanSignInIdentity() {
  if (!/^(accounts\.google\.com|accounts\.youtube\.com)$/i.test(location.hostname) || location.protocol !== 'https:') return;
  const v = 128 + Math.max(0, Math.floor((Date.now() - Date.UTC(2024, 6, 9)) / (28 * 864e5)));
  const plat = process.platform === 'win32' ? ['Windows NT 10.0; Win64; x64', 'Win32', 'Windows NT 10.0; Win64; x64']
    : process.platform === 'darwin' ? ['Macintosh; Intel Mac OS X 10.15', 'MacIntel', 'Intel Mac OS X 10.15'] : ['X11; Linux x86_64', 'Linux x86_64', 'Linux x86_64'];
  const ua = `Mozilla/5.0 (${plat[0]}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
  const fn = (ua, platform, oscpu) => {
    const P = Navigator.prototype;
    const set = (k, val) => { try { Object.defineProperty(P, k, { get: () => val, configurable: true }); } catch (e) { /* ignore */ } };
    set('userAgent', ua);
    set('appVersion', '5.0 (' + ua.slice(ua.indexOf('(') + 1, ua.indexOf(';')) + ')');
    set('platform', platform);
    set('vendor', '');
    set('productSub', '20100101');
    set('oscpu', oscpu);
    try { delete P.userAgentData; } catch (e) { /* ignore */ }
    try { delete window.chrome; } catch (e) { /* ignore */ }
  };
  try {
    contextBridge.executeInMainWorld({ func: fn, args: [ua, plat[1], plat[2]] });
  } catch { /* older engine: the server still sees Firefox */ }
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
  const a = linkOf(e.target);
  if (a) intent(a.href);
};
document.addEventListener('click', onPointer, true);
document.addEventListener('auxclick', onPointer, true);   // middle-click: open in new tab
document.addEventListener('submit', (e) => {
  if (!e.isTrusted) return;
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
