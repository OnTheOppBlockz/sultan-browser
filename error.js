const params = new URLSearchParams(location.search);
const code = Number(params.get('c'));
const target = params.get('u') || '';

// Initial query and live appearance use the same validated values. A live
// change must not change the failed address, error code, or available actions.
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const root = document.documentElement;
const looks = ['trace', 'light', 'dark', 'trace light'];
function applyErrorAppearance(a, o, look, calm) {
  if (hex(a)) root.style.setProperty('--accent', a);
  if (hex(o)) root.style.setProperty('--on-accent', o);
  if (looks.includes(look)) root.dataset.look = look;
  if (typeof calm === 'boolean') root.toggleAttribute('data-calm', calm);
}
applyErrorAppearance(params.get('a'), params.get('o'), params.get('look'), params.has('calm'));
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const stopEntry = () => { delete root.dataset.entryMotion; };
if (!params.has('calm') && !motion.matches) {
  const main = document.querySelector('main');
  root.dataset.entryMotion = '';
  main.addEventListener('animationend', e => {
    if ((e.target === main && e.animationName === 'page-arrive') ||
        (e.target === main.querySelector('.icon') && e.animationName === 'ring')) stopEntry();
  });
  motion.addEventListener('change', e => { if (e.matches) stopEntry(); });
}
// The shell sends its existing startAppearance payload to its own local page.
window.addEventListener('sultan-appearance', ({ detail }) => {
  if (!detail || !Array.isArray(detail.a) || !hex(detail.a[0]) || !hex(detail.a[2]) ||
      !looks.includes(detail.look) || !['full', 'reduced', 'off'].includes(detail.motion)) return;
  stopEntry();
  applyErrorAppearance(detail.a[0], detail.a[2], detail.look, detail.motion !== 'full');
});

// Pause only the recurring decorative glow; entry effects are not replayed.
let errorPageActive = true;
function syncErrorMotionVisibility() {
  document.documentElement.toggleAttribute('data-motion-hidden', !errorPageActive || document.hidden);
}
document.addEventListener('visibilitychange', syncErrorMotionVisibility);
window.addEventListener('pagehide', () => { errorPageActive = false; syncErrorMotionVisibility(); });
window.addEventListener('pageshow', () => { errorPageActive = true; syncErrorMotionVisibility(); });
syncErrorMotionVisibility();

const MESSAGES = {
  '-105': ['Can’t find this site', 'The address couldn’t be found. Check the spelling, or your internet connection.'],
  '-106': ['You’re offline', 'Your device isn’t connected to the internet.'],
  '-102': ['Connection refused', 'The site didn’t accept the connection.'],
  '-109': ['Address unreachable', 'The site can’t be reached from your network.'],
  '-118': ['Connection timed out', 'The site took too long to respond.'],
  '-100': ['Connection closed', 'The connection was closed unexpectedly.'],
  '-101': ['Connection reset', 'The connection was reset while loading.'],
  '-20': ['Blocked', 'Something went wrong while loading the page.'],
  '-202': ['Connection isn’t private', 'The site’s security certificate can’t be trusted, so Sultan won’t load it.'],
  '-200': ['Connection isn’t private', 'The site’s security certificate doesn’t match its address, so it won’t be loaded.'],
  '-201': ['Connection isn’t private', 'Your device’s clock may be wrong, or the site’s certificate has a problem.'],
  '2001': ['Sultan stopped an ad page', 'Something tried to send this tab to an address on the ad and malware lists (the same lists Brave and uBlock Origin use), so it was stopped before it could take over the tab.'],
  '2002': ['This site is on a scam list', 'It was reported for scams, phishing or malware. Don’t enter passwords or card details there, and don’t download anything.'],
  '2003': ['Sultan stopped an ad for an adult site', 'A page tried to send you to an adult site, so it was stopped.'],
  '1001': ['This page crashed', 'The page stopped working, usually because it ran out of memory. Try again, or close some tabs first.'],
  '-501': ['Connection isn’t private', 'Something went wrong while loading the page.'],
  '3001': ['This site has no secure connection', 'Sultan tried to open it securely (https), but the site doesn’t offer that. If you continue, what you see and type there can be read or changed by others on the network.'],
};

// Only use a specific explanation when Chromium's code establishes the cause.
const genericDetail = 'Something went wrong while loading the page.';
const generic = ['Can’t reach this page', genericDetail];
const blocked = ['Blocked', genericDetail];
const certificate = ['Connection isn’t private', 'The site’s security certificate can’t be trusted, so Sultan won’t load it.'];
const timedOut = ['Connection timed out', genericDetail];
// These failures establish a block, but not who blocked it. Never recommend
// switching the content blocker off for a browser, network or policy decision.
const BLOCKED = new Set([-22, -27, -29, -30, -32, -33, -34, -35, -36, -138, -311, -312, -384, -385]);
const SAME = { '-137': '-105' };
const HTTP_DETAILS = new Map([
  ['HTTP 403', 'The site refused access to this page.'],
  ['HTTP 404', 'The site could not find this page. Check the address.'],
  ['HTTP 429', 'The site received too many requests. Wait a while before trying again.'],
  ['HTTP 500', 'The site had an internal error. Try again later.'],
  ['HTTP 503', 'The site is temporarily unavailable. Try again later.'],
]);
const httpDetail = code === 0 && HTTP_DETAILS.get(params.get('d'));
const known = httpDetail ? [generic[0], httpDetail] : MESSAGES[SAME[code] || String(code)] ||
  (code <= -200 && code > -220 ? certificate :
    BLOCKED.has(code) ? blocked : code === -7 ? timedOut : generic);
// The decoy browser looks like any browser: no name, in any language
const plain = params.has('plain'), en = String(root.lang).startsWith('en');
if (plain) root.dataset.plain = '';
const say = (s) => (plain && window.T ? T(s).replace(/^Sultan/, 'Browser').replace(/Sultan/g, en ? 'the browser' : 'Browser') : s);
const [title, detail] = known.map(say);
document.getElementById('title').textContent = title;
document.getElementById('detail').textContent = detail;
document.getElementById('url').textContent = target;
document.getElementById('code').textContent = params.get('d') || (Number.isInteger(code) && code < 0 ? String(code) : '');
document.title = title;

const retry = document.getElementById('retry');
if (!/^https?:\/\//i.test(target)) retry.hidden = true;
retry.addEventListener('click', () => { location.href = target; });
// A site without https: "Go back" first, "Continue to the insecure site" if you really want it
const ownCertificate = code <= -200 && code > -220 && !!(window.sultanPage && window.sultanPage.cert(target)); // a router or storage box at home
if (code === 3001 || ownCertificate) {
  retry.textContent = 'Continue to the insecure site';
  retry.classList.add('ghost');
  retry.hidden = !ownCertificate && !/^http:\/\//i.test(target);
  retry.replaceWith(retry.cloneNode(true));
  const go = document.getElementById('retry');
  go.addEventListener('click', () => {
    let ok = false;
    try { ok = window.sultanPage && (ownCertificate ? window.sultanPage.cert(target, true) : window.sultanPage.allowHttp(target)); } catch { ok = false; }
    if (ok) location.href = target;
  });
  const back = document.createElement('button');
  back.id = 'back';
  back.textContent = 'Go back';
  back.addEventListener('click', () => { if (history.length > 1) history.back(); else location.href = 'about:blank'; });
  go.before(back);
}
// A stopped page: "Go back" first, "Open anyway" if you really wanted it
if (code >= 2001 && code <= 2003) {
  retry.textContent = 'Open anyway';
  retry.classList.add('ghost');
  const back = document.createElement('button');
  back.id = 'back';
  back.textContent = 'Go back';
  back.addEventListener('click', () => { if (history.length > 1) history.back(); else location.href = 'about:blank'; });
  retry.before(back);
}

// An ordinary error has a way back too
if (!document.getElementById('back')) {
  const back = document.createElement('button');
  back.id = 'back';
  back.textContent = 'Go back';
  back.classList.add('ghost');
  back.addEventListener('click', () => { if (history.length > 1) history.back(); else location.href = 'about:blank'; });
  retry.after(back);
}
