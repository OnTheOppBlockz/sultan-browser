const tabsEl = document.getElementById('tabs');
const viewsEl = document.getElementById('views');
const urlEl = document.getElementById('url');
const shield = document.getElementById('btn-shield');
const toastEl = document.getElementById('toast');
const modalEl = document.getElementById('modal');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const coverImg = document.getElementById('cover-img');

const engine = () => SultanSearch.selected(settings);

let mode = 'real';
let settings = {};
let favorites = [];
let guestPartition = 'sultan-private';
let extensionsOn = false;
let duressSet = false;
let recoverySet = false;
let START_PAGE = '';

// New tabs and the Home button open Google by default; the local Sultan page is the alternative
// Like the accent, these display-only choices stay in the local shell.
const visualOptions = {
  clockLayout: [['classic', 'Normal'], ['inline', 'Roomy'], ['compact', 'Compact']],
  tileSize: [['auto', 'Default'], ['small', 'Compact'], ['medium', 'Normal'], ['large', 'Roomy']],
  shellScale: [100, 90, 110, 125, 150].map(n => [String(n), n + '%']),
  shellTheme: [['trace', 'Trace'], ['white', 'Trace \u00b7 Light'], ['dark', 'Dark'], ['light', 'Light'], ['auto', 'Same as Windows']],
  lightLevel: [['100', '100%'], ['75', '75%'], ['50', '50%'], ['25', '25%'], ['0', 'Off']],
  // fonts that come with Windows; a missing one falls back to Sultan's own
  shellFont: [['', 'Default'], ...['Segoe UI', 'Bahnschrift', 'Calibri', 'Cascadia Code', 'Comic Sans MS', 'Consolas', 'Georgia', 'Trebuchet MS', 'Verdana'].map(n => [n, n])],
};
const visual = {};
for (const [key, choices] of Object.entries(visualOptions)) {
  let saved;
  try { saved = localStorage.getItem('sultan-' + key); } catch { /* use default */ }
  visual[key] = (choices.find(([value]) => value === saved) || choices[0])[0];
}
// 'Same as Windows' is Light or Trace, whichever Windows uses for apps
const windowsLight = matchMedia('(prefers-color-scheme: light)');
// The white Trace is both: the shapes and the light of Trace, the dark-on-white rules of Light
const shellLook = () => ({ auto: windowsLight.matches ? 'light' : 'trace', white: 'trace light' })[visual.shellTheme] || visual.shellTheme;
function startAppearance() {
  const { clockLayout, tileSize } = visual;
  const a = SultanTheme.ACCENTS[accentIndex];
  return {
    clockLayout, tileSize, look: shellLook(),
    w: settings.wallpaper || 'grid', motion: settings.animations, corners: settings.cornerStyle, density: settings.uiDensity,
    a: [a.color, a.color2, a.on], c: !!settings.startClock,
  };
}

const localStartURL = new URL('start.html', location.href).href;
const dialLinks = () => favorites.filter(f => f.url).slice(0, 12).map(({ title, url }) => ({ title, url }));
const isLocalStart = view => mode === 'real' && safeUrl(view).split('#')[0] === localStartURL;

function computeStartPage() {
  if (settings.startPage === 'sultan') {
    if (mode === 'decoy') return new URL('start-decoy.html', location.href).href;
    // speed dials + theme colours travel in the address (a local page, nothing leaves your PC)
    let later = [];
    try { later = watchLater.slice(0, 5).map((w) => ({ title: w.title, url: w.url })); } catch { /* not loaded yet */ }
    const payload = { d: dialLinks(), l: later, provider: engine().name, ...startAppearance() };
    return localStartURL + '#' + encodeURIComponent(JSON.stringify(payload));
  }
  return engine().home;
}
// The error page follows your theme colour (plain blue in the decoy browser)
function errorTheme() {
  const a = mode === 'decoy' ? SultanTheme.PLAIN : SultanTheme.ACCENTS[accentIndex];
  return { a: a.color, o: a.on, look: mode === 'decoy' ? '' : shellLook(), ...(document.documentElement.dataset.motion === 'full' ? {} : { calm: 1 }), ...(mode === 'decoy' ? { plain: 1 } : {}) };
}
// call whenever favorites, theme or settings change, so new tabs show the current speed dial
let lastDialItems;
function refreshStartPage() {
  START_PAGE = computeStartPage();
  SultanBookmarks.updateBar();
  if (lastDialItems !== favorites) {
    lastDialItems = favorites;
    updateStartLists({ dials: dialLinks() });
  }
}

let tabs = [];
let activeId = null;
const current = () => tabs.find((t) => t.id === activeId);
const history = []; // { url, title, at }: kept in your encrypted vault with "Keep history" on, otherwise this session only
let historyTimer = null;
let historyDeletion = null;
function keepHistorySoon() {
  if (mode !== 'real') return;
  // A visit may arrive while the deletion is saving. Wait until we know
  // which visits survived before taking the next snapshot.
  if (historyDeletion) { historyDeletion.changed = true; return; }
  clearTimeout(historyTimer);
  historyTimer = setTimeout(() => { window.sultan.historyKeep(settings.keepHistory === false ? [] : history.slice(0, 2000)).catch(() => {}); }, 1500);
}
let nextId = 1;

let bossOn = false;
let focusLost = false;

/* ====================== toast ====================== */

let toastTimer, notice = null; // notice: { url, other }: Sultan stopped a page, and you may open it all the same
function toast(message) {
  if (notice) { notice.other.textContent = T(message); return; } // what you are about to click stays where it is
  toastEl.replaceChildren(document.createTextNode(T(message)));
  clearTimeout(toastTimer);
  toastEl.classList.remove('leaving');
  toastTimer = setTimeout(() => {
    toastEl.classList.add('leaving');
    toastTimer = setTimeout(() => { toastEl.replaceChildren(); toastEl.classList.remove('leaving'); }, 150);
  }, 2400);
}
function closeNotice() {
  if (!notice) return;
  const had = toastEl.contains(document.activeElement);
  clearTimeout(toastTimer);
  notice = null;
  delete toastEl.dataset.popupAction;
  toastEl.replaceChildren();
  if (had) document.getElementById('url').focus({ preventScroll: true });
}
// Ten seconds, and as long as you point at it or are in it with the keyboard
function keepNotice() {
  if (!notice) return;
  clearTimeout(toastTimer);
  if (!toastEl.matches(':hover') && !toastEl.contains(document.activeElement)) toastTimer = setTimeout(closeNotice, 10000);
}
for (const event of ['pointerenter', 'pointerleave', 'focusin']) toastEl.addEventListener(event, keepNotice);
toastEl.addEventListener('focusout', () => setTimeout(keepNotice, 0));
function stoppedNotice(url, host, words) {
  closeNotice();
  if (document.body.matches('.plain, .boss, .covered')) { toast(words + host + ' (Alt+O opens it)'); return; }
  clearTimeout(toastTimer);
  toastEl.classList.remove('leaving');
  const other = el('div'), button = (label, run) => { const b = el('button', { type: 'button', className: 'btn ghost', textContent: T(label) }); b.addEventListener('click', run); return b; };
  toastEl.dataset.popupAction = '';
  toastEl.replaceChildren(el('div', { className: 'popup-notice-text' }, T(words), el('bdi', { dir: 'ltr', translate: false, textContent: host }), T(' (Alt+O opens it)'), other),
    el('div', { className: 'popup-notice-actions' }, button('Open anyway', () => HOTKEYS['open-blocked']()), button('Close', closeNotice)));
  notice = { url, other };
  keepNotice();
}

/* ====================== audio (mute, boss, focus loss, volume cap) ====================== */

// Only you mute: with a tab's speaker, a site's menu or the boss key.
const shouldMute = () => bossOn;

// A site mute belongs to this window session, keyed by exact web hostname.
const mutedSites = new Set();
function audioHost(t) {
  try {
    const url = new URL(tabUrl(t));
    return /^https?:$/.test(url.protocol) ? url.hostname : '';
  } catch { return ''; }
}
function tabSilent(t) {
  return !!(shouldMute() || !t.seen || t.tabMuted || (mutedSites.size && mutedSites.has(audioHost(t))));
}
// A video in a tab opened behind waits until you first look at it, so a dozen new tabs don't all start talking
const HOLD = `(() => { for (const m of document.querySelectorAll('video, audio')) if (!m.paused) { m.pause(); m.__sh = 1; } })()`;
const RELEASE = `(() => { for (const m of document.querySelectorAll('video, audio')) if (m.__sh) { delete m.__sh; m.play().catch(() => {}); } })()`;
const inPlayers = (view, code) => Promise.resolve().then(() => window.sultan.videoAllFrames(view.getWebContentsId(), code)).catch(() => 0); // the players embedded in a page
function holdUnseen(t) {
  if (t.seen || (t.holds = (t.holds || 0) + 1) > 3) return; // a page that insists stays silent instead
  t.view.executeJavaScript(HOLD).catch(() => {});
  inPlayers(t.view, HOLD);
}
function markSeen() {
  for (const t of tabs) {
    if (t.seen || !(t.id === activeId || (splitPair && splitPair.includes(activeId) && splitPair.includes(t.id)))) continue;
    t.seen = true;
    if (t.holds && t.view) { t.view.executeJavaScript(RELEASE, true).catch(() => {}); inPlayers(t.view, RELEASE); }
  }
}
function applyAudio() {
  const mute = shouldMute();
  markSeen();
  if (!soundLevel()) SultanSounds.silence();
  for (const t of tabs) {
    if (!t.view) continue;
    const value = tabSilent(t);
    if (t.appliedMute === value) continue;
    try {
      t.view.setAudioMuted(value);
      t.appliedMute = value;
    } catch { /* retry when the guest is ready */ }
  }
  // sidebar sites (messengers) may make sound too, but follow the boss key like tabs
  try { for (const v of panelViews.values()) { try { v.setAudioMuted(mute); } catch { /* not ready yet */ } } } catch { /* not set up yet */ }
  for (const t of tabs) updateTabAudio(t);
}

/* ---------- headphones unplugged: pause and mute before the sound reaches the speakers ---------- */
// Works when Windows lists the headphones as their own audio device (Bluetooth, USB and most headsets).
let audioOutputs = null;
async function countAudioOutputs() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput').length; } catch { return null; }
}
// In the page and in the players embedded in it
const PLAYING = `[...document.querySelectorAll('video, audio')].filter((m) => !m.paused).length`;
const countPlaying = async (view) => (await Promise.all([
  view.executeJavaScript(PLAYING).catch(() => 0),
  inPlayers(view, PLAYING),
])).reduce((n, x) => n + (Number(x) || 0), 0);
const PAUSE = `(() => { let n = 0; document.querySelectorAll('video, audio').forEach((m) => { if (!m.paused) { m.pause(); n++; } }); return n; })()`;
// All pages at once, with the players embedded in them. Silence comes first: a busy page may take a while to pause.
async function pauseAllMedia() {
  const views = [...tabs.filter((t) => t.view && !t.sleeping).map((t) => t.view), ...panelViews.values()];
  const loud = views.filter((v) => { try { return v.isCurrentlyAudible(); } catch { return false; } });
  for (const v of loud) try { v.setAudioMuted(true); } catch { /* gone */ }
  const within = (work) => Promise.race([Promise.resolve().then(work).catch(() => 0), new Promise((r) => setTimeout(r, 1500, 0))]);
  const paused = await Promise.all(views.flatMap((v) => [within(() => v.executeJavaScript(PAUSE)), within(() => window.sultan.videoAllFrames(v.getWebContentsId(), PAUSE))]));
  for (const t of tabs) if (loud.includes(t.view)) t.appliedMute = undefined;
  applyAudio(); // the sound is back as it was; nothing plays any more
  return paused.reduce((n, x) => n + (Number(x) || 0), 0);
}
// Only from the first sound on: asking for the devices starts the engine's sound and camera processes
let outputsWatched = false;
async function watchAudioOutputs() {
  if (outputsWatched || settings.pauseOnUnplug === false || !navigator.mediaDevices) return;
  outputsWatched = true;
  navigator.mediaDevices.addEventListener('devicechange', async () => {
    const before = audioOutputs;
    const now = await countAudioOutputs();
    audioOutputs = now;
    if (settings.pauseOnUnplug === false || before == null || now == null || now >= before) return;
    const paused = await pauseAllMedia();
    if (!paused) return; // nothing was playing: stay quiet
    toast('Headphones disconnected: paused.');
  });
  audioOutputs = await countAudioOutputs();
}

// Keeps every video/audio element at or below the volume limit
const capScript = (percent) => `(() => {
  // kept under a symbol, not a named global, so pages listing window's properties don't see Sultan
  const K = Symbol.for('\u200b');
  const st = window[K] || (Object.defineProperty(window, K, { value: { cap: 1, on: false } }), window[K]);
  st.cap = ${percent / 100};
  const clamp = (m) => { if (m.volume > st.cap) m.volume = st.cap; };
  if (st.on) { document.querySelectorAll('video,audio').forEach(clamp); return; } // a lower limit counts at once
  st.on = true;
  const hook = (m) => {
    if (m.__sc) return; m.__sc = 1; clamp(m);
    m.addEventListener('volumechange', () => clamp(m));
    m.addEventListener('play', () => clamp(m));
  };
  const scan = () => document.querySelectorAll('video,audio').forEach(hook);
  scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
})()`;

function injectCap(view) {
  const code = capScript(settings.volumeCap || 60);
  try { view.executeJavaScript(code).catch(() => {}); } catch { /* not ready */ }
  inPlayers(view, code);
}
