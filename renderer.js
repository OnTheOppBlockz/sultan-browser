const tabsEl = document.getElementById('tabs');
const viewsEl = document.getElementById('views');
const urlEl = document.getElementById('url');
const muteBtn = document.getElementById('btn-mute');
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
let duressSet = false;
let recoverySet = false;
let START_PAGE = '';

// New tabs and the Home button open Google by default; the local Sultan page is the alternative
// Like the accent, these display-only choices stay in the local shell.
const visualOptions = {
  clockLayout: [['classic', 'Normal'], ['inline', 'Roomy'], ['compact', 'Compact']],
  tileSize: [['auto', 'Default'], ['small', 'Compact'], ['medium', 'Normal'], ['large', 'Roomy']],
  shellScale: [100, 90, 110, 125, 150].map(n => [String(n), n + '%']),
  shellTheme: [['dark', 'Dark'], ['light', 'Light']],
};
const visual = {};
for (const [key, choices] of Object.entries(visualOptions)) {
  let saved;
  try { saved = localStorage.getItem('sultan-' + key); } catch { /* use default */ }
  visual[key] = (choices.find(([value]) => value === saved) || choices[0])[0];
}
function startAppearance() {
  const { clockLayout, tileSize } = visual;
  const a = SultanTheme.ACCENTS[accentIndex];
  return {
    clockLayout, tileSize,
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
  return { a: a.color, o: a.on };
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

let muted = false;     // the speaker button
let bossOn = false;
let focusLost = false;

/* ====================== toast ====================== */

let toastTimer;
function toast(message) {
  toastEl.replaceChildren(document.createTextNode(T(message)));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.replaceChildren(); }, 2400);
}

/* ====================== audio (mute, boss, focus loss, volume cap) ====================== */

const shouldMute = () => muted || bossOn || (settings.blurOnFocusLoss && focusLost);

// A site mute belongs to this window session, keyed by exact web hostname.
const mutedSites = new Set();


/* ---------- headphones unplugged: pause and mute before the sound reaches the speakers ---------- */
// Works when Windows lists the headphones as their own audio device (Bluetooth, USB and most headsets).
let audioOutputs = null;


if (navigator.mediaDevices) {
  countAudioOutputs().then((n) => { audioOutputs = n; });
  navigator.mediaDevices.addEventListener('devicechange', async () => {
    const before = audioOutputs;
    const now = await countAudioOutputs();
    audioOutputs = now;
    if (settings.pauseOnUnplug === false || before == null || now == null || now >= before) return;
    const paused = await pauseAllMedia();
    if (!paused) return; // nothing was playing: stay quiet
    toast('Headphones disconnected: paused.');
  });
}

// Keeps every video/audio element at or below the volume limit
const capScript = (percent) => `(() => {
  // kept under a symbol, not a named global, so pages listing window's properties don't see Sultan
  const K = Symbol.for('\u200b');
  const st = window[K] || (Object.defineProperty(window, K, { value: { cap: 1, on: false } }), window[K]);
  st.cap = ${percent / 100};
  const clamp = (m) => { if (m.volume > st.cap) m.volume = st.cap; };
  // Reapplying a lower limit must clamp already-playing media immediately.
  // Keep the existing listeners and observer; do not raise quieter media.
  if (st.on) { document.querySelectorAll('video,audio').forEach(clamp); return; }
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


document.getElementById('btn-mute').addEventListener('click', toggleMute);


/* ---------- "sound is off" notice: a video plays in the tab you're watching while Sultan is muted ---------- */
// The mute button glows while that's the case, and a clickable notice appears under it the first few times.
const soundHint = document.getElementById('soundhint');
let soundHintShown = 0;
let soundHintTimer = null;


soundHint.addEventListener('click', () => { soundHint.hidden = true; if (muted) toggleMute(); });

/* ====================== tabs ====================== */


// marks tabs as "narrow" when the strip gets crowded, so they can drop their titles
const tabObserver = new ResizeObserver((entries) => {
  requestAnimationFrame(() => { for (const en of entries) en.target.classList.toggle('narrow', en.borderBoxSize[0].inlineSize < 144); });
});

// Include the button's own width in the available space so it disappears
// at the same threshold in both directions. Keep a single update per frame.
const overflowBtn = document.getElementById('btn-overflow');
let stripFrame = 0;

new ResizeObserver(updateStrip).observe(tabsEl);

// With lots of tabs the strip scrolls: mouse wheel moves it sideways
tabsEl.addEventListener('wheel', (e) => {
  if (tabsEl.scrollWidth <= tabsEl.clientWidth) return;
  tabsEl.scrollLeft += e.deltaY || e.deltaX;
  e.preventDefault();
}, { passive: false });

/* ---------- pinned tabs: icon only, always on the left, reopened at every unlock ---------- */


/* ---------- search in tabs (Ctrl+Space, as in Opera GX) ---------- */
const tabSearch = document.getElementById('tabsearch');
const tabSearchInput = document.getElementById('tabsearch-input');
const tabSearchList = document.getElementById('tabsearch-list');
let tabSearchSel = 0;
let tabSearchOpener = null;
let stripSearch = false;
// Keyboard and pointer selection must refer to the same visible results.
let tabSearchItems = [];


// Preserve identity rather than row number when a neighbouring tab closes.
// Defer one redraw until a batch and any replacement tab have settled.
let tabSearchRefresh = false;


overflowBtn.addEventListener('click', () => {
  if (tabSearch.hidden || !stripSearch) openTabSearch(true); else closeTabSearch();
});
document.getElementById('btn-tabsearch').addEventListener('click', () => {
  if (tabSearch.hidden || stripSearch) openTabSearch(); else closeTabSearch();
});
tabSearchInput.addEventListener('input', () => { tabSearchSel = 0; drawTabSearch(); });
tabSearchInput.addEventListener('keydown', (e) => {
  if (e.isComposing) { e.stopPropagation(); return; }
  const jump = !tabSearchInput.value && (e.key === 'Home' || e.key === 'End');
  const page = (e.key === 'PageDown' || e.key === 'PageUp') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
  if (jump || page || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!tabSearchItems.length) return;
    const previous = document.getElementById('ts-option-' + tabSearchSel);
    const step = page ? Math.max(1, Math.floor(tabSearchList.clientHeight / Math.max(1, previous.offsetHeight))) : 1;
    const delta = e.key === 'ArrowDown' || e.key === 'PageDown' ? step : -step;
    const last = tabSearchItems.length - 1;
    const next = jump ? (e.key === 'Home' ? 0 : last) : Math.max(0, Math.min(last, tabSearchSel + delta));
    if (next === tabSearchSel && !page && !jump) return;
    const row = document.getElementById('ts-option-' + next);
    previous.classList.remove('sel');
    previous.setAttribute('aria-selected', 'false');
    tabSearchSel = next;
    row.classList.add('sel');
    row.setAttribute('aria-selected', 'true');
    tabSearchInput.setAttribute('aria-activedescendant', row.id);
    row.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (tabSearchItems.length) pickTabSearch(tabSearchItems[tabSearchSel]);
  } else if (e.key === 'Escape') { e.preventDefault(); closeTabSearch(); }
});
tabSearchInput.addEventListener('blur', () => setTimeout(() => { if (!tabSearch.contains(document.activeElement)) closeTabSearch(); }, 120));

/* ---------- tab previews: hover a tab to see its page (like Opera GX) ---------- */
const tabPreview = document.getElementById('tabpreview');
const previewSleep = tabPreview.querySelector('.tp-sleep');
const previewMemory = tabPreview.querySelector('.tp-memory');
let previewTimer, previewWatch, previewExit;
let previewFor = null;
let previewRevision = 0;


tabPreview.addEventListener('mouseenter', () => { clearTimeout(previewExit); previewExit = null; });
tabPreview.addEventListener('mouseleave', leavePreview);
tabPreview.addEventListener('focusout', leavePreview);
window.addEventListener('blur', hidePreview);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !previewFor) return;
  e.preventDefault();
  const back = tabPreview.contains(document.activeElement);
  const tab = previewFor.tab;
  hidePreview();
  if (back) tab.querySelector('.tab-select').focus();
});

previewSleep.onclick = () => {
  const t = previewFor;
  if (!previewAllowed(t) || !canSleepFromCard(t)) return;
  if (sleepTab(t)) {
    hidePreview();
    t.tab.querySelector('.tab-select').focus({ preventScroll: true });
  }
};

// Background tabs aren't drawn, so the picture of the tab in front is kept (in memory only) for later:
// when the mouse heads for the tab strip, every few seconds while you watch, and just before you switch.
let snapBusy = false;

setInterval(snapActive, 8000);


const SLEEP_PAGE = new URL('sleep.html', location.href).href;


// A close may select a survivor or open a replacement. Report the initiating
// action once, after synchronous tab changes, without exposing page titles.
const tabStatus = document.getElementById('tab-status');
let pendingTabAction = '';


/* ---------- tab islands (like Opera GX): a page and the tabs opened from its links share a coloured line ---------- */
const collapsedIslands = new Set(); // ids of island roots folded into one tab


new MutationObserver(() => refreshIslands()).observe(tabsEl, { childList: true });
tabsEl.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.isl-count'); if (!b) return; const t = tabs.find((x) => x.tab.contains(b)); if (t) { collapsedIslands.delete(t.id); refreshIslands(); } });

/* ---------- workspaces (like Opera GX's): separate sets of tabs, switched from the top of the sidebar ---------- */
var workspaces = [];   // [{ id, name }]; workspace 0 is the main one and always there ("var": used before this line runs)
var currentWs = 0;


// keep the counts on the workspace buttons current
new MutationObserver(() => { if (workspaces.length) drawWorkspaces(); }).observe(document.getElementById('tabs'), { childList: true });

/* ---------- split screen: two tabs side by side (like Opera's split screen) ---------- */
var splitPair = null; // [left tab id, right tab id] (var: read by functions that can run before this line)


// the divider between the two pages can be dragged (a see-through cover takes the mouse while dragging)
(() => {
  const views = document.getElementById('views');
  const bar = document.createElement('div');
  bar.className = 'split-bar';
  bar.title = 'Drag to resize · double-click to exit split screen';
  bar.tabIndex = 0;
  bar.setAttribute('role', 'separator');
  bar.setAttribute('aria-label', T('Drag to resize · double-click to exit split screen'));
  bar.setAttribute('aria-orientation', 'vertical');
  bar.setAttribute('aria-valuemin', '20');
  bar.setAttribute('aria-valuemax', '80');
  bar.setAttribute('aria-valuenow', '50');
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); endSplit(); current()?.tab.querySelector('.tab-select').focus(); return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setSplitWidth(Number(bar.getAttribute('aria-valuenow')) + (e.key === 'ArrowLeft' ? -5 : 5));
  });
  views.append(bar);
  bar.addEventListener('dblclick', endSplit);
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = views.getBoundingClientRect();
    const cover = document.createElement('div');
    cover.className = 'drag-cover';
    document.body.append(cover);
    cover.addEventListener('pointermove', (ev) => { setSplitWidth((ev.clientX - r.left) / r.width * 100); });
    const up = () => cover.remove();
    cover.addEventListener('pointerup', up); cover.addEventListener('pointerleave', up);
  });
})();


const closedTabs = []; // in memory only; gone when you lock
const reopenGroupLabel = entry => T('Reopen group') + ' (' + entry.members.length + ')';


/* ---------- zoom ---------- */
const ZOOM_STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
// A preference read can finish after a click or a navigation. Never apply
// an old scale over a newer user choice on this guest.
const zoomChanges = new WeakMap();


/* ---------- favorites shortcut (Ctrl+D) ---------- */


const current = () => tabs.find((t) => t.id === activeId);

/* ====================== address bar + navigation ====================== */


// Like other browsers: clicking the address bar selects it all, so typing replaces the address
let selectOnMouseUp = false;
urlEl.addEventListener('input', () => { urlEl.dataset.edited = '1'; urlEl.dataset.fresh = '0'; });
urlEl.addEventListener('mousedown', () => { urlEl.dataset.fresh = '0'; });
urlEl.addEventListener('blur', () => { urlEl.dataset.edited = '0'; });
urlEl.addEventListener('mousedown', () => { selectOnMouseUp = document.activeElement !== urlEl; });
urlEl.addEventListener('focus', () => urlEl.select());
urlEl.addEventListener('mouseup', (e) => { if (selectOnMouseUp) { e.preventDefault(); selectOnMouseUp = false; } });

document.getElementById('url-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const pick = suggestions[suggestSel] || calculationRow(urlEl.value);
  hideSuggest();
  urlEl.dataset.edited = '0';
  if (pick) { openSuggestion(pick); return; }
  const t = current();
  const target = toUrl(urlEl.value);
  if (!target) { toast('Not available.'); return; }
  if (t) { go(t.view, target); t.view.focus(); }
});

/* ---------- address suggestions: open tabs, favorites, this session's history, Google search ---------- */
const urlWrap = document.getElementById('url-wrap');
const suggestEl = document.getElementById('suggest');
let suggestions = [];
let suggestSel = -1;


const ICONS = {
  math: '<svg viewBox="0 0 24 24"><path d="M5 9h14M5 15h14"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>',
  go: '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
  tab: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 9h18"/></svg>',
  fav: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  hist: '<svg viewBox="0 0 24 24"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 8v4.5l3 2"/></svg>',
  later: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M10 8.5v7l5.5-3.5z"/></svg>',
};

const dismissedSuggestions = new Set();


const KIND_LABEL = { math: '', search: '', go: '', tab: 'Switch to tab', fav: 'Favorite', later: 'Watch later', hist: 'Visited' };


urlEl.addEventListener('input', () => { suggestions = buildSuggestions(urlEl.value); suggestSel = suggestions.length ? 0 : -1; drawSuggest(); });
urlEl.addEventListener('keydown', (e) => {
  if (suggestEl.hidden) return;
  if (e.isComposing) return;
  if (e.key === 'Delete' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && suggestSel > 0) {
    e.preventDefault();
    if (e.repeat) return;
    dismissedSuggestions.add(suggestions[suggestSel].url);
    if (dismissedSuggestions.size > 256) dismissedSuggestions.delete(dismissedSuggestions.values().next().value);
    suggestions = buildSuggestions(urlEl.value);
    suggestSel = Math.min(suggestSel, suggestions.length - 1);
    drawSuggest();
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = suggestions.length;
    suggestSel = (suggestSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    drawSuggest();
  } else if (e.key === 'Escape') { e.preventDefault(); hideSuggest(); }
});
urlEl.addEventListener('focus', () => urlWrap.classList.add('focus'));
urlEl.addEventListener('blur', () => { urlWrap.classList.remove('focus'); setTimeout(hideSuggest, 120); });

document.getElementById('btn-back').addEventListener('click', () => { const t = current(); if (t && t.view.canGoBack()) t.view.goBack(); });
document.getElementById('btn-forward').addEventListener('click', () => { const t = current(); if (t && t.view.canGoForward()) t.view.goForward(); });
document.getElementById('btn-reload').addEventListener('click', () => { const t = current(); if (t) t.view.reload(); });
document.getElementById('btn-newtab').addEventListener('click', () => newTab());
document.getElementById('btn-home').addEventListener('click', () => { const t = current(); if (t) go(t.view, START_PAGE); });
document.getElementById('btn-lock').addEventListener('click', manualLock);

/* ====================== video tools ====================== */

// Picks the playing video, or the biggest one on the page
// The video on the page: the one playing, else the biggest. Also finds videos inside players built as
// web components (shadow roots), which plain page searches miss.
const FIND_VIDEO = `(() => {
  let vs = [...document.querySelectorAll('video')];
  if (!vs.length) {
    const walk = (root, depth) => {
      for (const e of root.querySelectorAll('*')) {
        if (!e.shadowRoot) continue;
        vs.push(...e.shadowRoot.querySelectorAll('video'));
        if (depth < 4) walk(e.shadowRoot, depth + 1);
      }
    };
    try { walk(document, 0); } catch { /* closed roots stay closed */ }
  }
  if (!vs.length) return null;
  const score = (v) => (v.paused ? 0 : 1e9) + v.clientWidth * v.clientHeight;
  return vs.sort((a, b) => score(b) - score(a))[0];
})()`;
// How good a candidate this frame's video is (so Sultan can pick the right frame on pages with embedded players)
const VIDEO_SCORE = `(() => { const v = ${'${FIND_VIDEO}'}; if (!v) return -1; return (v.paused ? 0 : 1e9) + (v.readyState > 0 ? 1e6 : 0) + v.clientWidth * v.clientHeight; })()`;


let speedRequest = 0;


const pendingPip = new WeakSet();
async function togglePip() {
  const tab = current(), view = tab?.view;
  if (!view || tab.sleeping || bossOn || pendingPip.has(view)) return;
  pendingPip.add(view);
  try {
    const response = await runInVideoFrame(`(async () => {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
          return document.pictureInPictureElement ? 'failed' : 'off';
        }
        const v = ${FIND_VIDEO};
        if (!v) return 'missing';
        await v.requestPictureInPicture();
        return document.pictureInPictureElement ? 'on' : 'failed';
      } catch { return 'failed'; }
    })()`, { pip:true });
    if (bossOn || current() !== tab || tab.view !== view || tab.sleeping) return;
    if (response?.found === false || response?.result === 'missing') toast('No video found');
    else if (response?.result === 'on') toast('Picture-in-picture on');
    else if (response?.result === 'off') toast('Picture-in-picture off');
    else toast('Not available.');
  } finally { pendingPip.delete(view); }
}

// Theater mode: the site's whole player (with its own buttons) fills the window. Works for a plain
// <video>, for custom players built around one, and for players embedded from another site in a frame.
const THEATER_JS = () => `(() => {
  const off = () => {
    document.getElementById('__sultan_theater')?.remove();
    document.querySelectorAll('.__sultan_t, .__sultan_ta').forEach((e) => e.classList.remove('__sultan_t', '__sultan_ta'));
    document.querySelectorAll('video.__sultan_tv').forEach((v) => { v.classList.remove('__sultan_tv'); if ('__sc0' in v) v.controls = v.__sc0; });
    (window.__sultanTS || []).forEach((n) => { n.classList.remove('__sultan_ts'); if (n.__sultanOldStyle == null) n.removeAttribute('style'); else n.setAttribute('style', n.__sultanOldStyle); });
    window.__sultanTS = [];
    if (window.__sultanTheaterEsc) { removeEventListener('keydown', window.__sultanTheaterEsc, true); window.__sultanTheaterEsc = null; }
    return 'Theater mode off';
  };
  if (document.getElementById('__sultan_theater')) return off();

  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 40 && getComputedStyle(e).visibility !== 'hidden'; };
  const area = (e) => { const r = e.getBoundingClientRect(); return r.width * r.height; };
  const v = ${FIND_VIDEO};
  let box = null;
  if (v && shown(v)) {
    // Climb to the player around the video: same width, at most a control bar taller, no article text
    const vr = v.getBoundingClientRect();
    box = v;
    for (let up = v.parentElement, i = 0; up && i < 8 && up !== document.body && up !== document.documentElement; up = up.parentElement, i++) {
      const r = up.getBoundingClientRect();
      if (r.width > vr.width * 1.15 + 24 || r.height > vr.height * 1.35 + 90) break;
      if (r.width < vr.width * 0.9 || r.height < vr.height * 0.9) break;
      box = up;
    }
  } else {
    // The video is inside a frame from another site: use the biggest player-shaped frame on the page
    const frames = [...document.querySelectorAll('iframe')].filter((f) => {
      if (!shown(f)) return false;
      const r = f.getBoundingClientRect();
      const ratio = r.width / r.height;
      return r.width >= 320 && ratio > 1.1 && ratio < 2.6;
    }).sort((a, b) => area(b) - area(a));
    box = frames[0] || (v || null);
  }
  if (!box) return 'No video found';
  // A player built as a web component: the outermost component fills the window, and the boxes inside it
  // (which page styles can't reach) are stretched directly
  if (v && v.getRootNode() !== document) {
    let host = v;
    while (host.getRootNode() !== document && host.getRootNode().host) host = host.getRootNode().host;
    box = host;
    for (let n = v; n && n !== host; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) {
      if (n.nodeType !== 1) continue;
      n.__sultanOldStyle = n.getAttribute('style');
      n.classList.add('__sultan_ts');
      (window.__sultanTS = window.__sultanTS || []).push(n);
      for (const [k, val] of [['width', '100%'], ['height', '100%'], ['max-width', 'none'], ['max-height', 'none']]) n.style.setProperty(k, val, 'important');
      if (n === v) n.style.setProperty('object-fit', 'contain', 'important');
    }
  }

  const st = document.createElement('style');
  st.id = '__sultan_theater';
  st.textContent =
    '.__sultan_t{position:fixed!important;inset:0!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;transform:none!important;border:0!important;border-radius:0!important;z-index:2147483646!important;background:#000!important}' +
    '.__sultan_t video,.__sultan_tv{width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:contain!important;background:#000!important}' +
    // Ancestors that would trap or hide a full-window element (transforms, filters, stacking) are neutralised
    '.__sultan_ta{transform:none!important;filter:none!important;contain:none!important;perspective:none!important;will-change:auto!important;backdrop-filter:none!important;z-index:2147483646!important;clip-path:none!important;mask:none!important}' +
    'html,body{overflow:hidden!important}';
  document.documentElement.appendChild(st);
  box.classList.add('__sultan_t');
  for (let up = box.parentElement; up && up !== document.documentElement; up = up.parentElement) up.classList.add('__sultan_ta');
  if (v && box === v) { v.__sc0 = v.controls; v.controls = true; v.classList.add('__sultan_tv'); }
  else if (v && box.contains(v)) v.classList.add('__sultan_tv');
  window.__sultanTheaterEsc = (e) => { if (e.key === 'Escape' && document.getElementById('__sultan_theater') && !document.fullscreenElement) { e.stopPropagation(); off(); } };
  addEventListener('keydown', window.__sultanTheaterEsc, true);
  return 'Theater mode on (Esc or Alt+T to leave)';
})()`;


const fmtTime = `const fmt = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s; };`;

const skip = (seconds) => runInPage(`(() => {
  const v = ${FIND_VIDEO};
  if (!v) return 'No video found';
  ${fmtTime}
  const end = Number.isFinite(v.duration) ? v.duration - 0.25 : v.currentTime + ${Math.abs(seconds)};
  v.currentTime = Math.min(end, Math.max(0, v.currentTime + (${seconds})));
  return '${seconds > 0 ? 'Forward' : 'Back'} ${Math.abs(seconds)} s  \u00b7  ' + fmt(v.currentTime);
})()`);

const playPause = () => runInPage(`(() => {
  const v = ${FIND_VIDEO};
  if (!v) return 'No video found';
  if (v.paused) { v.play().catch(() => {}); return 'Playing'; }
  v.pause();
  return 'Paused';
})()`);

// A-B loop: first press marks the start, second marks the end and loops, third stops
const abLoop = () => runInPage(`(() => {
  const v = ${FIND_VIDEO};
  if (!v) return 'No video found';
  ${fmtTime}
  const s = window.__sultanAB;
  if (s && s.h) { s.v.removeEventListener('timeupdate', s.h); window.__sultanAB = null; return 'Loop off'; }
  if (!s || s.v !== v) { window.__sultanAB = { v, a: v.currentTime }; return 'Loop start ' + fmt(v.currentTime) + ': press Alt+R again at the end'; }
  const b = v.currentTime;
  if (b - s.a < 1) { window.__sultanAB = null; return 'Loop cancelled: the end must come after the start'; }
  s.b = b;
  s.h = () => { if (v.currentTime >= s.b) v.currentTime = s.a; };
  v.addEventListener('timeupdate', s.h);
  v.currentTime = s.a;
  if (v.paused) v.play().catch(() => {});
  return 'Looping ' + fmt(s.a) + ' \u2013 ' + fmt(b) + ' (Alt+R stops)';
})()`);


document.getElementById('btn-loop').addEventListener('click', abLoop);
document.getElementById('btn-slower').addEventListener('click', () => changeSpeed(-0.25));
document.getElementById('btn-faster').addEventListener('click', () => changeSpeed(0.25));
document.getElementById('btn-pip').addEventListener('click', togglePip);
document.getElementById('btn-theater').addEventListener('click', toggleTheater);


/* ====================== saved logins ====================== */

const savebar = document.getElementById('savebar');
const savebarText = document.getElementById('savebar-text');
const savebarSave = document.getElementById('savebar-save');
let pendingLogin = null;
let savebarTimer;

const hostOf = (origin) => { try { return new URL(origin).hostname; } catch { return origin; } };


let pendingAutofill = null;


savebarSave.addEventListener('click', async () => {
  if (pendingLogin) { await window.sultan.loginsSave(pendingLogin); toast('Login saved'); }
  else if (pendingAutofill) { const r = await window.sultan.autofillSave(pendingAutofill.kind, pendingAutofill.rec); toast(r && r.ok ? (pendingAutofill.kind === 'card' ? 'Card saved' : 'Address saved') : ((r && r.error) || 'Could not save')); }
  hideSavebar();
});
document.getElementById('savebar-no').addEventListener('click', hideSavebar);

// Two-step sign-ins: remember the email/username typed on step one (memory only, 5 minutes)
const usernameHints = new Map();
// A captured sign-in waits here until the page confirms it worked (no password box any more)
let pendingCapture = null;


document.getElementById('btn-logins').addEventListener('click', () => togglePanel('logins', 'Saved logins', renderLogins));

/* ====================== save video ====================== */


document.getElementById('btn-savevideo').addEventListener('click', saveVideo);

/* ====================== dialogs ====================== */

let modalCleanup = null;
let modalOpener;
const interactive = 'button:enabled, input:enabled, select:enabled, a[href], [tabindex="0"]';

modalEl.addEventListener('keydown', e => { if (e.key === 'Tab') cycleFocus(e, modalEl); });


document.getElementById('modal-close').addEventListener('click', closeModal);
modalEl.addEventListener('mousedown', (e) => { if (e.target === modalEl) closeModal(); });

/* ---------- slide-out panel next to the sidebar (one at a time, like a gaming browser's sidebar panels) ---------- */
const drawer = document.getElementById('drawer');
const drawerTitle = document.getElementById('drawer-title');
let drawerBody = document.getElementById('drawer-body');


const pageFind = lazyPanel('find-ui.js', () => pageFindImpl);
const commandPalette = lazyPanel('palette.js', () => commandPaletteImpl, { toggle: true });
const pageSnapshot = lazyPanel('snapshot-ui.js', () => ({ open: pageSnapshotImpl.open, close: pageSnapshotImpl.cancel }));

window.addEventListener('pointerdown', discardPendingTools, true);
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') discardPendingTools();
}, true);
document.getElementById('btn-snapshot').addEventListener('click', () => pageSnapshot.open());


const renderHistory = lazyDrawer('history-ui.js', body => drawHistory(body));
const renderDownloads = lazyDrawer('downloads-ui.js', body => drawDownloads(body));

const downloadsList = new Map(); // id -> latest state (memory only)
const dlBadge = document.getElementById('dl-badge');


window.sultan.onDownload((d) => {
  if (d.state === 'completed' && downloadsList.get(d.id)?.state !== 'completed') sound('done');
  const previous = downloadsList.get(d.id);
  const now = Date.now();
  const elapsed = now - previous?.sampleTime;
  const reset = !previous || !!previous.paused !== !!d.paused || d.received < previous.sampleBytes;
  const sample = reset || elapsed >= 500;
  const measured = reset ? 0 : sample ? (d.received - previous.sampleBytes) * 1000 / elapsed : previous.speed;
  const rate = d.speed ?? measured;
  const speed = !d.paused && d.state === 'progressing' && Number.isFinite(rate) ? Math.max(0, rate) : 0;
  downloadsList.set(d.id, { ...d, name: d.path && !d.private ? d.path : d.name,
    filename: d.name || previous?.filename, pageTitle: d.pageTitle ?? d.title ?? previous?.pageTitle,
    started: d.started ?? previous?.started ?? now, speed,
    sampleTime: sample ? now : previous.sampleTime, sampleBytes: sample ? d.received : previous.sampleBytes });
  refreshBadge();
  if (panelName === 'downloads' && panelRedraw && !dlRedrawQueued) {
    dlRedrawQueued = true;
    requestAnimationFrame(() => { dlRedrawQueued = false; if (panelName === 'downloads' && panelRedraw) panelRedraw(); });
  }
});
let dlRedrawQueued = false;

document.getElementById('btn-downloads').addEventListener('click', () => togglePanel('downloads', T('Downloads'), renderDownloads));


document.getElementById('btn-history').addEventListener('click', () => togglePanel('history', T('History'), renderHistory));

let panelName = '';
let panelRedraw = null;   // re-renders the open panel (used by downloads)
let panelCleanup = null;


document.getElementById('drawer-close').addEventListener('click', closePanel);

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
  if (!modalEl.hidden) closeModal();
  else if (!sideSetup.hidden) { sideSetupBtn.click(); sideSetupBtn.focus(); }
  else if (!quickEl.hidden) closeQuick();
  else if (!drawer.hidden) closePanel();
  else if (!document.getElementById('webpanel').hidden) closeWebPanel();
});

const hueOf = (text) => { let h = 0; for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };


/* ---------- drag rows of a panel list into a new order ---------- */


/* ---------- search box for longer lists (keeps what you typed while the panel is redrawn) ---------- */
const listQuery = {};

const listMatch = (name, item) => {
  const q = (listQuery[name] || '').trim().toLowerCase();
  return !q || (item.title + ' ' + item.url).toLowerCase().includes(q);
};

/* ====================== favorites (encrypted vault) ====================== */


document.getElementById('btn-favs').addEventListener('click', () => togglePanel('favs', 'Favorites', renderFavorites));

/* ====================== private videos (encrypted, play only in Sultan) ====================== */

let privateVideos = [];
const clock = (t) => { t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s; };
const videoUrl = (v) => 'sultan-video://v/' + v.id + '/play';

document.getElementById('btn-videos').addEventListener('click', () => togglePanel('videos', 'Private videos', renderVideos));
window.sultan.onVideosChanged((list) => { privateVideos = list; if (panelName === 'videos' && panelRedraw) panelRedraw(); });

/* ====================== watch later (encrypted vault) ====================== */

let watchLater = [];


document.getElementById('btn-later').addEventListener('click', () => togglePanel('later', 'Watch later', renderLater));
window.sultan.onLaterChanged((list) => { watchLater = list; refreshStartPage(); if (panelName === 'later' && panelRedraw) panelRedraw(); });


/* ====================== Sultan Control ====================== */


// A limiter card like GX Control's: name, an on/off switch, a level, and what it does
const limiterLast = {};


const fmtMB = (mb) => (mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : mb > 0 && mb < 1 ? (mb * 1024 < 1 ? '1 KB' : Math.round(mb * 1024) + ' KB') : Math.round(mb) + ' MB');


document.getElementById('btn-control').addEventListener('click', () => togglePanel('control', 'Sultan Control', renderControl));


// Auto-sleep: unload tabs that have been idle for the chosen time
setInterval(() => {
  const minutes = settings.autoSleepMinutes;
  if (!minutes) return;
  for (const t of tabs) {
    if (t.sleeping || t.id === activeId || Date.now() - t.lastActive < minutes * 60000) continue;
    let audible = false;
    try { audible = t.view.isCurrentlyAudible(); } catch { /* ignore */ }
    if (!audible) sleepTab(t);
  }
}, 30000);


setInterval(() => { ramCheck().catch(() => {}); }, 15000);

// CPU limiter (like GX's): while Sultan keeps using more of the processor than you allow, the busiest
// background tab goes to sleep (never the one you're watching or one playing sound)
let cpuOver = 0;

setInterval(() => { cpuCheck().catch(() => {}); }, 10000);

/* ====================== settings ====================== */

const TOGGLES = [
  'look',
  ['bookmarksBar', T('Bookmarks bar'), T('Encrypted with your password. Your first 12 also appear as speed dials on the Sultan start page.')],
  ['uiSounds', 'Interface sounds', 'Soft clicks and blips when you use Sultan\u2019s buttons, panels and tabs.'],
  'lock',
  ['wipeOnFailures', 'Erase everything after 5 wrong passwords', 'Wrong recovery keys count too. The lock screen warns you from the third wrong attempt. Your decoy password never counts as wrong.'],
  ['lockOnSleep', 'Lock when the PC sleeps or Windows locks', 'Closing the lid, sleep, or Win+L locks Sultan straight away.'],
  ['lockOnMinimize', 'Lock when minimised', 'Minimising the window locks Sultan.'],
  ['clearClipboard', 'Clear the clipboard when locking', 'Removes a copied link or text so it can\u2019t be pasted somewhere else later.'],
  'hiding',
  ['blurOnFocusLoss', 'Blur and mute when Sultan loses focus', 'Hides the page behind a blurred cover as soon as you switch away.'],
  ['captureProtection', 'Block screenshots and screen sharing', 'Sultan shows up black in screen captures and recordings.'],
  ['disguise', 'Show as \u201cDocuments\u201d in the taskbar', 'Changes the window title and icon.'],
  'privacy',
  ['httpsOnly', 'Always use secure connections', 'Opens every site over https. If a site has no secure version, Sultan asks before opening it unprotected. Your router and other devices at home are left as they are.'],
  ['fingerprintGuard', 'Block fingerprinting', 'Sites can recognise a PC without cookies by reading how it draws pictures and plays sound. Sultan changes these readouts slightly for every site, as Brave does.'],
  ['adblock', 'Block ads and trackers', 'Uses EasyList, EasyPrivacy and uBlock lists, refreshed weekly.'],
  ['cnameUncloak', 'Unmask disguised trackers', 'Some sites hide a tracker behind an address of their own. Sultan looks up where it really goes (over encrypted DNS) and blocks it, like Brave.'],
  ['widevine', 'Netflix, Disney+ and other protected streaming', 'Uses Google\u2019s Widevine module, which Sultan fetches once and keeps up to date. Takes effect after a restart.'],
  ['redirectGuard', 'Stop redirects to other sites', 'Pages can only send you to another site when you clicked a link there. Stops ads hijacking the tab. Alt+O opens a stopped address.'],
  ['downloadGuard', 'Block risky downloads', 'Stops .exe, .msi, .bat, .scr and other program files.'],
  ['blockThirdPartyCookies', 'Block third-party cookies', 'Some players need these; turn off if a video won\u2019t load.'],
  'language',
  ['spellcheck', 'Check spelling while I type', 'Red underlines and suggestions (right-click the word) in your language and English. The dictionaries are downloaded once from Google; what you type never leaves your PC.'],
  ['translateOffer', 'Offer to translate pages', 'A translate button appears in the address bar on pages in another language. Only when you click it, the page\u2019s text is sent to Google Translate.'],
  ['autofill', 'Fill in addresses and cards', 'Offers your saved addresses and cards on order forms. They are encrypted with your password; card security codes are never saved.'],
  'tabs',
  ['compactTabs', T('Compact tabs'), ''],
  ['restoreTabs', 'Reopen my tabs after unlocking', 'Remembers your open tabs, encrypted with your password, and reopens them next time. The panic key never saves them.'],
  ['keepSignedIn', 'Stay signed in to sites', 'Your sites\u2019 sign-ins are kept encrypted with your password, so you don\u2019t have to sign in again after locking. Off: every lock signs you out everywhere.'],
  ['keepHistory', 'Keep history', 'History is kept encrypted with your password. Off: it\u2019s forgotten every time you lock.'],
  ['saveLogins', 'Offer to save and fill logins', 'Saved logins are encrypted with your password and wiped from memory when you lock.'],
  ['autoUpdate', 'Update Sultan automatically', 'The installed Sultan checks GitHub for new versions every few hours, downloads them quietly and installs them when you restart. Your password, favorites and logins are kept.'],
  'video',
  ['pauseOnUnplug', 'Pause when headphones disconnect', 'Pauses videos when your headphones are unplugged or Bluetooth headphones disconnect, so nothing plays through the speakers. Works when Windows lists the headphones as their own device.'],
  ['rememberVideo', 'Remember video, zoom and reader settings per site', 'Each site opens at the zoom, and its videos at the speed and volume, you last used there. Stored encrypted.'],
];


document.getElementById('btn-settings').addEventListener('click', () => { closePanel(); closeQuick(); openModal('Settings', renderSettings); });

// "CommandOrControl+Shift+X" -> "Ctrl+Shift+X"
/* ====================== welcome guide ====================== */
// Shown once after the first unlock, and again from Settings > Help. The essentials, nothing else.
const WHATS_NEW = {
  2: [
    ['Workspaces', 'Separate sets of tabs, switched at the top of the sidebar. Add one in the sidebar\u2019s \u2026 menu.'],
    ['Sultan menu', 'Click the sidebar logo to see everything in one place.'],
    ['Sultan Control', 'Live graphs, and a switch on every limiter.'],
    ['Mini player', 'Music from a sidebar site gets play/pause in the toolbar.'],
    ['Your own wallpaper', 'Quick setup > Your picture\u2026 (kept encrypted).'],
    ['Page shaders', 'Quick setup > Page shader: Night, Mono, Vivid or Retro over web pages.'],
    ['New look', 'Sharper edges on panels, menus and cards.'],
  ],
};


let lastLook = '';


/* ---------- sidebar setup (Opera GX's "…" at the bottom of the sidebar) ---------- */
const SIDEBAR_ITEMS = [['control', 'btn-control', 'Sultan Control'], ['favs', 'btn-favs', 'Favorites'], ['later', 'btn-later', 'Watch later'],
  ['videos', 'btn-videos', 'Private videos'], ['logins', 'btn-logins', 'Saved logins'], ['downloads', 'btn-downloads', 'Downloads'], ['history', 'btn-history', 'History']];

const sideSetup = document.getElementById('sidesetup');
const sideSetupBtn = document.getElementById('btn-sidesetup');

new MutationObserver(() => sideSetupBtn.setAttribute('aria-expanded', String(!sideSetup.hidden)))
  .observe(sideSetup, { attributes: true, attributeFilter: ['hidden'] });
sideSetupBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!sideSetup.hidden) { sideSetup.hidden = true; sideSetupBtn.classList.remove('active'); return; }
  drawSideSetup();
  sideSetup.style.top = '50px';
  sideSetup.hidden = false;
  // as close to the button as fits on screen (the list grows with your sidebar sites)
  sideSetup.style.top = Math.max(50, Math.min(sideSetupBtn.getBoundingClientRect().top - 120, window.innerHeight - sideSetup.offsetHeight - 12)) + 'px';
  sideSetupBtn.classList.add('active');
  sideSetup.querySelector(interactive)?.focus({ preventScroll: true });
});
// clicking into the web page doesn't reach this document, but focusing the page does
document.addEventListener('focusin', (e) => { if (!sideSetup.hidden && e.target && e.target.tagName === 'WEBVIEW') { sideSetup.hidden = true; sideSetupBtn.classList.remove('active'); } });
window.addEventListener('blur', () => { if (!sideSetup.hidden) { sideSetup.hidden = true; sideSetupBtn.classList.remove('active'); } });
document.addEventListener('mousedown', (e) => {
  if (!sideSetup.hidden && !sideSetup.contains(e.target) && e.target !== sideSetupBtn && !sideSetupBtn.contains(e.target)) { sideSetup.hidden = true; sideSetupBtn.classList.remove('active'); }
});

/* ---------- sites in the sidebar (like Opera GX's messengers and web panels) ---------- */
// A site you add sits in the sidebar; one click opens it in a panel beside the page, where it stays loaded
// (so a messenger keeps running) until you lock. The list is kept in your encrypted vault.
const sidePanelsEl = document.getElementById('sidepanels');
const webPanel = document.getElementById('webpanel');
const wpViews = document.getElementById('wp-views');
let panelSites = [];            // [{ url, title }]
const panelViews = new Map();   // url -> webview
let panelOpen = '';
const panelUnread = new Map(); // url -> unread count from the site's title


const openPanelView = () => panelViews.get(panelOpen);

document.getElementById('wp-pin').addEventListener('click', async () => { await saveSetting({ panelPinned: !settings.panelPinned }); applyPanelPin(); });
document.getElementById('wp-close').addEventListener('click', closeWebPanel);
document.getElementById('wp-back').addEventListener('click', () => { const v = openPanelView(); if (v && v.canGoBack()) v.goBack(); });
document.getElementById('wp-reload').addEventListener('click', () => { const v = openPanelView(); if (v) v.reload(); });
document.getElementById('wp-tab').addEventListener('click', () => { const v = openPanelView(); if (v) { newTab(safeUrl(v)); closeWebPanel(); } });
// drag the panel's right edge to make it wider or narrower (remembered). A see-through cover takes the mouse
// while dragging, since web pages would otherwise swallow the movement.
(() => {
  const grip = document.getElementById('wp-resize');
  grip.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const grow = (e.key === 'ArrowRight') !== (settings.sidebarPosition === 'right');
    const limit = Math.min(1000, document.getElementById('stage').clientWidth - 120);
    const width = Math.max(320, Math.min(limit, webPanel.offsetWidth + (grow ? 20 : -20)));
    webPanel.style.width = width + 'px';
    applyPanelPin();
    saveSetting({ panelWidth: width });
  });
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    webPanel.classList.add('resizing');
    const bounds = document.getElementById('stage').getBoundingClientRect();
    const right = settings.sidebarPosition === 'right';
    const cover = el('div', { className: 'drag-cover' });
    document.body.append(cover);
    const move = (ev) => {
      const width = right ? bounds.right - ev.clientX : ev.clientX - bounds.left;
      webPanel.style.width = Math.round(Math.max(320, Math.min(1000, width, bounds.width - 120))) + 'px';
      applyPanelPin();
    };
    const up = () => {
      cover.remove();
      webPanel.classList.remove('resizing');
      saveSetting({ panelWidth: Math.round(webPanel.getBoundingClientRect().width) });
      applyPanelPin();
    };
    cover.addEventListener('pointermove', move);
    cover.addEventListener('pointerup', up);
    cover.addEventListener('pointerleave', up);
  });
})();

// Shield: block everywhere, or pause blocking on just this site (for a player that breaks)
const hostOfTab = (t) => { try { const u = new URL(t.sleeping ? t.sleepUrl : safeUrl(t.view)); return /^https?:$/.test(u.protocol) ? u.hostname : ''; } catch { return ''; } };
// Number of ads and trackers stopped on the current tab's page
let blockedCounts = {};
window.sultan.onBlockedCounts((c) => { blockedCounts = c || {}; updateShieldCount(); updateSiteCounter(); });


shield.addEventListener('click', async () => {
  const t = current();
  const host = t ? hostOfTab(t) : '';
  const action = await window.sultan.shieldMenu(host);
  if (action === 'toggle-all') await saveSetting({ adblock: !settings.adblock });
  else if (action === 'toggle-site') {
    const paused = await window.sultan.adblockSite(host, !(await window.sultan.adblockSiteGet(host)));
    toast(paused ? 'Blocking paused on ' + host.replace(/^www\./, '') : 'Blocking back on for ' + host.replace(/^www\./, ''));
  } else if (action === 'toggle-forget') {
    const k = host.replace(/^www\./, '');
    const on = await window.sultan.siteForget(host, !(await window.sultan.videoPrefGet(host) || {}).forget);
    if (on) { for (let i = history.length - 1; i >= 0; i--) { try { const h = new URL(history[i].url).hostname.replace(/^www\./, ''); if (h === k || h.endsWith('.' + k)) history.splice(i, 1); } catch { /* skip */ } } keepHistorySoon(); }
    toast(on ? 'Sultan forgets ' + k + ' every time it locks: no sign-in or history kept' : k + ' is kept like other sites again');
    return;
  } else if (action === 'unhide-site') {
    await window.sultan.adblockUnhide(host);
    toast('The elements you hid on ' + host.replace(/^www\./, '') + ' show again');
  } else return;
  await updateShield();
  if (t && !t.sleeping) t.view.reload();
});

window.sultan.onSettings((s) => { settings = s; onSettings(); });

/* ====================== theme colour + Quick setup ====================== */

let accentIndex = SultanTheme.saved();

SultanTheme.apply(SultanTheme.ACCENTS[accentIndex]);

const quickEl = document.getElementById('quick');
const quickBody = document.getElementById('quick-body');
const quickBtn = document.getElementById('btn-quick');

let myWallpaperThumb = '';

const WALLPAPERS = [['grid', 'Neon grid'], ['particles', 'Particles'], ['aurora', 'Aurora'], ['rain', 'Data rain'], ['orbit', 'Orbit'], ['weave', 'Weave'], ['dunes', 'Dunes'], ['none', 'Plain']];


const QUICK_SWITCHES = [['videoPopout', 'Pop-out button on videos'], ['tabPreviews', 'Tab previews when you hover'], ['dialPictures', 'Pictures of the sites on speed dials'], ['darkSites', 'Dark pages (sites that have a dark design)'], ['startClock', 'Clock on the Sultan page'], ['uiSounds', 'Interface sounds'], ['adblock', 'Block ads and trackers'], ['blurOnFocusLoss', 'Blur when Sultan loses focus']];


quickBtn.addEventListener('click', () => (quickEl.hidden ? openQuick() : closeQuick()));
document.getElementById('quick-close').addEventListener('click', closeQuick);

/* ====================== interface sounds (synthesised, off by default) ====================== */

let interfaceReady = false;


document.querySelector('.sidebar').addEventListener('pointerover', (e) => {
  const button = e.target.closest('button');
  if (button && !button.contains(e.relatedTarget) && e.pointerType === 'mouse') sound('hover');
});
document.addEventListener('change', (e) => {
  if (e.target.matches('input.sw:not([data-setting="uiSounds"])')) sound('toggle');
});
// soft click for toolbar buttons
document.querySelectorAll('.toolbar .nav-btn:not(#btn-quick)').forEach((b) => b.addEventListener('click', () => sound('click')));
// Typing feedback is limited to the browser's own search boxes.
document.addEventListener('keydown', (e) => { if (e.target.matches?.('#url, input[type="search"], #find-input, #tabsearch-input') && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key.length === 1 || e.key === 'Backspace')) sound('key'); }, true);

/* ====================== focus-loss cover + boss key ====================== */


window.sultan.onWinFocus((focused) => {
  focusLost = !focused;
  // Start-page wallpapers pause while Sultan isn't the window in front
  for (const t of tabs) {
    if (/\/start\.html(#|$)/.test(safeUrl(t.view))) {
      try { t.view.executeJavaScript(`dispatchEvent(new CustomEvent('sultan-window-focus', { detail: ${!!focused} }))`).catch(() => {}); } catch { /* not ready */ }
    }
  }
  applyAudio();
  if (focusLost && settings.blurOnFocusLoss) showCover();
  else document.body.classList.remove('covered');
});

window.sultan.onBoss((on) => {
  bossOn = on;
  if (on) { pageFind.close(false); pageSnapshot.cancel(); commandPalette.close(); closeTabSearch(); }
  document.body.classList.toggle('boss', on);
  document.title = on ? 'Q3 Budget Review' : 'Sultan';
  if (on) { closeModal(); closePanel(); closeQuick(); hideSuggest(); closePictureInPicture(); }
  applyAudio();
});


/* ====================== hotkeys (sent from the main process) ====================== */

const HOTKEYS = {
  palette: () => commandPalette.open(),
  snapshot: () => pageSnapshot.open(),
  downloads: () => { closeModal(); openPanel('downloads', T('Downloads'), renderDownloads); },
  'new-tab': () => newTab(),
  'close-tab': () => { if (activeId) closeTab(activeId); },
  'focus-url': () => { urlEl.focus(); urlEl.select(); },
  'next-tab': () => cycleTab(1),
  'prev-tab': () => cycleTab(-1),
  pip: togglePip,
  theater: toggleTheater,
  slower: () => changeSpeed(-0.25),
  faster: () => changeSpeed(0.25),
  mute: toggleMute,
  reload: () => { const t = current(); if (t) { if (t.sleeping) wakeTab(t); else t.view.reload(); } },
  history: () => { closeModal(); openPanel('history', T('History'), renderHistory); },
  find: pageFind.open,
  bookmark: bookmarkPage,
  'tab-search': openTabSearch,
  'zoom-in': () => zoom(1),
  'zoom-out': () => zoom(-1),
  'zoom-reset': () => zoom(0),
  'watch-later': saveToLater,
  'skip-back': () => skip(-10),
  'skip-forward': () => skip(10),
  'play-pause': playPause,
  'ab-loop': abLoop,
  'fresh-start': freshStart,
  back: () => { const t = current(); if (t && t.view.canGoBack()) t.view.goBack(); },
  forward: () => { const t = current(); if (t && t.view.canGoForward()) t.view.goForward(); },
  'reopen-tab': () => { const c = closedTabs.at(-1); if (c) reopenClosed(c.id); else toast('No closed tab to reopen'); },
  'save-video': () => saveVideo(),
  print: () => printPage(),
  translate: () => toggleTranslate(),
  reader: () => toggleReader(),
  'open-blocked': () => { if (lastBlockedPopup) { newTab(lastBlockedPopup); lastBlockedPopup = ''; } },
};
for (let n = 1; n <= 9; n++) {
  HOTKEYS['tab-' + n] = () => { const list = tabs.filter((x) => inWs(x)); const t = n === 9 ? list[list.length - 1] : list[n - 1]; if (t) activate(t.id); };
}
window.sultan.onHotkey(name => {
  if (bossOn || !HOTKEYS[name]) return;
  pageFind.discard();
  pageSnapshot.discard();
  if (name !== 'palette') commandPalette.close();
  HOTKEYS[name]();
});

/* ---------- background media sources ---------- */
const miniEl = document.getElementById('miniplayer');
const miniPlay = document.getElementById('mp-play');
const miniNext = el('button', { id:'mp-next', className:'nav-btn', hidden:true, textContent:'⇥' });
const miniPaused = new WeakMap();
let miniSrc = null;
let miniSources = [];
let miniBusy = false;
const MEDIA_TOGGLE = `(async () => {
  const media = [...document.querySelectorAll('video, audio')];
  const playing = media.filter(x => !x.paused && !x.ended);
  if (playing.length) {
    playing.forEach(x => x.pause());
    window.__sultanMiniPaused = playing;
    return playing.every(x => x.paused) ? 'paused' : 'playing';
  }
  const back = media.filter(x => window.__sultanMiniPaused?.includes(x) && !x.ended);
  const pick = back.length ? back : media.filter(x => x.currentTime > 0 && !x.ended).slice(0, 1);
  await Promise.allSettled(pick.map(x => x.play()));
  return pick.some(x => !x.paused && !x.ended) ? 'playing' : 'none';
})()`;


setInterval(scanMini, 1200);
miniNext.onclick = () => {
  scanMini();
  if (miniNext.hidden) return;
  miniSrc = miniSources[(miniSources.indexOf(miniSrc) + 1) % miniSources.length];
  drawMini();
};
miniPlay.addEventListener('click', async () => {
  const src = miniSrc;
  if (!src || miniBusy || bossOn) return;
  scanMini();
  if (miniSrc?.view !== src.view || miniSrc.url !== src.url) return;
  miniBusy = true;
  drawMini();
  try {
    const state = await src.view.executeJavaScript(MEDIA_TOGGLE, true);
    if (!src.view.isConnected || src.view.getURL() !== src.url || bossOn) return;
    const tab = tabs.find(t => t.view === src.view);
    if (tab && (state === 'paused' || state === 'playing')) {
      tab.playing = state === 'playing';
      updateTabAudio(tab);
    }
    if (state === 'paused') miniPaused.set(src.view, { url:src.url, at:Date.now() });
    else if (state === 'playing') miniPaused.delete(src.view);
    else { toast(T('Not available.')); return; }
    sound('click');
  } catch { if (!bossOn) toast(T('Not available.')); }
  finally { miniBusy = false; scanMini(); }
});
document.getElementById('mp-title').addEventListener('click', () => {
  if (!miniSrc || bossOn) return;
  if (miniSrc.panel) openWebPanel(miniSrc.panel); else activate(miniSrc.id);
  scanMini();
});

/* ---------- the Sultan menu (like the GX menu behind its logo) ---------- */
const gxMenu = document.getElementById('gxmenu');
const crestEl = document.getElementById('crest');

gxMenu.addEventListener('keydown', e => {
  if (e.key === 'Tab') { closeGxMenu(); return; }
  const options = [...gxMenu.querySelectorAll('button')].filter(b => b.offsetWidth);
  const i = options.indexOf(document.activeElement);
  const dest = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: options.length - 1 }[e.key];
  if (!Number.isInteger(dest)) return;
  e.preventDefault();
  options[(dest + options.length) % options.length].focus();
});


crestEl.addEventListener('click', (e) => { e.stopPropagation(); if (gxMenu.hidden) openGxMenu(); else closeGxMenu(); });
document.addEventListener('mousedown', (e) => { if (!gxMenu.hidden && !gxMenu.contains(e.target) && !crestEl.contains(e.target)) closeGxMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !gxMenu.hidden) { e.preventDefault(); closeGxMenu(); } });
window.addEventListener('blur', closeGxMenu);
window.sultan.onOpenTab((url) => newTab(url, { opener: current() }));
window.sultan.onToast(toast);

// Popups to other sites are blocked; Alt+O opens the most recent one if it was something you wanted
let lastBlockedPopup = '';
/* ---------- frozen pages: offer to wait or reload ---------- */
const hangBar = document.getElementById('hangbar');

window.sultan.onTabHung((wcId, hung) => {
  const t = tabs.find((x) => { try { return x.view.getWebContentsId() === wcId; } catch { return false; } });
  if (!t) return;
  t.hung = hung;
  if (!hung) t.hangWaiting = false;
  updateHangBar();
});

setInterval(pingActiveTab, 3000);
document.getElementById('hangbar-wait').addEventListener('click', () => { const t = current(); if (t) t.hangWaiting = true; updateHangBar(); });
document.getElementById('hangbar-reload').addEventListener('click', async () => {
  const t = current();
  if (!t) return;
  t.reloadAfterEnd = safeUrl(t.view) || t.sleepUrl;
  hangBar.hidden = true;
  let ended = false;
  try { ended = await window.sultan.endHungTab(t.view.getWebContentsId()); } catch { /* gone */ }
  if (!ended) { const u = t.reloadAfterEnd; t.reloadAfterEnd = null; try { t.view.reloadIgnoringCache(); } catch { if (u) go(t.view, u); } }
});

// A whole ad page was stopped: show "Sultan stopped an ad page" in that tab
window.sultan.onAdPageBlocked((wcId, url) => {
  const t = tabs.find((x) => { try { return x.view.getWebContentsId() === wcId; } catch { return false; } });
  if (!t) return;
  const page = new URL('error.html', location.href);
  page.search = new URLSearchParams({ c: 2001, d: '', u: url, ...errorTheme() }).toString();
  go(t.view, page.href);
});

window.sultan.onPopupBlocked((url) => {
  sound('blocked');
  lastBlockedPopup = url;
  let host = url;
  try { host = new URL(url).hostname; } catch { /* keep raw */ }
  toast('Blocked a popup to ' + host + ' (Alt+O opens it)');
});
window.sultan.onRedirectBlocked((url) => {
  lastBlockedPopup = url;
  let host = url;
  try { host = new URL(url).hostname; } catch { /* keep raw */ }
  toast('Stopped this page sending you to ' + host + ' (Alt+O opens it)');
});


/* ====================== start ====================== */

(async function boot() {
  const init = await window.sultan.init();
  mode = init.mode;
  settings = init.settings;
  favorites = init.favorites;
  window.sultan.laterList().then((l) => { watchLater = l; refreshStartPage(); });
  window.sultan.videosList().then((l) => { privateVideos = l; });
  duressSet = init.duressSet;
  recoverySet = !!init.recoverySet;

  START_PAGE = computeStartPage();

  if (mode === 'decoy') {
    // Plain-browser look: no Sultan branding, no settings
    document.querySelector('#crest span').textContent = 'B';
    crestEl.title = 'Browser';
    crestEl.setAttribute('aria-label', T('Browser'));
    for (const id of ['btn-snapshot', 'btn-settings', 'btn-quick', 'btn-logins', 'btn-control', 'btn-videos']) { const b = document.getElementById(id); if (b) b.hidden = true; }
    document.querySelector('.sidebar .sep').hidden = true;
    document.body.classList.add('plain');
    SultanTheme.apply(SultanTheme.PLAIN);
    document.title = 'Browser';
  }

  onSettings();
  if (Array.isArray(init.history)) history.push(...init.history.slice(0, 2000));
  workspaces = Array.isArray(init.workspaces) ? init.workspaces.filter((w) => w && Number.isInteger(w.id) && w.id > 0).slice(0, 8) : [];
  drawWorkspaces();
  myWallpaperThumb = typeof init.wallpaper === 'string' ? init.wallpaper : '';
  panelSites = Array.isArray(init.panels) ? init.panels.filter((p) => p && /^https?:\/\//.test(p.url)).slice(0, 8) : [];
  drawPanelButtons();
  restoreTabStrip(init, workspaces, newTab, activate);

  interfaceReady = true;
  if (mode === 'real') playEntrance(crestEl.querySelector('.logo'), 'unlocked');
  // A fresh window must never disclose an unlock through sound.

  // Someone typed wrong passwords while you were away: say so once
  if (init.intrusion && init.intrusion.count) {
    const when = new Date(init.intrusion.last);
    const day = when.toDateString() === new Date().toDateString() ? 'today' : when.toLocaleDateString([], { day: 'numeric', month: 'short' });
    const bar = document.getElementById('nagbar');
    bar.querySelector('#nagbar-text').textContent = init.intrusion.count + (init.intrusion.count === 1 ? ' wrong password was' : ' wrong passwords were') +
      ' typed on the lock screen while you were away (last ' + day + ' at ' + when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ').';
    bar.classList.add('alert');
    bar.querySelector('#nagbar-go').hidden = true;
    bar.querySelector('#nagbar-never').hidden = true;
    bar.querySelector('#nagbar-later').textContent = 'OK';
    bar.hidden = false;
  }
  // The saved data couldn't be opened (damaged file): say so; Sultan leaves the files alone
  if (init.vaultProblem) {
    const bar = document.getElementById('nagbar');
    bar.querySelector('#nagbar-text').textContent = 'Your saved favorites and logins couldn\u2019t be opened (the file is damaged). Sultan left it untouched and won\u2019t save over it. Lock and unlock again; if this stays, nothing new is saved until it\u2019s sorted.';
    bar.classList.add('alert');
    bar.querySelector('#nagbar-go').hidden = true;
    bar.querySelector('#nagbar-never').hidden = true;
    bar.querySelector('#nagbar-later').textContent = 'OK';
    bar.hidden = false;
  }
  // A new version was downloaded in the background: offer to restart into it
  const showUpdate = (version) => {
    if (mode !== 'real' || !version) return;
    const bar = document.getElementById('updatebar');
    bar.querySelector('#updatebar-text').textContent = 'Sultan ' + version + ' is ready. Restart to use it (or it installs next time you close Sultan). You\u2019ll unlock with your usual password.';
    bar.hidden = false;
  };
  window.sultan.onUpdateReady(showUpdate);
  window.sultan.updateState().then(showUpdate).catch(() => {});
  document.getElementById('updatebar-later').addEventListener('click', () => { document.getElementById('updatebar').hidden = true; });
  document.getElementById('updatebar-go').addEventListener('click', () => { window.sultan.installUpdate(); });
  // Gentle reminder until a recovery key exists (the only way back in after a forgotten password)
  const nag = document.getElementById('nagbar');
  if (mode === 'real' && !recoverySet && !settings.recoveryNagOff && !(init.intrusion && init.intrusion.count)) nag.hidden = false;
  document.getElementById('nagbar-later').addEventListener('click', () => { nag.hidden = true; });
  document.getElementById('nagbar-never').addEventListener('click', () => { nag.hidden = true; saveSetting({ recoveryNagOff: true }); });
  document.getElementById('nagbar-go').addEventListener('click', () => {
    nag.hidden = true;
    closePanel(); closeQuick();
    openModal('Settings', renderSettings);
    const title = [...document.querySelectorAll('#modal-body .section-title')].find((e) => e.textContent === 'Recovery key' || e.textContent === T('Recovery key'));
    revealSetting(title);
  });

  // The welcome guide, once (the decoy never shows it)
  if (mode === 'real' && !settings.tourDone && !init.skipTour) setTimeout(() => { if (!document.body.classList.contains('boss')) openTour(); }, 700);
  // "What's new" once after a big update (like GX's): new users get the welcome guide instead
  if (mode === 'real' && init.version && settings.seenVersion !== init.version) {
    const major = (v) => String(v || '0').split('.')[0];
    const show = settings.tourDone && !init.skipTour && major(settings.seenVersion || '1.0.0') !== major(init.version) && WHATS_NEW[major(init.version)];
    saveSetting({ seenVersion: init.version });
    if (show) setTimeout(() => { if (!document.body.classList.contains('boss')) openWhatsNew(init.version); }, 900);
  }

  // Tell Sultan which tabs are open, so they can be reopened next time (only used with the switch on)
  if (mode === 'real') {
    let lastReport = '';
    setInterval(() => {
      const list = tabs.map((t) => ({ url: t.sleeping ? t.sleepUrl : safeUrl(t.view), title: t.title, active: t.id === activeId, pinned: !!t.pinned, group: t.group || undefined, ws: t.ws || 0 }));
      const sig = JSON.stringify(list);
      if (sig !== lastReport) { lastReport = sig; window.sultan.reportTabs(list); }
    }, 1000);
  }
})();


/* ---------- printing, reader mode ---------- */


/* ---------- translating pages (like Chrome's translate button) ---------- */
const trBtn = document.getElementById('btn-translate');
const langBase = (l) => String(l || '').toLowerCase().split(/[-_]/)[0];
let trTarget = { to: 'en-US', name: 'English' };
// Remember picker choices for this window only. No page text leaves on language detection.
const sessionTargets = new Map();


if (trBtn) trBtn.addEventListener('click', (e) => { e.preventDefault(); toggleTranslate(); });
refreshTranslateTarget();

/* ---------- language (Sultan's own texts) ---------- */


/* ---------- addresses and cards (autofill) ---------- */

/* ---------- site permissions: camera, microphone, location, notifications ---------- */
const PERM_NAMES = { camera: 'camera', microphone: 'microphone', geolocation: 'your location', notifications: 'notifications', 'clipboard-read': 'your clipboard', midi: 'MIDI devices' };
const permQueue = []; // { id, wcId, host, kinds }
const permbar = document.getElementById('permbar');


document.getElementById('permbar-allow').addEventListener('click', () => answerPerm(true));
document.getElementById('permbar-block').addEventListener('click', () => answerPerm(false));
window.sultan.onPermAsk((req) => { permQueue.push(req); showPermbar(); });





