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
  shellTheme: [['trace', 'Trace'], ['dark', 'Dark'], ['light', 'Light']],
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
    clockLayout, tileSize, look: visual.shellTheme,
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
  return { a: a.color, o: a.on, look: mode === 'decoy' ? '' : visual.shellTheme, ...(document.documentElement.dataset.motion === 'full' ? {} : { calm: 1 }) };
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

// Only you mute: with the speaker button, a tab's speaker, a site's menu or the boss key.
const shouldMute = () => muted || bossOn;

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
function holdUnseen(t) {
  if (t.seen || (t.holds = (t.holds || 0) + 1) > 3) return; // a page that insists stays silent instead
  t.view.executeJavaScript(HOLD).catch(() => {});
}
function markSeen() {
  for (const t of tabs) {
    if (t.seen || !(t.id === activeId || (splitPair && splitPair.includes(activeId) && splitPair.includes(t.id)))) continue;
    t.seen = true;
    if (t.holds) t.view?.executeJavaScript(RELEASE, true).catch(() => {});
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
  // sidebar sites (messengers) may make sound too, but follow the speaker button and the boss key like tabs
  try { for (const v of panelViews.values()) { try { v.setAudioMuted(mute); } catch { /* not ready yet */ } } } catch { /* not set up yet */ }
  muteBtn.classList.toggle('is-muted', muted);
  for (const t of tabs) updateTabAudio(t);
  updateSoundHint();
  muteBtn.title = (muted ? 'Sound off' : 'Sound on') + ' (Alt+M)';
}

/* ---------- headphones unplugged: pause and mute before the sound reaches the speakers ---------- */
// Works when Windows lists the headphones as their own audio device (Bluetooth, USB and most headsets).
let audioOutputs = null;
async function countAudioOutputs() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput').length; } catch { return null; }
}
async function pauseAllMedia() {
  let paused = 0;
  for (const t of tabs) {
    if (t.sleeping) continue;
    try {
      paused += await t.view.executeJavaScript(`(() => { let n = 0; document.querySelectorAll('video, audio').forEach((m) => { if (!m.paused) { m.pause(); n++; } }); return n; })()`) || 0;
    } catch { /* page busy */ }
  }
  return paused;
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
  if (st.on) return;
  st.on = true;
  const clamp = (m) => { if (m.volume > st.cap) m.volume = st.cap; };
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
  try { view.executeJavaScript(capScript(settings.volumeCap || 60)).catch(() => {}); } catch { /* not ready */ }
}

document.getElementById('btn-mute').addEventListener('click', toggleMute);
function toggleMute() { muted = !muted; applyAudio(); toast(muted ? 'Sound off' : 'Sound on'); }

/* ---------- "sound is off" notice: a video plays in the tab you're watching while Sultan is muted ---------- */
// The mute button glows while that's the case, and a clickable notice appears under it the first few times.
const soundHint = document.getElementById('soundhint');
let soundHintShown = 0;
let soundHintTimer = null;
function activePlaying() { const t = tabs.find((x) => x.id === activeId); return !!(t && t.playing && !t.sleeping); }
function updateSoundHint(justStarted) {
  const silent = muted && !bossOn && activePlaying();
  muteBtn.classList.toggle('attention', silent);
  if (!silent || muteBtn.classList.contains('toolbar-off')) { soundHint.hidden = true; return; }
  const title = current()?.title || '';
  const label = soundHint.querySelector('span');
  let track = label.querySelector('bdi');
  if (!track) {
    track = document.createElement('bdi');
    track.setAttribute('translate', 'no');
    label.append(track);
  }
  track.textContent = soundHint.title = title;
  if (justStarted && soundHintShown < 3 && !document.body.classList.contains('boss')) {
    soundHintShown++;
    const r = muteBtn.getBoundingClientRect();
    soundHint.style.left = Math.max(8, Math.round(r.left + r.width / 2 - 130)) + 'px';
    soundHint.style.top = Math.round(r.bottom + 8) + 'px';
    soundHint.hidden = false;
    clearTimeout(soundHintTimer);
    soundHintTimer = setTimeout(() => { soundHint.hidden = true; }, 9000);
  }
}
soundHint.addEventListener('click', () => { soundHint.hidden = true; if (muted) toggleMute(); });

/* ====================== tabs ====================== */

// loadURL rejects when a page fails to load; the error page handles that, so swallow it here
function go(view, url) {
  const t = tabs.find((x) => x.view === view);
  if (t) lastMove = { t, action: () => go(view, url), at: Date.now() };
  try { const p = view.loadURL(url); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
}


// marks tabs as "narrow" when the strip gets crowded, so they can drop their titles
const tabObserver = new ResizeObserver((entries) => {
  requestAnimationFrame(() => { for (const en of entries) en.target.classList.toggle('narrow', en.borderBoxSize[0].inlineSize < 144); });
});

// Include the button's own width in the available space so it disappears
// at the same threshold in both directions. Keep a single update per frame.
const overflowBtn = document.getElementById('btn-overflow');
let stripFrame = 0;
function updateStrip() {
  if (stripFrame) return;
  stripFrame = requestAnimationFrame(() => {
    stripFrame = 0;
    const hidden = tabsEl.scrollWidth <= tabsEl.clientWidth + overflowBtn.offsetWidth;
    if (overflowBtn.hidden !== hidden) {
      if (hidden && document.activeElement === overflowBtn) document.getElementById('btn-tabsearch').focus();
      overflowBtn.hidden = hidden;
    }
    const selected = current()?.tab;
    if (!selected || !selected.offsetWidth) return;
    const bounds = tabsEl.getBoundingClientRect();
    const box = selected.getBoundingClientRect();
    if (box.left < bounds.left - 1 || box.right > bounds.right + 1)
      selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}
new ResizeObserver(updateStrip).observe(tabsEl);

// With lots of tabs the strip scrolls: mouse wheel moves it sideways
tabsEl.addEventListener('wheel', (e) => {
  if (tabsEl.scrollWidth <= tabsEl.clientWidth) return;
  tabsEl.scrollLeft += e.deltaY || e.deltaX;
  e.preventDefault();
}, { passive: false });

/* ---------- pinned tabs: icon only, always on the left, reopened at every unlock ---------- */
function setPinned(t, on) {
  if (on) t.group = null;
  t.pinned = !!on;
  t.tab.classList.toggle('pinned', t.pinned);
  // pinned tabs sit together at the start of the strip
  const lastPinned = tabs.filter((x) => x.pinned && x !== t).pop();
  if (t.pinned) tabsEl.insertBefore(t.tab, lastPinned ? lastPinned.tab.nextElementSibling : tabsEl.firstElementChild);
  else { const firstLoose = tabs.find((x) => !x.pinned && x !== t); if (firstLoose) tabsEl.insertBefore(t.tab, firstLoose.tab); else tabsEl.appendChild(t.tab); }
  const order = [...tabsEl.children];
  tabs.sort((a, b) => order.indexOf(a.tab) - order.indexOf(b.tab));
  refreshIslands();
  t.tab.title = t.pinned ? t.title : '';
  savePins();
  if (typeof updateTabWidths === 'function') updateTabWidths();
}
function savePins() {
  if (mode !== 'real') return;
  const list = tabs.filter((x) => x.pinned).map((x) => ({ url: tabUrl(x), title: x.title }));
  window.sultan.pinsSet(list).catch(() => {});
}

/* ---------- search in tabs (Ctrl+Space, as in Opera GX) ---------- */
const tabSearch = document.getElementById('tabsearch');
const tabSearchInput = document.getElementById('tabsearch-input');
const tabSearchList = document.getElementById('tabsearch-list');
let tabSearchSel = 0;
let tabSearchOpener = null;
let stripSearch = false;
// Keyboard and pointer selection must refer to the same visible results.
let tabSearchItems = [];
function tabSearchMatches() {
  const fold = value => value.normalize('NFC').toLowerCase();
  const q = fold(tabSearchInput.value.trim());
  const hit = (title, url) => {
    if (!q || fold(title || '').includes(q) || fold(url).includes(q)) return true;
    // Search readable paths too. Always reopen the untouched address.
    if (!url.includes('%')) return false;
    try { return fold(decodeURI(url)).includes(q); }
    catch { return false; } // malformed escape, already searched as written
  };
  const open = (stripSearch ? tabs.filter(inWs) : tabs).map((t) => ({ t, url: tabUrl(t) }))
    .filter(({ t, url }) => hit(t.title, url));
  if (stripSearch) return open; // preserve the order of this workspace, including folded tabs
  open.sort((a, b) => (b.t.lastActive || 0) - (a.t.lastActive || 0)); // most recently used first
  // then the tabs you closed recently (newest first), to bring one back
  const closed = closedTabs.slice().reverse()
    .filter(c => hit(c.title, c.url) || c.members?.some(m => hit(m.title, m.url)))
    .map(c => ({ closed: c, url: c.url }));
  return open.concat(closed);
}
function pickTabSearch(it) {
  if (!it) return;
  const valid = it.closed ? closedTabs.includes(it.closed) : tabs.includes(it.t) && (!stripSearch || inWs(it.t));
  if (!valid) {
    drawTabSearch();
    return;
  }
  closeTabSearch();
  if (it.closed) {
    reopenClosed(it.closed.id);
    current()?.tab.querySelector('.tab-select').focus();
  } else activate(it.t.id);
}
// Preserve identity rather than row number when a neighbouring tab closes.
// Defer one redraw until a batch and any replacement tab have settled.
let tabSearchRefresh = false;
function scheduleTabSearchRefresh() {
  if (tabSearch.hidden || tabSearchRefresh) return;
  tabSearchRefresh = true;
  queueMicrotask(() => {
    tabSearchRefresh = false;
    if (!tabSearch.hidden) drawTabSearch(tabSearchItems[tabSearchSel]);
  });
}
function drawTabSearch(previous) {
  const items = tabSearchMatches();
  if (previous) {
    const index = items.findIndex(item => previous.t ? item.t === previous.t : item.closed === previous.closed);
    if (index >= 0) tabSearchSel = index;
  }
  tabSearchItems = items;
  tabSearchSel = Math.max(0, Math.min(tabSearchSel, items.length - 1));
  const rows = [];
  items.forEach((it, i) => {
    const { t, url } = it;
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* local page */ }
    if (it.closed && (i === 0 || !items[i - 1].closed)) rows.push(el('div', { className: 'ts-head', textContent: 'Recently closed' }));
    const row = it.closed
      ? el('div', { className: 'ts-row closed' + (i === tabSearchSel ? ' sel' : '') },
        el('span', { className: 'ts-title notranslate', dir: 'auto', textContent: it.closed.title }), el('span', { className: 'ts-host',
          textContent: it.closed.members ? reopenGroupLabel(it.closed) : host + T(' \u00b7 reopen') }))
      : el('div', { className: 'ts-row' + (i === tabSearchSel ? ' sel' : '') + (t.id === activeId ? ' current' : '') },
        el('span', { className: 'ts-title notranslate', dir: 'auto', textContent: (t.pinned ? '\u{1F4CC} ' : '') + (t.title || T('New tab')) }),
        el('span', { className: 'ts-host', textContent: t.sleeping ? (host ? host + ' \u00b7 asleep' : 'asleep') : host }));
    row.id = 'ts-option-' + i;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(i === tabSearchSel));
    row.addEventListener('mousedown', e => e.preventDefault());
    row.addEventListener('click', () => pickTabSearch(it));
    rows.push(row);
  });
  tabSearchList.replaceChildren(...rows);
  const selected = tabSearchList.querySelector('[aria-selected=true]');
  if (selected) {
    tabSearchInput.setAttribute('aria-activedescendant', selected.id);
    selected.scrollIntoView({ block: 'nearest' });
  } else tabSearchInput.removeAttribute('aria-activedescendant');
  if (!items.length) tabSearchList.append(el('div', { className: 'ts-empty', textContent: 'No open tab matches' }));
}
function openTabSearch(fromStrip = false) {
  closePanel(); closeQuick(); hidePreview();
  if (tabSearch.hidden || !tabSearch.contains(document.activeElement)) tabSearchOpener = document.activeElement;
  tabSearchInput.value = '';
  stripSearch = fromStrip === true;
  tabSearchSel = stripSearch ? tabs.filter(inWs).indexOf(current()) : 0;
  tabSearch.hidden = false;
  drawTabSearch();
  tabSearchInput.setAttribute('aria-expanded', 'true');
  overflowBtn.setAttribute('aria-expanded', String(stripSearch));
  document.getElementById('btn-tabsearch').setAttribute('aria-expanded', String(!stripSearch));
  tabSearchInput.focus();
}
function closeTabSearch() {
  const restore = tabSearch.contains(document.activeElement);
  tabSearch.hidden = true;
  tabSearchInput.setAttribute('aria-expanded', 'false');
  tabSearchInput.removeAttribute('aria-activedescendant');
  stripSearch = false;
  overflowBtn.setAttribute('aria-expanded', 'false');
  const button = document.getElementById('btn-tabsearch');
  button.setAttribute('aria-expanded', 'false');
  if (restore) {
    if (tabSearchOpener?.isConnected) tabSearchOpener.focus();
    if (document.activeElement === document.body || tabSearch.contains(document.activeElement)) button.focus();
  }
  tabSearchOpener = null;
  tabSearchItems = [];
  tabSearchInput.value = '';
  tabSearchList.replaceChildren();
}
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
function hidePreview() {
  clearTimeout(previewTimer);
  clearTimeout(previewExit);
  clearInterval(previewWatch);
  previewTimer = previewExit = previewFor = null;
  previewRevision++;
  tabPreview.hidden = true;
  tabPreview.querySelector('.tp-img').replaceChildren();
}
function previewAllowed(t) {
  return t && t.id !== activeId && t.tab.offsetWidth && settings.tabPreviews !== false &&
    !document.body.matches('.boss, .covered, .modal') && !document.hidden;
}
function leavePreview() {
  clearTimeout(previewTimer);
  previewTimer = null;
  // Give the pointer time to travel from the tab across the gap to the card.
  clearTimeout(previewExit);
  previewExit = setTimeout(() => {
    previewExit = null;
    if (!tabPreview.matches(':hover, :focus-within') && !previewFor?.tab.matches(':hover')) hidePreview();
  }, 200);
}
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
function canSleepFromCard(t) {
  if (t.sleeping || t.playing || splitPair?.includes(t.id) || !/^https?:/.test(safeUrl(t.view))) return false;
  try { return !t.view.isCurrentlyAudible(); } catch { return false; }
}
previewSleep.onclick = () => {
  const t = previewFor;
  if (!previewAllowed(t) || !canSleepFromCard(t)) return;
  if (sleepTab(t)) {
    hidePreview();
    t.tab.querySelector('.tab-select').focus({ preventScroll: true });
  }
};
async function showPreview(t, keyboard) {
  hidePreview();
  if (!previewAllowed(t)) return;
  previewFor = t;
  const revision = previewRevision;
  const r = t.tab.getBoundingClientRect();
  tabPreview.style.left = Math.max(8, Math.min(innerWidth - 312, r.left)) + 'px';
  tabPreview.style.top = Math.round(r.bottom + 3) + 'px';
  const wasSleeping = t.sleeping;
  const address = tabUrl(t);
  const host = /^https?:/.test(address) ? hostOf(address).replace(/^www\./, '') : T('Local page');
  tabPreview.querySelector('.tp-title').textContent = t.title || T('New tab');
  tabPreview.querySelector('.tp-host').textContent = host;
  const imgBox = tabPreview.querySelector('.tp-img');
  imgBox.hidden = t.sleeping || !t.previewData;
  if (!imgBox.hidden) {
    const img = new Image();
    img.alt = '';
    img.src = t.previewData;
    imgBox.append(img);
  }
  previewMemory.textContent = t.sleeping ? T('Asleep') : '';
  previewSleep.hidden = t.sleeping || !/^https?:/.test(address);
  previewSleep.disabled = !canSleepFromCard(t);
  previewSleep.textContent = T('Sleep');
  previewSleep.title = T('Put tab to sleep');
  tabPreview.hidden = false;
  if (keyboard) (previewSleep.disabled ? tabPreview : previewSleep).focus();
  previewWatch = setInterval(() => {
    if (!previewAllowed(t) || t.sleeping !== wasSleeping ||
        (!t.sleeping && safeUrl(t.view) !== address)) return hidePreview();
    if (!previewExit && !t.tab.matches(':hover') && !tabPreview.matches(':hover, :focus-within')) return hidePreview();
    const disabled = !canSleepFromCard(t);
    if (disabled && document.activeElement === previewSleep) tabPreview.focus();
    previewSleep.disabled = disabled;
  }, 300);
  if (t.sleeping) return;
  // Working-set figures are per renderer process. A process can serve multiple tabs.
  try {
    const id = t.view.getWebContentsId();
    const stats = await window.sultan.controlStats();
    if (revision !== previewRevision || t.sleeping || safeUrl(t.view) !== address || t.view.getWebContentsId() !== id) return;
    const mb = stats?.tabs?.find(row => row.id === id)?.memMB;
    if (Number.isFinite(mb) && mb > 0) previewMemory.textContent = T('Memory') + ' · ' + fmtMB(mb);
  } catch { /* an unavailable metric is omitted */ }
}
// Background tabs aren't drawn, so the picture of the tab in front is kept (in memory only) for later:
// when the mouse heads for the tab strip, every few seconds while you watch, and just before you switch.
let snapBusy = false;
async function snapActive() {
  const t = current();
  if (!t || t.sleeping || snapBusy || (settings.tabPreviews === false && settings.dialPictures === false) || document.hidden || document.body.classList.contains('boss') || document.body.classList.contains('covered')) return;
  const address = safeUrl(t.view);
  if (t.lastPreview && Date.now() - t.lastPreview < 1000) return;
  t.lastPreview = Date.now();
  snapBusy = true;
  try {
    const d = await window.sultan.tabPreview(t.view.getWebContentsId());
    if (d && !t.sleeping && safeUrl(t.view) === address) t.previewData = d;
  } catch { /* gone */ } finally { snapBusy = false; }
}
setInterval(snapActive, 8000);
function enableTabPreview(tab, t) {
  const start = () => {
    if (previewFor === t || previewTimer || !previewAllowed(t)) return;
    hidePreview();
    previewTimer = setTimeout(() => {
      previewTimer = null;
      if (tab.matches(':hover')) showPreview(t, false);
    }, 450);
  };
  tab.addEventListener('mouseenter', () => {
    if (settings.tabPreviews !== false) snapActive();
    start();
  });
  tab.addEventListener('mousemove', start);
  tab.addEventListener('mouseleave', leavePreview);
  tab.addEventListener('mousedown', hidePreview);
  tab.querySelector('.tab-select').addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' || e.ctrlKey || e.altKey || e.shiftKey || !previewAllowed(t)) return;
    e.preventDefault();
    showPreview(t, true);
  });
}

function enableTabDrag(tab, t) {
  let startX = 0;
  let moved = false;
  let cover = null;
  let splitDrop = false;
  const hint = () => document.getElementById('split-hint');
  let drop;
  const mark = target => {
    drop?.node.classList.remove('drop-before', 'drop-after', 'drop-out');
    drop = target;
    if (drop) drop.node.classList.add(drop.before == null ? 'drop-out' : drop.before ? 'drop-before' : 'drop-after');
  };
  const move = (e) => {
    if (!moved && Math.abs(e.clientX - startX) < 6) return;
    if (!moved) {
      moved = true; tab.classList.add('dragging');
      // a see-through cover takes the mouse, so dragging over a web page keeps working
      cover = el('div', { className: 'drag-cover tab-drag' });
      document.body.append(cover);
      cover.addEventListener('pointermove', move);
      cover.addEventListener('pointerup', end);
      cover.addEventListener('pointercancel', end);
    }
    // dragged down onto the page's right half: drop to show it beside the current tab (split screen)
    const views = document.getElementById('views').getBoundingClientRect();
    splitDrop = tabs.length > 1 && e.clientY > views.top + 30 && e.clientX > views.left + views.width / 2 && e.clientX < views.right;
    hint().hidden = !splitDrop;
    mark(!splitDrop && e.clientY < views.top ? groupDrop(t, e.clientX) : null);
  };
  const end = e => {
    // The last pointermove may have been coalesced. Resolve the actual
    // release point, especially when the target is only an icon wide.
    if (moved && e.type === 'pointerup') move(e);
    const target = drop;
    mark(null);
    if (cover) { cover.remove(); cover = null; }
    tab.classList.remove('dragging');
    hint().hidden = true;
    if (moved && e.type === 'pointerup' && target) target.apply();
    if (moved && e.type === 'pointerup' && splitDrop) {
      // the tab you dragged goes on the right, beside the one you were on
      let base = current();
      if (!base || base === t) base = tabs.filter((x) => x !== t).sort((a, b) => b.lastActive - a.lastActive)[0];
      if (base) { if (activeId !== base.id) activate(base.id); startSplit(t); }
    }
    splitDrop = false;
    moved = false;
  };
  tab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.close, .audio, .isl-count')) return;
    startX = e.clientX;
    moved = false;
    tab.setPointerCapture(e.pointerId);
  });
  tab.addEventListener('pointermove', (e) => { if (tab.hasPointerCapture(e.pointerId)) move(e); });
  tab.addEventListener('pointerup', (e) => { if (tab.hasPointerCapture(e.pointerId)) tab.releasePointerCapture(e.pointerId); end(e); });
  tab.addEventListener('pointercancel', end);
}

// A persistent animation class would replay on every change of motion mode.
// Only observe the CSS animation. Opening or using a tab never waits for it.
function playEntrance(element, marker) {
  if (document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  element.classList.add(marker);
  const animation = element.getAnimations().find(a => a instanceof CSSAnimation);
  const clear = () => element.classList.remove(marker);
  if (animation) animation.finished.then(clear, clear);
  else clear();
}

function newTab(url = START_PAGE, opts = {}) {
  if (interfaceReady && !opts.quiet) sound('newTab');
  const id = nextId++;

  const tab = document.createElement('div');
  tab.className = 'tab';
  tab.innerHTML = '<img class="fav" alt="" hidden><span class="ph" aria-hidden="true"></span><span class="title"></span><button class="audio" hidden title="Mute tab"><svg viewBox="0 0 24 24"><path class="fill" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="wave" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="cross" d="M16 9.5l5 5M21 9.5l-5 5"/></svg></button><button class="close" title="Close tab (Ctrl+W)"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';

  // Keep the tab selector, mute and close as sibling buttons for assistive technology.
  const selector = el('button', { type: 'button', className: 'tab-select' });
  tab.querySelector('.title').id = 'tab-title-' + id;
  selector.setAttribute('aria-labelledby', 'tab-title-' + id);
  selector.setAttribute('aria-keyshortcuts', 'Control+Shift+ArrowLeft Control+Shift+ArrowRight ArrowDown');
  tab.prepend(selector);
  selector.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const available = tabs.filter(x => x.tab.offsetWidth && (!event.shiftKey || !!x.pinned === !!t.pinned));
    const at = available.indexOf(t);
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    const dest = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1 : at + step;
    const next = available[dest];
    if (!next || next === t) return;
    if (event.ctrlKey && event.shiftKey) {
      placeTab(t, next, dest < at);
      selector.focus();
    } else {
      next.tab.querySelector('.tab-select').focus();
    }
  });
  const t = {
    id, tab, view: null, title: opts.restored ? opts.restored.title || url : T('New tab'),
    tabMuted: !!opts.tabMuted,
    extra: opts.extra, sleeping: !!opts.restored, sleepUrl: opts.restored ? url : '', lastActive: Date.now(),
  };
  if (t.sleeping) tab.classList.add('sleeping');
  if (opts.pinned) {
    t.pinned = true;
    tab.classList.add('pinned');
    tab.title = t.title;
  }
  tab.querySelector('.title').textContent = t.title;
  t.ws = Number.isInteger(opts.ws) ? opts.ws : opts.opener && !opts.opener.pinned ? opts.opener.ws : currentWs;
  tabs.push(t);

  // detail 0: chosen with the keyboard, which then stays on the tab strip
  tab.addEventListener('click', (e) => { if (activeId !== id) sound('tab'); activate(id); if (e.detail) focusPage(); });
  tab.querySelector('.close').setAttribute('aria-label', T('Close tab'));
  updateTabAudio(t);
  tab.querySelector('.close').addEventListener('click', (e) => { e.stopPropagation(); closeTab(id); if (e.detail && document.activeElement !== urlEl) focusPage(); });
  enableTabDrag(tab, t);
  enableTabPreview(tab, t);
  tab.querySelector('.audio').addEventListener('click', e => {
    e.stopPropagation();
    t.tabMuted = !t.tabMuted;
    applyAudio();
  });
  const phEl = tab.querySelector('.ph');
  // Letter badge that stands in for a missing site icon on narrow tabs
  const setBadge = () => {
    let host = '';
    try { host = new URL(t.sleeping && t.sleepUrl ? t.sleepUrl : safeUrl(t.view)).hostname.replace(/^www\./, ''); } catch { /* not loaded */ }
    phEl.textContent = (String(t.title || host).trim()[0] || '\u2022').toUpperCase();
    // Sultan's own pages (start page, sleep and error pages) get the Sultan mark, like GX does for its own pages
    phEl.classList.toggle('home', !host);
    phEl.style.setProperty('--h', hueOf(host || t.title));
  };
  t.setBadge = setBadge;
  setBadge();

  // middle-click closes a tab; right-click opens the tab menu
  tab.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
  tab.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); closeTab(id); } });
  tab.addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    const host = audioHost(t);
    const menuWs = currentWs;
    const plan = tabClosePlan(t);
    const action = await window.sultan.tabMenu({
      siteMuted: mutedSites.has(host),
      canSleep: !t.sleeping && t.id !== activeId && /^https?:/.test(safeUrl(t.view)),
      canCloseGroup: !!plan['close-group'].length,
      hasOthers: !!plan['close-others'].length,
      hasLeft: !!plan['close-left'].length,
      hasRight: !!plan['close-right'].length,
      hasDuplicates: !!plan['close-duplicates'].length,
      isWeb: /^https?:/.test(tabUrl(t)),
      ...groupDetails(t),
      pinned: !!t.pinned,
      split: splitPair ? (splitPair.includes(t.id) ? 'in' : 'other') : '',
      island: (() => { const isl = islandOf(t); return isl ? (collapsedIslands.has(isl.root.id) ? 'collapsed' : 'open') : ''; })(),
      canSplit: tabs.length > 1,
    });
    if (currentWs !== menuWs || !tabs.includes(t) || !inWs(t)) return;
    if (action === 'mute-site' || action === 'unmute-site') {
      if (!host || !tabs.includes(t) || host !== audioHost(t)) return;
      if (action === 'mute-site') mutedSites.add(host); else mutedSites.delete(host);
      applyAudio();
      return;
    }
    tabAction(t, action, plan);
  });
  // A tab opened from a link goes right after the tab it came from (and after that tab's other link tabs),
  // like Opera GX, instead of at the far end
  const opener = opts.opener && tabs.includes(opts.opener) ? opts.opener : null;
  if (opener) {
    t.openedBy = opener.id;
    if (opener.group && opener.ws === t.ws) t.group = opener.group;
    let after = opener.pinned ? [...tabsEl.children].filter((x) => x.classList.contains('pinned')).pop() : opener.tab;
    // Skip everything already opened from this page, also what those tabs opened themselves, so the order stays the order of your clicks
    const fromOpener = (x) => { for (let n = 0; x && x.openedBy && n < 50; n++) { if (x.openedBy === opener.id) return true; x = tabs.find((y) => y.id === x.openedBy); } return false; };
    for (let n; (n = tabs.find((x) => x.tab === after?.nextElementSibling)) && fromOpener(n) && (n.group || null) === (t.group || null);) after = n.tab;
    tabsEl.insertBefore(tab, after ? after.nextElementSibling : tabsEl.firstElementChild);
    const order = [...tabsEl.children];
    tabs.sort((a, b) => order.indexOf(a.tab) - order.indexOf(b.tab));
  } else tabsEl.appendChild(tab);
  tab.classList.toggle('ws-hidden', !inWs(t));
  if (interfaceReady) playEntrance(tab, 'arriving');
  tabObserver.observe(tab);
  // Refresh open search results after a background or restored tab joins the strip.
  // The queued refresh preserves the displayed selection by identity.
  scheduleTabSearchRefresh();
  if (t.sleeping) return t;
  attachTabView(t, url);
  if (opts.background && current()) {
    selector.setAttribute('aria-pressed', 'false');
    applyAudio();
    return t;
  }
  if (!opts.quiet) announceTab('New tab');
  activate(id);
  if (url === START_PAGE) { urlEl.dataset.fresh = '1'; urlEl.focus(); urlEl.select(); }
  else if (!opts.quiet) focusPage(); // a page you opened: arrows and typing go there
  return t;
}

function openSavedBackground(url) {
  const opener = current();
  if (bossOn || !opener || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
  let dest;
  try { dest = new URL(url); } catch { return; }
  if (dest.username || dest.password) return;
  newTab(dest.href, { opener, background: true });
}

// Only link rows opt in. Folder, command and tab controls retain their normal actions.
function bindSavedLink(node, url, foreground, enabled = () => true) {
  if (!url) return node.addEventListener('click', foreground);
  const modified = e => e.button === 1 || (e.button === 0 && (e.ctrlKey || e.metaKey));
  node.addEventListener('mousedown', e => { if (modified(e)) e.preventDefault(); });
  const open = e => {
    if (modified(e)) {
      e.preventDefault();
      if (node.isConnected && enabled()) openSavedBackground(url);
    } else if (e.button === 0) foreground(e);
  };
  node.addEventListener('click', open);
  node.addEventListener('auxclick', open);
}

// Defer the guest, preload and event listeners until a restored tab is shown.
function attachTabView(t, url) {
  const { id, tab, setBadge } = t;
  const view = document.createElement('webview');
  // Memory-only session, unless extensions are on (see extensions.js)
  view.setAttribute('partition', guestPartition);
  view.setAttribute('preload', new URL('guest-preload.js', location.href).href); // login autofill
  view.setAttribute('allowpopups', '');
  t.view = view;
  const extra = t.extra; // from a link or form that opens in a new tab
  if (extra?.referrer) view.setAttribute('httpreferrer', extra.referrer);
  if (extra?.form) view.addEventListener('dom-ready', () => window.sultan.sendForm(extra.form, view.getWebContentsId()), { once: true });
  view.src = extra?.form ? 'about:blank' : url;

  view.addEventListener('media-started-playing', () => { watchAudioOutputs(); holdUnseen(t); t.playing = true; updateTabAudio(t); if (t.id === activeId) updateSoundHint(true); });
  view.addEventListener('media-paused', async () => {
    let still = false;
    try { still = await view.executeJavaScript(`[...document.querySelectorAll('video, audio')].some((m) => !m.paused)`); } catch { /* gone */ }
    t.playing = !!still; updateTabAudio(t); updateSoundHint();
  });
  view.addEventListener('did-start-navigation', (e) => { if (e.isMainFrame && !e.isInPlace) { if (activeId === id) closeSiteInfo(); t.playing = false; updateTabAudio(t); } });

  const titleEl = tab.querySelector('.title');
  const favEl = tab.querySelector('.fav');

  // Tab icon: fetched by the main process through the private session
  view.addEventListener('page-favicon-updated', async (e) => {
    const url = (e.favicons || []).find((u) => /^(https?:|data:image\/)/.test(u)), site = safeUrl(view).split('/')[2];
    if (!url || url.length > 300000) return;
    const data = url.startsWith('data:') ? url : await window.sultan.favicon(url);
    if (data && safeUrl(view).split('/')[2] === site) { favEl.src = data; favEl.hidden = false; }
  });
  favEl.onerror = () => { favEl.hidden = true; }; // sites that answer with a page instead of an icon: the letter stays
  view.addEventListener('render-process-gone', () => {
    t.hung = false; if (activeId === id) updateHangBar();
    if (t.reloadAfterEnd) { // you chose "Reload page" on a frozen tab
      const back = t.reloadAfterEnd; t.reloadAfterEnd = null;
      setTimeout(() => go(view, back), 150);
      return;
    }
    if (activeId === id) sound('error');
    const page = new URL('error.html', location.href);
    page.search = new URLSearchParams({ c: 1001, d: 'The page crashed', u: t.sleeping ? t.sleepUrl : safeUrl(view), ...errorTheme() }).toString();
    go(view, page.href);
  });
  view.addEventListener('found-in-page', (e) => { pageFind.result(t, e.result); });

  view.addEventListener('page-title-updated', (e) => {
    if (t.sleeping) return;
    t.title = e.title || T('New tab');
    titleEl.textContent = t.title;
    if (t.id === activeId) updateSoundHint();
    const source = miniSources.find(item => item.view === view);
    if (source) { source.title = t.title; drawMini(); }
    setBadge();
    const h = history.find((x) => x.url === safeUrl(view));
    if (h) { h.title = t.title; keepHistorySoon(); }
  });
  view.addEventListener('did-start-loading', () => tab.classList.add('loading'));
  // A page that closes itself (after a payment, a sign-in) takes its tab along; without this a dead tab stayed behind
  view.addEventListener('close', () => { setTimeout(() => { if (tabs.includes(t) && t.view === view) closeTab(id); }, 0); });
  // A server that answers with an error and nothing else would leave a blank page without a word
  view.addEventListener('did-finish-load', async () => {
    const code = t.httpError, url = safeUrl(view);
    if (!code || !/^https?:/.test(url)) return;
    t.httpError = 0;
    let blank = false;
    try { blank = await view.executeJavaScript('!!document.body && !document.body.childNodes.length'); } catch { return; }
    if (!blank || safeUrl(view) !== url) return;
    const page = new URL('error.html', location.href);
    page.search = new URLSearchParams({ c: 0, d: 'HTTP ' + code, u: url, ...errorTheme() }).toString();
    go(view, page.href);
  });
  view.addEventListener('did-stop-loading', () => { tab.classList.remove('loading'); if (activeId === id) updateNav(); });
  view.addEventListener('did-fail-load', async (e) => {
    if (!e.isMainFrame || e.errorCode === -3) return; // -3 = cancelled (e.g. a download or a newer click)
    let code = e.errorCode;
    // -20 = blocked: was it a whole ad page that Sultan stopped?
    if (code === -20) { try { code = await window.sultan.adblockWhy(view.getWebContentsId(), e.validatedURL) || code; } catch { /* keep -20 */ } }
    // A page opened over https because it was asked for with http: does the site have https at all?
    let http = '';
    if (code <= -100 && code > -600 && /^https:/i.test(e.validatedURL)) { try { http = await window.sultan.httpsFallback(view.getWebContentsId(), e.validatedURL); } catch { /* none */ } }
    if (http) code = 3001;
    if (activeId === id) sound('error');
    const page = new URL('error.html', location.href);
    page.search = new URLSearchParams({ c: code, d: code > 2000 ? '' : e.errorDescription, u: http || e.validatedURL, ...errorTheme() }).toString();
    go(view, page.href);
  });
  view.addEventListener('ipc-message', (e) => handleGuestMessage(view, e));
  view.addEventListener('update-target-url', (e) => { if (id === activeId || splitPair?.includes(id)) showLinkHint(e.url); });
  view.addEventListener('focus', () => { if (splitPair && splitPair.includes(id) && activeId !== id) activate(id); });
  view.addEventListener('dom-ready', () => {
    if (activeId === id) reportActiveTab();
    if (isLocalStart(view)) sendStartList(view, { initial: true, closed: recentList(), dials: dialLinks() });
    // A replacement guest must receive its mute state even on a same-tab reload.
    t.appliedMute = undefined;
    applyAudio();
    injectCap(view);
    applyVideoPref(view);
  });
  view.addEventListener('did-navigate', (e) => {
    t.httpError = e.httpResponseCode >= 400 ? e.httpResponseCode : 0;
    if (activeId === id) pageFind.close(false);
    if (mutedSites.size) applyAudio();
    t.previewData = null;
    if (previewFor === t) hidePreview();
    if (activeId === id) closeSiteInfo();
    t.pageLang = ''; t.translated = '';
    if (t.theater) setTheaterChrome(t, false); // a new page starts without theater mode
    if (t.pinned) savePins(); // a pinned tab remembers where it is
    remember(safeUrl(view), t.title);
    if (activeId === id) { showUrl(safeUrl(view)); updateShield(); updateNav(); }
    // A new site: drop the old site's icon until the new one arrives (some sites have none)
    let navHost = ''; try { const u = new URL(safeUrl(view)); if (/^https?:$/.test(u.protocol)) navHost = u.hostname; } catch { /* not a web page */ }
    if (!navHost || navHost !== t.iconHost) favEl.hidden = true;
    t.iconHost = navHost;
    setBadge();
    injectCap(view);
  });
  view.addEventListener('did-navigate-in-page', () => { if (activeId === id) { showUrl(safeUrl(view)); updateNav(); } });

  viewsEl.appendChild(view);
}

function remember(url, title) {
  if (!/^https?:/.test(url)) return;
  const i = history.findIndex((x) => x.url === url);
  if (i !== -1) history.splice(i, 1);
  history.unshift({ url, title: title && title !== 'New tab' && title !== T('New tab') ? title : '', at: Date.now() });
  if (history.length > 2000) history.pop();
  keepHistorySoon();
}

const SLEEP_PAGE = new URL('sleep.html', location.href).href;

// Hot-tab killer: an inactive tab is unloaded to free memory, and reloads when you click it
function sleepTab(t) {
  if (t.sleeping || t.id === activeId || (splitPair && splitPair.includes(t.id) && splitPair.includes(activeId))) return false;
  const url = safeUrl(t.view);
  if (!/^https?:/.test(url)) return false;
  t.sleeping = true;
  t.sleepUrl = url;
  t.previewData = null;
  t.tab.classList.add('sleeping');
  go(t.view, SLEEP_PAGE);
  return true;
}
function wakeTab(t) {
  if (!t.sleeping) return;
  t.sleeping = false;
  t.tab.classList.remove('sleeping');
  if (!t.view) attachTabView(t, t.sleepUrl);
  else go(t.view, t.sleepUrl);
}

// Speaker on the tab: sound on, or crossed out for muted tabs
function updateTabAudio(t) {
  const btn = t.tab.querySelector('.audio');
  if (!btn) return;
  const hide = !t.playing && !t.tabMuted;
  // Keep keyboard focus on this tab without activating a background page.
  if (hide && document.activeElement === btn) t.tab.querySelector('.tab-select').focus();
  btn.hidden = hide;
  const silent = tabSilent(t);
  const label = T(t.tabMuted ? 'Unmute tab' : 'Mute tab');
  btn.classList.toggle('silent', silent);
  btn.setAttribute('aria-label', label);
  btn.title = label + (silent && t.playing ? ' · ' + T('Playing muted') : '');
}

// A close may select a survivor or open a replacement. Report the initiating
// action once, after synchronous tab changes, without exposing page titles.
const tabStatus = document.getElementById('tab-status');
let pendingTabAction = '';
function announceTab(action) {
  if (!interfaceReady || mode !== 'real' || bossOn || focusLost || document.hidden) return;
  if (pendingTabAction) {
    if (action === 'Close tab') pendingTabAction = action;
    return;
  }
  pendingTabAction = action;
  queueMicrotask(() => {
    const label = pendingTabAction;
    pendingTabAction = '';
    if (bossOn || focusLost || document.hidden || document.body.classList.contains('covered')) return;
    const visible = tabs.filter(inWs);
    const index = visible.indexOf(current());
    if (index < 0) return;
    const number = new Intl.NumberFormat(SULTAN_LANG);
    tabStatus.textContent = T(label) + ' · ' + number.format(index + 1) + ' / ' + number.format(visible.length);
  });
}

// Where a link leads, at the bottom left while the mouse is on it
const linkHint = document.getElementById('link-hint');
let linkHintTimer = null;
function showLinkHint(url) {
  clearTimeout(linkHintTimer);
  const text = /^(javascript|file):/i.test(url) ? '' : readable(url);
  if (text) { linkHint.textContent = text.length > 300 ? text.slice(0, 300) + '\u2026' : text; linkHint.classList.add('on'); }
  else linkHintTimer = setTimeout(() => linkHint.classList.remove('on'), 140);
}
function activate(id) {
  linkHint.classList.remove('on');
  if (activeId !== id) announceTab('Switch to tab');
  if (activeId !== id) closeSiteInfo();
  { const target = tabs.find((x) => x.id === id); if (target && !target.pinned && (target.ws || 0) !== currentWs) { currentWs = target.ws || 0; applyWsVisibility(); drawWorkspaces(); } }
  if (typeof hidePreview === 'function') hidePreview();
  if (activeId !== id) pageFind.close(false);
  if (activeId !== id) pageSnapshot.cancel();
  if (activeId !== id && (document.getElementById('page-translate-target') || document.getElementById('page-qr'))) closeModal();
  activeId = id;
  const selectedGroup = current()?.group;
  if (selectedGroup && interfaceReady) selectedGroup.folded = false;
  if (selectedGroup || groupLabels.size) refreshGroups();
  queueMicrotask(() => { try { showPermbar(); } catch { /* starting up */ } });
  const pair = splitPair && splitPair.includes(id) ? splitPair : null; // split screen: both tabs of the pair are shown
  document.getElementById('views').classList.toggle('split', !!pair);
  for (const t of tabs) {
    const on = t.id === id;
    const shown = on || (pair && pair.includes(t.id));
    if (shown) { t.lastActive = Date.now(); wakeTab(t); }
    t.tab.classList.toggle('active', on);
    t.tab.querySelector('.tab-select').setAttribute('aria-pressed', String(on));
    if (!t.view) continue;
    t.view.classList.toggle('active', !!shown);
    t.view.classList.toggle('split-left', !!pair && t.id === pair[0]);
    t.view.classList.toggle('split-right', !!pair && t.id === pair[1]);
    t.view.classList.toggle('split-focus', !!pair && on);
    t.tab.classList.toggle('split', !!splitPair && splitPair.includes(t.id));
    if (on) showUrl(safeUrl(t.view));
  }
  applyAudio();
  updateNav();
  updateShield();
  if (typeof refreshIslands === 'function') refreshIslands();
  current()?.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (typeof setTheaterChrome === 'function') setTheaterChrome(null);
  if (typeof updateHangBar === 'function') updateHangBar();
  reportActiveTab();
}

/* ---------- Chrome extensions ---------- */
const guestId = (t) => { try { return t.view.getWebContentsId(); } catch { return 0; } }; // 0 until its page exists
function reportActiveTab() { const id = extensionsOn && current() ? guestId(current()) : 0; if (id) window.sultan.extActive(id); }
// Called by the main process (extensions.js) when an extension asks about tabs
function extensionTabs() {
  return tabs.map((t, index) => ({ t, index, wc: guestId(t) })).filter((x) => x.wc).map(({ t, index, wc }) => ({
    wc, index, active: t.id === activeId, pinned: !!t.pinned, audible: !!t.playing, muted: !!t.tabMuted, loading: t.tab.classList.contains('loading'), url: safeUrl(t.view), title: t.title }));
}
function extensionTab(wc, action) {
  const t = tabs.find((x) => guestId(x) === wc);
  if (t) { if (action === 'close') closeTab(t.id); else activate(t.id); }
}
function drawExtensionButtons(list) {
  const box = document.getElementById('ext-buttons');
  box.hidden = !list.length;
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.ext : '';
  box.replaceChildren(...list.map((x) => {
    const b = el('button', { className: 'nav-btn', title: x.title, disabled: !x.enabled, translate: false });
    b.dataset.ext = x.id;
    b.append(x.icon ? el('img', { src: x.icon, alt: '' }) : el('span', { textContent: x.name.slice(0, 1) }));
    if (x.badge) { const n = el('span', { className: 'badge', textContent: x.badge }); if (x.color) n.style.background = x.color; b.append(n); }
    b.addEventListener('click', () => { const at = b.getBoundingClientRect(); window.sultan.extPress(x.id, { right: at.right, bottom: at.bottom }); });
    return b;
  }));
  if (focused) box.querySelector('[data-ext="' + focused + '"]')?.focus();
}
window.sultan.onExtActions(drawExtensionButtons);
function renderExtensions(body) {
  body.append(el('div', { className: 'section-title', textContent: 'Extensions' }));
  const box = el('input', { type: 'checkbox', className: 'sw', checked: !!settings.extensions });
  wireSwitch(box, 'extensions', 'Chrome extensions');
  const restart = el('button', { className: 'btn small', textContent: 'Restart now', hidden: !!settings.extensions === extensionsOn });
  box.addEventListener('change', () => { restart.hidden = box.checked === extensionsOn; });
  restart.addEventListener('click', () => window.sultan.restart());
  body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Chrome extensions', el('div', { className: 'hint', textContent: 'While this is on, website data is on your disk instead of only in memory. It is erased when Sultan locks, and the last traces at the next start. What an extension saves for itself stays on this PC. Takes effect after a restart.' })), restart, box));
  if (!extensionsOn) return;
  const rows = el('div'), note = el('div', { className: 'hint', role: 'status' });
  const draw = (list) => rows.replaceChildren(...list.map((x) => {
    const act = (text, action) => { const b = el('button', { className: 'btn ghost small', textContent: text }); b.addEventListener('click', async () => draw(await window.sultan.extSet(x.dir, action))); return b; };
    const sites = x.reach === 'all' ? el('div', { className: 'hint', textContent: 'Can read and change every website' }) : el('div', { className: 'hint', translate: false, textContent: x.reach.slice(0, 6).join(', ') });
    return el('div', { className: 'row ext-row' }, x.icon ? el('img', { src: x.icon, alt: '' }) : '', el('div', { className: 'label' }, el('span', { translate: false, textContent: x.name + ' ' + x.version }), sites),
      ...(x.options ? [act('Options', 'options')] : []), act(x.on ? 'Turn off' : 'Turn on', x.on ? 'off' : 'on'), act('Remove', 'remove'));
  }));
  const add = el('button', { className: 'btn', textContent: 'Add extension\u2026' });
  add.addEventListener('click', async () => {
    add.disabled = true;
    const res = await window.sultan.extInstall();
    add.disabled = false;
    note.textContent = res.ok || res.cancelled ? '' : res.error;
    if (res.ok) draw(res.list);
  });
  window.sultan.extList().then(draw);
  body.append(rows, el('div', { className: 'row' }, el('div', { className: 'label' }, el('div', { className: 'hint', textContent: 'Choose the .zip or .crx file from the extension maker\u2019s own download page. Adding a newer file updates an extension. Not every Chrome extension works in Sultan.' })), add), note);
}

function safeUrl(view) {
  if (!view) return '';
  try { return view.getURL(); } catch { return ''; }
}

// What an error page stands in for: { url, code }
function failedPage(url) {
  if (!/\/error\.html\?/.test(url)) return null;
  try { const p = new URL(url).searchParams; return { url: p.get('u') || '', code: Number(p.get('c')) }; } catch { return null; }
}
// The address a tab is about, also while it sleeps or shows an error page, so an outage never loses a tab
function tabUrl(t) {
  const url = t.sleeping ? t.sleepUrl : safeUrl(t.view) || t.view?.src || ''; // src: nothing has arrived yet
  return failedPage(url)?.url || url;
}
async function reloadView(view) {
  let form = false; try { form = await window.sultan.formReload(view.getWebContentsId()); } catch { /* no page yet */ }
  if (form || !view.isConnected) return;
  const failed = failedPage(safeUrl(view));
  if (!safeUrl(view)) go(view, view.src); // stopped before anything arrived
  else if (failed && failed.code < 2000 && /^https?:/i.test(failed.url)) go(view, failed.url); // try the site again, not the error page
  else view.reload();
}
// Back online: pages that failed for want of a connection try again by themselves
window.addEventListener('online', () => {
  for (const view of [...tabs.filter((t) => !t.sleeping).map((t) => t.view), ...panelViews.values()]) if ([-7, -21, -101, -105, -106, -109, -118, -137].includes(failedPage(safeUrl(view))?.code)) reloadView(view);
});

// Addresses with letters outside English are readable: /wiki/Köln, not /wiki/K%C3%B6ln. Letters only, so nothing invisible
// or misleading appears; copying the whole address gives the exact one, which works everywhere.
const readable = (url) => url.replace(/(?:%[89a-f][0-9a-f])+/gi, (m) => { try { const s = decodeURIComponent(m); return /^[\p{L}\p{M}\p{N}]+$/u.test(s) ? s : m; } catch { return m; } });
urlEl.addEventListener('copy', (e) => {
  const exact = urlEl.dataset.exact || '';
  if (urlEl.dataset.edited === '1' || !exact || urlEl.selectionStart !== 0 || urlEl.selectionEnd !== urlEl.value.length || urlEl.value !== readable(exact)) return;
  e.preventDefault(); e.clipboardData.setData('text/plain', exact);
});
// Writes the page address into the address bar, without trampling on what you're typing
function showUrl(url) {
  let text = url;
  if (/\/start(-decoy)?\.html(#.*)?$/.test(url)) text = '';
  else if (/\/error\.html(\?|$)/.test(url)) {
    try { text = new URL(url).searchParams.get('u') || ''; } catch { text = ''; }
  }
  const focused = document.activeElement === urlEl;
  if (focused && urlEl.dataset.edited === '1') return; // you're typing: leave it alone
  urlEl.dataset.exact = text;
  text = readable(text);
  const allSelected = focused && urlEl.value.length > 0 && urlEl.selectionStart === 0 && urlEl.selectionEnd === urlEl.value.length;
  if (urlEl.value !== text) urlEl.value = text;
  updateTranslateBtn();
  if ((allSelected || (focused && urlEl.dataset.fresh === '1')) && text) urlEl.select(); // keep "type to replace" working while a page loads
}

/* ---------- tab islands (like Opera GX): a page and the tabs opened from its links share a coloured line ---------- */
const collapsedIslands = new Set(); // ids of island roots folded into one tab
function islandOf(t) {
  if (t.group) return null;
  const byId = new Map(tabs.map((x) => [x.id, x]));
  const rootOf = (x) => { let r = x, n = 0; while (r.openedBy && byId.has(r.openedBy) && n++ < 20) r = byId.get(r.openedBy); return r; };
  const root = rootOf(t);
  const members = tabs.filter((x) => rootOf(x) === root && !x.pinned && !x.group);
  return members.length >= 2 ? { root, members } : null;
}
function refreshIslands() {
  updateStrip();
  refreshGroups();
  const byId = new Map(tabs.map((t) => [t.id, t]));
  const rootOf = (t) => { let r = t, n = 0; while (r.openedBy && byId.has(r.openedBy) && n++ < 20) r = byId.get(r.openedBy); return r; };
  const byElement = new Map(tabs.map(t => [t.tab, t]));
  const order = [...tabsEl.children].map(el => byElement.get(el)).filter(Boolean);
  let i = 0;
  while (i < order.length) {
    const root = rootOf(order[i]);
    let j = i + 1;
    while (j < order.length && !order[i].group && !order[j].group && !order[j].pinned && rootOf(order[j]) === root) j++;
    const island = j - i >= 2 && !order[i].pinned;
    const folded = island && collapsedIslands.has(root.id);
    for (let k = i; k < j; k++) {
      const el = order[k].tab;
      el.classList.toggle('island-hidden', folded && order[k] !== root && order[k].id !== activeId);
      const badge = el.querySelector('.isl-count');
      if (folded && order[k] === root) {
        const n = j - i - 1;
        const expand = badge || document.createElement('button');
        expand.className = 'isl-count';
        expand.textContent = '+' + n;
        expand.setAttribute('aria-label', T('Unfold tab island') + ' (+' + n + ')');
        if (!badge) el.querySelector('.title').after(expand);
      } else if (badge) badge.remove();
      el.classList.toggle('island', island);
      el.classList.toggle('island-start', island && k === i);
      el.classList.toggle('island-end', island && k === j - 1);
      if (island) el.style.setProperty('--isl', String((root.id * 137 + 20) % 360));
      else el.style.removeProperty('--isl');
    }
    i = j;
  }
}
new MutationObserver(() => refreshIslands()).observe(tabsEl, { childList: true });
tabsEl.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.isl-count'); if (!b) return; const t = tabs.find((x) => x.tab.contains(b)); if (t) { collapsedIslands.delete(t.id); refreshIslands(); } });

/* ---------- workspaces (like Opera GX's): separate sets of tabs, switched from the top of the sidebar ---------- */
var workspaces = [];   // [{ id, name }]; workspace 0 is the main one and always there ("var": used before this line runs)
var currentWs = 0;
function inWs(t) { return t.pinned || (t.ws || 0) === currentWs; }
function applyWsVisibility() {
  for (const t of tabs) t.tab.classList.toggle('ws-hidden', !inWs(t));
  if (typeof refreshIslands === 'function') refreshIslands();
}
function wsName(id) { return id === 0 ? 'Main' : ((workspaces.find((w) => w.id === id) || {}).name || 'Workspace'); }
function drawWorkspaces() {
  const box = document.getElementById('workspaces');
  if (!box) return;
  box.replaceChildren();
  if (mode !== 'real' || !workspaces.length) { box.hidden = true; return; }
  box.hidden = false;
  for (const w of [{ id: 0, name: 'Main' }, ...workspaces]) {
    const b = el('button', { className: 'ws-btn' + (w.id === currentWs ? ' active' : ''), title: w.name + ' (workspace)', textContent: (w.name.trim()[0] || '?').toUpperCase() });
    b.setAttribute('aria-label', (w.id ? w.name : T('Main')) + T(' (workspace)'));
    b.setAttribute('aria-pressed', String(w.id === currentWs));
    b.style.setProperty('--h', String((w.id * 137 + 340) % 360));
    const count = tabs.filter((t) => !t.pinned && (t.ws || 0) === w.id).length;
    if (count && w.id !== currentWs) b.append(el('i', { className: 'ws-count', textContent: String(count) }));
    b.addEventListener('click', () => {
      switchWorkspace(w.id);
      box.querySelector('.active')?.focus();
    });
    box.append(b);
  }
}
function switchWorkspace(id) {
  if (id !== 0 && !workspaces.some((w) => w.id === id)) return;
  if (id === currentWs) return;
  currentWs = id;
  applyWsVisibility();
  const here = tabs.filter((t) => !t.pinned && (t.ws || 0) === id).sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0));
  if (here.length) activate(here[0].id); else newTab();
  drawWorkspaces();
  toast(wsName(id));
}
function saveWorkspaces() { window.sultan.workspacesSet(workspaces).catch(() => {}); }
function addWorkspace(name) {
  const n = String(name || '').trim().slice(0, 30);
  if (!n) return false;
  if (workspaces.length >= 7) { toast('Up to 8 workspaces'); return false; }
  const id = Math.max(0, ...workspaces.map((w) => w.id)) + 1;
  workspaces.push({ id, name: n });
  saveWorkspaces(); drawWorkspaces();
  if (!sideSetup.hidden) drawSideSetup();
  return true;
}
function removeWorkspace(id) {
  // its tabs move to the main workspace, nothing is closed
  for (const t of tabs) if ((t.ws || 0) === id) t.ws = 0;
  // Closed tabs and groups also move to Main before the ID can be reused.
  for (const entry of closedTabs) if (entry.ws === id) entry.ws = 0;
  workspaces = workspaces.filter((w) => w.id !== id);
  if (currentWs === id) { currentWs = 0; applyWsVisibility(); const t = tabs.find((x) => inWs(x)); if (t) activate(t.id); }
  applyWsVisibility();
  saveWorkspaces(); drawWorkspaces();
  if (!sideSetup.hidden) drawSideSetup();
}
// keep the counts on the workspace buttons current
new MutationObserver(() => { if (workspaces.length) drawWorkspaces(); }).observe(document.getElementById('tabs'), { childList: true });

/* ---------- split screen: two tabs side by side (like Opera's split screen) ---------- */
var splitPair = null; // [left tab id, right tab id] (var: read by functions that can run before this line)
function startSplit(t) {
  // the tab you right-clicked goes beside the one you're on (or beside the last one you used)
  let base = current();
  if (!base || base === t) base = tabs.filter((x) => x !== t).sort((a, b) => b.lastActive - a.lastActive)[0];
  if (!base) return;
  splitPair = [base.id, t.id];
  setSplitWidth(50);
  activate(base.id);
  toast('Split screen: click a side to use it. Right-click a tab > Exit split screen to go back.');
}
function endSplit() {
  if (!splitPair) return;
  splitPair = null;
  activate(activeId);
}
function setSplitWidth(percent) {
  const size = Math.round(Math.max(20, Math.min(80, percent)));
  viewsEl.style.setProperty('--split', size + '%');
  viewsEl.querySelector('.split-bar').setAttribute('aria-valuenow', String(size));
}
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

// Remove the real view and tab immediately. Only an inert visual copy fades.
function fadeTab(tab) {
  if (document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const rect = tab.getBoundingClientRect();
  if (!rect.width || rect.right <= 0 || rect.left >= innerWidth) return;
  const copy = tab.cloneNode(true);
  copy.querySelector('.title').removeAttribute('id');
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.classList.remove('arriving', 'loading');
  copy.classList.add('departing');
  Object.assign(copy.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px' });
  const remove = () => copy.remove();
  copy.addEventListener('animationend', remove, { once: true });
  copy.addEventListener('animationcancel', remove, { once: true });
  document.body.append(copy);
  setTimeout(remove, 230);
}

function rememberClosed(entries) {
  if (!entries.length) return;
  // Retain ten individual entries, or the whole latest batch if it is bigger.
  closedTabs.splice(0, Math.max(0, closedTabs.length + entries.length - 10));
  closedTabs.push(...entries);
  updateStartLists({ closed: recentList() });
}

function closeTab(id, batch = null) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i === -1) return;
  if (activeId === id) { pageFind.close(false); pageSnapshot.cancel(); if (document.getElementById('page-qr')) closeModal(); }
  announceTab('Close tab');
  if (!batch) sound('closeTab');
  const [t] = tabs.splice(i, 1);
  for (const x of tabs) if (x.openedBy === t.id) x.openedBy = t.openedBy; // its link tabs now belong to the page it came from
  scheduleTabSearchRefresh();
  if (previewFor === t) hidePreview();
  if (splitPair && splitPair.includes(id)) { const other = splitPair.find((x) => x !== id); splitPair = null; if (activeId === id) { activeId = other; } setTimeout(() => activate(activeId), 0); }
  const lastUrl = tabUrl(t);
  if (/^https?:/.test(lastUrl)) {
    const entry = { id: t.id, url: lastUrl, title: t.title || lastUrl, ws: t.pinned ? currentWs : t.ws };
    if (batch) batch.push(entry);
    else rememberClosed([entry]);
  }
  // a site still asking for the camera etc. gets "no" once its tab is gone (nothing is remembered)
  let wcGone = -1; try { if (t.view) wcGone = t.view.getWebContentsId(); } catch { /* never loaded */ }
  for (let k = askQueue.length - 1; k >= 0; k--) if (askQueue[k].kind === 'talk' && askQueue[k].wcId === wcGone) window.sultan.askAnswer(askQueue.splice(k, 1)[0].id, null);
  for (let k = permQueue.length - 1; k >= 0; k--) if (permQueue[k].wcId === wcGone) { window.sultan.permAnswer(permQueue[k].id, false, false); permQueue.splice(k, 1); }
  const restoreFocus = t.tab.contains(document.activeElement);
  tabObserver.unobserve(t.tab);
  t.view?.remove();
  if (!batch) fadeTab(t.tab);
  t.tab.remove();
  // A background close does not activate a survivor, so refresh its island here.
  if (activeId !== id && !batch) refreshIslands();
  if (tabs.length === 0) { newTab(START_PAGE, { quiet: true }); return; }
  if (activeId === id) {
    // the next tab in the same workspace (pinned tabs show in every workspace)
    const here = tabs.filter((x) => inWs(x));
    if (!here.length) { newTab(START_PAGE, { quiet: true }); return; }
    const before = tabs.slice(0, i).filter((x) => inWs(x)).pop();
    activate((before || here[0]).id);
  }
  if (restoreFocus) current()?.tab.querySelector('.tab-select').focus();
}

const closedTabs = []; // in memory only; gone when you lock
const reopenGroupLabel = entry => T('Reopen group') + ' (' + entry.members.length + ')';
function clearRecentlyClosed() {
  closedTabs.length = 0;
  if (!tabSearch.hidden) closeTabSearch();
  updateStartLists({ closed: [] });
}

function reopenClosed(id) {
  const index = closedTabs.findIndex(c => c.id === id);
  if (index < 0) return;
  const [entry] = closedTabs.splice(index, 1);
  updateStartLists({ closed: recentList() });
  const ws = workspaces.some(w => w.id === entry.ws) ? entry.ws : 0;
  if (!entry.members) return newTab(entry.url, { ws });

  // Allocate a fresh group identity in case its old id has since been reused.
  const group = { id: 1 + Math.max(0, ...tabs.map(t => t.group?.id || 0)),
    name: entry.title, color: entry.color, folded: false };
  const restored = entry.members.map(m => {
    const t = newTab(m.url || START_PAGE, { ws, restored: m, quiet: true, tabMuted: m.tabMuted });
    t.group = group;
    return t;
  });
  activate(restored[entry.selected].id);
}
// The recently closed list never goes into a URL, history or a settings record.
function recentList() {
  return closedTabs.slice(-5).reverse().map(entry => ({
    id: entry.id, title: String(entry.title).slice(0, 100),
    host: entry.members ? reopenGroupLabel(entry) : hostOf(entry.url),
  }));
}
function sendStartList(view, detail) {
  if (!isLocalStart(view)) return;
  try { view.send('start-list', detail)?.catch(() => {}); } catch { /* navigating */ }
}
function updateStartLists(detail) {
  for (const { view } of tabs) sendStartList(view, detail);
}

// Build the native menu from a workspace snapshot. Keep URLs in the renderer.
// Recheck the plan when the asynchronous menu resolves, before closing any tab.
function tabClosePlan(anchor) {
  const local = tabs.filter(inWs).map(t => ({ t, url: tabUrl(t) }));
  const pivot = local.findIndex(row => row.t === anchor);
  const group = anchor.group ? local.filter(row => !row.t.pinned && row.t.group === anchor.group) : [];
  const restorable = group.every(({ url }) => /^https?:\/\//i.test(url) ||
    url.split('#')[0] === localStartURL || url === START_PAGE);
  const loose = row => !row.t.pinned && row.t !== anchor;
  const keep = new Map();
  const priority = t => t.pinned || t.playing || splitPair?.includes(t.id) ? 4 :
    t.id === activeId ? 3 : t === anchor ? 2 : 1;
  for (const { t, url } of local) {
    if (!/^https?:\/\//i.test(url)) continue;
    if (!keep.has(url) || priority(t) > priority(keep.get(url))) keep.set(url, t);
  }
  return {
    activeId,
    'close-group': restorable ? group : [],
    'close-left': local.slice(0, pivot).filter(loose),
    'close-right': local.slice(pivot + 1).filter(loose),
    'close-others': local.filter(loose),
    'close-duplicates': local.filter(({ t, url }) => keep.has(url) && keep.get(url) !== t &&
      t.id !== activeId && priority(t) < 4),
  };
}

function closeRelated(t, action, original) {
  // A tab switch can leave the same rows but change which page the user is viewing.
  if (original && original.activeId !== activeId) return;
  const rows = tabClosePlan(t)[action];
  const before = original?.[action];
  if (!rows.length || (before && (before.length !== rows.length ||
      rows.some(({ t, url }, i) => t !== before[i].t || url !== before[i].url)))) return;
  // Switch once to a survivor. Closing a range must not wake each sleeping
  // neighbour on the way, or redirect focus into a different workspace.
  const closingGroup = action === 'close-group';
  const selected = rows.findIndex(row => row.t.id === activeId);
  let groupEntry;
  if (closingGroup) {
    // Never retain a local start page hash or a guest reference. Each member
    // needs just a web address (empty means Home), title and mute choice.
    groupEntry = {
      id: t.id, title: t.group.name, color: t.group.color, ws: currentWs, url: '',
      selected: Math.max(0, selected),
      members: rows.map(({ t, url }) => ({
        url: /^https?:\/\//i.test(url) ? url : '', title: t.title, tabMuted: !!t.tabMuted,
      })),
    };
  }
  if (selected >= 0) {
    const next = closingGroup ? tabs.find(x => inWs(x) && x.group !== t.group) : t;
    if (next) activate(next.id);
    else newTab(START_PAGE, { quiet: true });
  }
  const batch = [];
  sound('closeTab');
  for (const row of rows) closeTab(row.t.id, batch);
  refreshIslands();
  rememberClosed(groupEntry ? [groupEntry] : batch);
}

function tabAction(t, action, plan) {
  if (!action || !tabs.includes(t) || !inWs(t)) return;
  if (['close-group', 'close-left', 'close-right', 'close-others', 'close-duplicates'].includes(action))
    return closeRelated(t, action, plan);
  if (action.startsWith('group-')) return groupAction(t, action);
  const url = tabUrl(t);
  if (action === 'reload') { if (t.sleeping) wakeTab(t); else reloadView(t.view); }
  else if (action === 'duplicate') {
    // Use the saved address without starting a sleeping source. Share only
    // normal link placement and the mute choice, never the source guest.
    newTab(/^https?:\/\//i.test(url) ? url : START_PAGE, { opener: t, tabMuted: t.tabMuted });
  }
  else if (action === 'later') { window.sultan.laterAdd({ title: t.title, url }).then((l) => { watchLater = l; refreshStartPage(); }); }
  else if (action === 'favorite') { window.sultan.vaultAdd({ title: t.title, url }).then((f) => { favorites = f; refreshStartPage(); toast('Added to favorites'); }); }
  else if (action === 'pin') setPinned(t, !t.pinned);
  else if (action === 'split') startSplit(t);
  else if (action === 'island-fold' || action === 'island-unfold') { const isl = islandOf(t); if (isl) { if (action === 'island-fold') collapsedIslands.add(isl.root.id); else collapsedIslands.delete(isl.root.id); refreshIslands(); } }
  else if (action === 'unsplit') endSplit();
  else if (action === 'sleep') sleepTab(t);
  else if (action === 'close') closeTab(t.id);
}

/* ---------- zoom ---------- */
const ZOOM_STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
// A preference read can finish after a click or a navigation. Never apply
// an old scale over a newer user choice on this guest.
const zoomChanges = new WeakMap();
function pageZoom(view) {
  try {
    const n = view.getZoomFactor();
    if (Number.isFinite(n) && n > 0) return n;
  } catch { /* not ready */ }
  return null;
}

function zoom(direction, t = current()) {
  const view = t?.view;
  const now = pageZoom(view);
  if (!now) return;
  let next = 1;
  if (direction > 0) next = ZOOM_STEPS.find(z => z > now + 0.001) ?? ZOOM_STEPS.at(-1);
  if (direction < 0) next = ZOOM_STEPS.findLast(z => z < now - 0.001) ?? ZOOM_STEPS[0];
  try { view.setZoomFactor(next); } catch { return; }
  zoomChanges.set(view, (zoomChanges.get(view) || 0) + 1);
  siteContext?.updateZoom?.(next);
  toast(T('Zoom ') + Math.round(next * 100) + '%');
  const host = hostOfTab(t);
  if (mode === 'real' && host && settings.rememberVideo !== false) {
    window.sultan.videoPrefSet(host, { zoom: next }).catch(() => toast(T('Could not save')));
  }
}

/* ---------- favorites shortcut (Ctrl+D) ---------- */
async function bookmarkPage() {
  const t = current();
  const url = t ? safeUrl(t.view) : '';
  if (!/^https?:/.test(url)) { toast('Open a web page first'); return; }
  favorites = await window.sultan.vaultAdd({ title: t.title, url });
  refreshStartPage();
  if (panelName === 'favs' && panelRedraw) panelRedraw();
  toast('Saved to favorites');
}

// After switching tabs the keyboard belongs to the page: arrows, space and typing work without a click first
function focusPage() {
  if (bossOn || !modalEl.hidden || document.querySelector('dialog[open]') || document.body.classList.contains('covered')) return;
  current()?.view?.focus();
}
function cycleTab(step) {
  const list = tabs.filter((t) => inWs(t));
  const i = list.findIndex((t) => t.id === activeId);
  if (i === -1 || !list.length) return;
  activate(list[(i + step + list.length) % list.length].id);
  focusPage();
}

const current = () => tabs.find((t) => t.id === activeId);

/* ====================== address bar + navigation ====================== */

function siteShortcut(text) {
  return mode === 'real' ? SultanSearch.shortcut(settings, text) : undefined;
}

// File names, not sites
const NOT_SITES = /^[^/?#]+\.(js|ts|jsx|tsx|json|html?|css|txt|pdf|exe|msi|dll|png|jpe?g|gif|webp|svg|docx?|xlsx?|pptx?|csv|xml|php|cpp|java|jar|mp3|mp4|mkv|rar|bat|ini|log)$/i;
function toUrl(input) {
  const text = input.trim();
  if (!text) return START_PAGE;
  const match = siteShortcut(text);
  if (match !== undefined) return match ? SultanSearch.url(match.provider, match.query) : null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^(about:blank$|view-source:https?:\/\/)/i.test(text)) return text;
  if (/^[a-z]:[\\/]/i.test(text)) return 'file:///' + encodeURI(text.replace(/\\/g, '/')).replace(/[#?]/g, encodeURIComponent); // a file on this PC
  const search = SultanSearch.url(engine(), text);
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[\da-f:]+\])(:\d+)?([/?#]|$)/i.test(text) || /^[\w-]+(:\d{2,5}(\/\S*)?|\/)$/.test(text)) return 'http://' + text; // also nas:5000 and router/
  if (/^[^\s@/]+@[^\s@/]+$/.test(text) || NOT_SITES.test(text)) return search;
  if (/^[^\s/?#:]+\.\p{L}{2,}(:\d+)?([/?#]|$)/u.test(text) && !/\s/.test(text)) return 'https://' + text;
  return search;
}

// The menu and palette only register this command. Clipboard access begins
// inside the user's action and the destination is confirmed before navigation.
function pasteTarget(value) {
  const text = value.trim();
  if (!text || text.length > 8192) return null;
  const hostPort = /^(?:localhost|[\w.-]+\.[a-z]{2,}):\d+(?:[/?#]|$)/i.test(text);
  if (!hostPort && /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\/\//i.test(text)) return null;
  try {
    const target = toUrl(text);
    const url = new URL(target);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    // A configured search may have query parameters after the user's terms.
    // Show the actual destination host, including for site-specific shortcuts.
    const provider = engine();
    const search = text.startsWith('@') || target === provider.q + encodeURIComponent(text) + (provider.suffix || '');
    return { href: url.href, host: url.host, search };
  } catch { return null; }
}

async function pasteAndGo() {
  const tab = current();
  if (mode !== 'real' || bossOn || !tab?.view) return;
  const field = el('input', { id: 'paste-target', type: 'text', className: 'field', dir: 'auto',
    autocomplete: 'off', spellcheck: false, ariaLabel: T('Address bar') });
  const submit = el('button', { type: 'submit', className: 'btn' });
  const cancel = el('button', { type: 'button', className: 'btn ghost', textContent: T('Cancel') });
  const status = el('div', { className: 'hint', role: 'status' });
  const form = el('form', {}, field, status, el('div', { className: 'row' }, cancel, submit));
  let edited = false;
  function refresh() {
    const dest = pasteTarget(field.value);
    submit.disabled = !dest;
    submit.textContent = dest?.search ? T('Search the web') : T('Open');
    status.textContent = dest ? dest.host : (field.value.trim() ? T('That doesn’t look like a web address.') : '');
    return dest;
  }
  const active = () => field.isConnected && mode === 'real' && !bossOn && current() === tab;
  field.oninput = () => { edited = true; refresh(); };
  form.onsubmit = e => {
    e.preventDefault();
    const dest = refresh();
    if (!dest || !active()) return;
    closeModal();
    hideSuggest();
    urlEl.dataset.edited = '0';
    go(tab.view, dest.href);
    tab.view.focus();
  };
  cancel.onclick = closeModal;
  openModal(T('Paste'), body => body.append(form));
  modalCleanup = () => { field.value = ''; };
  refresh();
  field.focus();
  try {
    const text = await navigator.clipboard.readText();
    if (!active() || edited) return;
    field.value = text.trim().replace(/\s+/gu, ' ');
    refresh();
    field.select();
  } catch {
    // Manual paste into the field still works when clipboard access is denied.
    if (active() && !edited) status.textContent = T('Paste') + ' (Ctrl+V)';
  }
}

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

function calculationRow(text) {
  const value = SultanMath.solve(text);
  if (value === undefined) return null;
  return { kind: 'math', label: value ?? T('Not available.'), detail: text.trim(), value };
}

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

function buildSuggestions(text) {
  const match = siteShortcut(text);
  if (match === null) return [];
  if (match) return [{ kind: 'search', label: match.query, detail: match.provider.name,
    url: SultanSearch.url(match.provider, match.query) }];
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const calculation = calculationRow(text);
  if (calculation) return [calculation];
  const target = toUrl(text);
  const primary = target.startsWith(engine().q)
    ? { kind: 'search', label: text.trim(), detail: engine().name, url: target }
    : { kind: 'go', label: target, detail: '', url: target };
  let canonical = target;
  try { canonical = new URL(target).href; } catch { /* still allow editing */ }

  // Sources are ordered by the preferred action for a duplicated URL. Keep
  // open tabs switchable and prefer saved links over a visit to the same page.
  const matches = new Map();
  function add(kind, title, raw, tabId) {
    if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw)) return;
    const name = typeof title === 'string' ? title : '';
    const label = name.toLowerCase();
    const address = raw.toLowerCase().replace(/^https?:\/\/(www\.)?/, '');
    if (!label.includes(q) && !address.includes(q) && !raw.toLowerCase().includes(q)) return;
    let url;
    try { url = new URL(raw); } catch { return; }
    if (url.username || url.password || url.href === canonical || dismissedSuggestions.has(url.href)) return;
    const rank = label === q || address === q ? 0 : label.startsWith(q) || address.startsWith(q) ? 1 : 2;
    const duplicate = matches.get(url.href);
    if (duplicate) {
      duplicate.rank = Math.min(duplicate.rank, rank);
      return;
    }
    matches.set(url.href, { kind, label: name || url.href, detail: name ? url.href : '', url: url.href, tabId, rank });
  }
  for (const t of tabs) {
    if (t.id !== activeId) add('tab', t.title, tabUrl(t), t.id);
  }
  for (const f of favorites) add('fav', f.title, f.url);
  for (const w of watchLater) add('later', w.title, w.url);
  if (settings.keepHistory !== false) {
    for (const h of history) add('hist', h.title, h.url);
  }
  // Stable ties retain tab order, bookmark order and newest-first history.
  const ranked = [...matches.values()].sort((a, b) => a.rank - b.rank);
  return [primary, ...ranked.slice(0, 7)];
}

const KIND_LABEL = { math: '', search: '', go: '', tab: 'Switch to tab', fav: 'Favorite', later: 'Watch later', hist: 'Visited' };

function drawSuggest() {
  urlEl.removeAttribute('aria-activedescendant');
  suggestEl.replaceChildren();
  suggestions.forEach((sg, i) => {
    const b = el('button', { type: 'button', className: 'sg' + (i === suggestSel ? ' sel' : ''), role: 'option' });
    b.id = 'sg-option-' + i;
    b.tabIndex = -1;
    b.setAttribute('aria-selected', String(i === suggestSel));
    if (i === suggestSel) urlEl.setAttribute('aria-activedescendant', b.id);
    b.innerHTML = ICONS[sg.kind];
    b.append(el('span', { className: 't', textContent: sg.label }), el('span', { className: 'u', textContent: sg.detail }), el('span', { className: 'k', textContent: KIND_LABEL[sg.kind] }));
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the address bar focused
    const saved = ['fav', 'hist', 'later'].includes(sg.kind);
    bindSavedLink(b, saved && sg.url, () => { hideSuggest(); urlEl.dataset.edited = '0'; openSuggestion(sg); });
    suggestEl.append(b);
  });
  suggestEl.hidden = suggestions.length === 0;
  urlEl.setAttribute('aria-expanded', String(!suggestEl.hidden));
}
function hideSuggest() { urlEl.removeAttribute('aria-activedescendant'); suggestions = []; suggestSel = -1; suggestEl.hidden = true; urlEl.setAttribute('aria-expanded', 'false'); }
function openSuggestion(sg) {
  if (sg.kind === 'math') {
    urlEl.focus();
    urlEl.dataset.edited = '1';
    if (sg.value === null) { toast('Not available.'); return; }
    urlEl.value = sg.value;
    urlEl.select();
    return;
  }
  if (sg.kind === 'tab' && tabs.some((t) => t.id === sg.tabId)) { activate(sg.tabId); focusPage(); return; }
  const t = current();
  if (t) { go(t.view, sg.url); t.view.focus(); }
}

urlEl.addEventListener('input', () => { suggestions = buildSuggestions(urlEl.value); suggestSel = suggestions.length ? 0 : -1; drawSuggest(); });
urlEl.addEventListener('keydown', (e) => {
  if (suggestEl.hidden) {
    // Esc puts the page's own address back and returns to the page
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); urlEl.dataset.edited = '0'; urlEl.blur(); showUrl(tabUrl(current())); focusPage(); }
    return;
  }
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

// Back and Forward look faint when there is nowhere to go; right-click lists the pages, middle-click opens one in a new tab
const navButtons = [[document.getElementById('btn-back'), -1, 'canGoBack'], [document.getElementById('btn-forward'), 1, 'canGoForward']];
function updateNav() {
  const view = current()?.view;
  for (const [button, , can] of navButtons) {
    let on = false;
    try { on = !!view && view[can](); } catch { /* the page isn't ready yet */ }
    button.classList.toggle('nowhere', !on);
    button.setAttribute('aria-disabled', String(!on));
  }
}
for (const [button, step] of navButtons) {
  const list = (open) => { const t = current(); try { if (t && !t.sleeping) window.sultan.navMenu(t.view.getWebContentsId(), step, open); } catch { /* not ready */ } };
  button.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); list(false); });
  button.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
  button.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); list(true); } });
}
document.getElementById('btn-back').addEventListener('click', () => { const t = current(); if (t && t.view.canGoBack()) move(t, () => t.view.goBack()); });
document.getElementById('btn-forward').addEventListener('click', () => { const t = current(); if (t && t.view.canGoForward()) move(t, () => t.view.goForward()); });
document.getElementById('btn-reload').addEventListener('click', () => { const t = current(); if (t && t.tab.classList.contains('loading') && !t.sleeping) t.view.stop(); else if (t) move(t, () => reloadView(t.view)); });
document.getElementById('btn-newtab').addEventListener('click', () => newTab());
// A link dropped on the tabs or the + opens in a new tab there
document.querySelector('.top').addEventListener('dragover', (e) => { if (mode === 'real' && e.dataTransfer.types.includes('text/uri-list')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
document.querySelector('.top').addEventListener('drop', (e) => {
  const url = e.dataTransfer.getData('text/uri-list').split(/\r?\n/).find((line) => /^https?:\/\//i.test(line));
  if (!url || bossOn) return;
  e.preventDefault();
  newTab(url, { opener: current(), background: true });
});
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

// Video tools run where the video really is: on the page itself, or inside an embedded player from another
// site (most video sites embed their player that way). Sultan asks every frame and uses the best one.
async function runInVideoFrame(code, opts) {
  const t = current();
  if (!t || t.sleeping) return null;
  const score = VIDEO_SCORE.replace('${FIND_VIDEO}', FIND_VIDEO);
  // Exit the existing floating player even when another frame is playing.
  const rank = opts?.pip ? 'document.pictureInPictureElement ? Number.MAX_SAFE_INTEGER : ' + score : score;
  try { return await window.sultan.videoRun(t.view.getWebContentsId(), rank, code, opts); } catch { return null; }
}
async function runInPage(code) {
  const r = await runInVideoFrame(code);
  if (r && r.found) { if (r.result) toast(r.result); return; }
  toast('No video found');
}

let speedRequest = 0;
async function changeSpeed(delta) {
  const request = ++speedRequest;
  const tab = current();
  const view = tab?.view;
  if (!view || bossOn || tab.sleeping) return;
  const response = await runInVideoFrame(`(() => {
    const v = ${FIND_VIDEO};
    if (!v) return null;
    v.playbackRate = Math.min(4, Math.max(0.25, +(v.playbackRate + (${delta < 0 ? -0.25 : 0.25})).toFixed(2)));
    return v.playbackRate;
  })()`);
  if (request !== speedRequest || bossOn || current() !== tab || tab.view !== view || tab.sleeping) return;
  const rate = Number(response?.result);
  if (!response?.found || !Number.isFinite(rate) || rate <= 0) return toast('No video found');
  const label = new Intl.NumberFormat(SULTAN_LANG, { maximumFractionDigits: 2 }).format(rate);
  toast(T('Speed ') + '\u2066' + label + '×\u2069 · ' + T('Slower (Alt+[)') + ' · ' + T('Faster (Alt+])'));
}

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
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== window.__sultanSheet);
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
  // as an adopted sheet: strict pages refuse a <style> of ours; the empty tag only marks that theater mode is on
  window.__sultanSheet = new CSSStyleSheet();
  window.__sultanSheet.replaceSync(
    '.__sultan_t{position:fixed!important;inset:0!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;transform:none!important;border:0!important;border-radius:0!important;z-index:2147483646!important;background:#000!important}' +
    '.__sultan_t video,.__sultan_tv{width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:contain!important;background:#000!important}' +
    // Ancestors that would trap or hide a full-window element (transforms, filters, stacking) are neutralised
    '.__sultan_ta{transform:none!important;filter:none!important;contain:none!important;perspective:none!important;will-change:auto!important;backdrop-filter:none!important;z-index:2147483646!important;clip-path:none!important;mask:none!important}' +
    'html,body{overflow:hidden!important}');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, window.__sultanSheet];
  document.documentElement.appendChild(st);
  box.classList.add('__sultan_t');
  for (let up = box.parentElement; up && up !== document.documentElement; up = up.parentElement) up.classList.add('__sultan_ta');
  if (v && box === v) { v.__sc0 = v.controls; v.controls = true; v.classList.add('__sultan_tv'); }
  else if (v && box.contains(v)) v.classList.add('__sultan_tv');
  window.__sultanTheaterEsc = (e) => { if (e.key === 'Escape' && document.getElementById('__sultan_theater') && !document.fullscreenElement) { e.stopPropagation(); off(); } };
  addEventListener('keydown', window.__sultanTheaterEsc, true);
  return 'Theater mode on (Esc or Alt+T to leave)';
})()`;
// the theater button lights up while the tab in front is in theater mode
function setTheaterChrome(t, on) {
  if (t) t.theater = !!on;
  const cur = current();
  document.getElementById('btn-theater').classList.toggle('active', !!(cur && cur.theater));
}
async function toggleTheater() {
  const t = current();
  if (!t || t.sleeping) return;
  // the page makes the player (or the frame it sits in) fill the view; inside an embedded player's frame,
  // its own video fills that frame too
  let msg = null;
  try { msg = await t.view.executeJavaScript(THEATER_JS(), true); } catch { msg = null; }
  const inner = await runInVideoFrame(THEATER_JS(), { skipMain: true });
  if (inner && inner.found && inner.frame !== 'main' && msg === 'No video found') msg = inner.result;
  setTheaterChrome(t, /Theater mode on/.test(String(msg)));
  toast(msg || 'No video found');
}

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

// Puts your remembered speed/volume for this site on each new video (volume never above the cap)
async function applyVideoPref(view) {
  if (settings.rememberVideo === false) return;
  const url = safeUrl(view);
  if (!/^https?:/.test(url)) return;
  let host;
  try { host = new URL(url).hostname; } catch { return; }
  const revision = zoomChanges.get(view);
  const pref = await window.sultan.videoPrefGet(host);
  if (!pref || safeUrl(view) !== url || settings.rememberVideo === false) return;
  if (mode === 'real' && revision === zoomChanges.get(view) &&
      Number.isFinite(pref.zoom) && pref.zoom >= 0.5 && pref.zoom <= 3) {
    try {
      if (Math.abs(view.getZoomFactor() - pref.zoom) > 0.001) view.setZoomFactor(pref.zoom);
      if (siteContext?.view === view) siteContext.updateZoom?.(pref.zoom);
    } catch { /* guest gone */ }
  }
  if (!pref.rate && pref.volume == null) return;
  const code = `(() => {
    window.__sultanPref = ${JSON.stringify({ rate: pref.rate, volume: pref.volume })};
    if (window.__sultanPrefOn) return;
    window.__sultanPrefOn = true;
    const put = (m) => {
      const p = window.__sultanPref || {};
      document.documentElement.dataset.sultanApplied = Date.now();
      if (p.rate) m.playbackRate = p.rate;
      if (p.volume != null) m.volume = Math.min(p.volume, (window[Symbol.for('\u200b')] || { cap: 1 }).cap);
    };
    document.addEventListener('loadedmetadata', (e) => { if (e.target.tagName === 'VIDEO') put(e.target); }, true);
    document.querySelectorAll('video').forEach((m) => { if (m.readyState >= 1) put(m); });
  })()`;
  try { view.executeJavaScript(code).catch(() => {}); } catch { /* not ready */ }
  // embedded players (frames from another site) get it too, also the ones that load a little later
  let id = -1;
  try { id = view.getWebContentsId(); } catch { return; }
  for (const wait of [0, 2500, 7000]) setTimeout(() => { window.sultan.videoAllFrames(id, code).catch(() => {}); }, wait);
}
function rememberVideoPref(view, pref) {
  if (settings.rememberVideo === false || !pref) return;
  let host;
  try { host = new URL(safeUrl(view)).hostname; } catch { return; }
  window.sultan.videoPrefSet(host, pref);
  // keep the page's copy current, so the next video on this page starts the same way
  try { view.executeJavaScript(`window.__sultanPref = Object.assign(window.__sultanPref || {}, ${JSON.stringify(pref)})`).catch(() => {}); } catch { /* gone */ }
}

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

function hideSavebar() { savebar.hidden = true; pendingLogin = null; pendingAutofill = null; clearTimeout(savebarTimer); }
let pendingAutofill = null;

async function offerSave(login) {
  const existing = await window.sultan.loginsFor(login.origin);
  const same = existing.find((c) => c.username === login.username);
  if (same && same.password === login.password) return; // already saved
  pendingAutofill = null;
  pendingLogin = login;
  savebarText.textContent = (same ? 'Update the saved password for ' : 'Save the login for ') + login.username + ' on ' + hostOf(login.origin) + '?';
  savebarSave.textContent = same ? 'Update' : 'Save';
  savebar.hidden = false;
  clearTimeout(savebarTimer);
  savebarTimer = setTimeout(hideSavebar, 60000);
}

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

// "Add a site" from the start page's + tile: name and address, saved as a favorite (= a speed dial)
function openAddSite() {
  openModal('Add a site', (body) => {
    const name = el('input', { className: 'field', type: 'text', placeholder: 'Name (e.g. My site)' });
    const addr = el('input', { className: 'field', type: 'text', placeholder: 'Address (e.g. example.com)' });
    const msg = el('div', { className: 'hint' });
    const save = el('button', { className: 'btn', textContent: 'Add' });
    const go = async () => {
      let raw = addr.value.trim();
      if (!raw) { msg.textContent = 'Type the site\u2019s address.'; addr.focus(); return; }
      if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
      let u;
      try { u = new URL(raw); } catch { u = null; }
      if (!u || !/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) { msg.textContent = 'That doesn\u2019t look like a web address.'; addr.focus(); return; }
      const title = name.value.trim() || u.hostname.replace(/^www\./, '');
      favorites = await window.sultan.vaultAdd({ title, url: u.href });
      refreshStartPage();
      closeModal();
      toast('Added \u201c' + title + '\u201d to your speed dial');
    };
    save.addEventListener('click', go);
    for (const f of [name, addr]) f.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    body.append(
      el('div', { className: 'hint', textContent: 'It appears on your start page and in Favorites, encrypted with your password.' }),
      el('div', { className: 'row' }, el('div', { className: 'label', textContent: 'Name' }), name),
      el('div', { className: 'row' }, el('div', { className: 'label', textContent: 'Address' }), addr),
      msg,
      el('div', { className: 'row' }, el('div', { className: 'label' }), save));
    setTimeout(() => addr.focus(), 50);
  });
}

async function handleGuestMessage(view, e) {
  if (e.channel === 'video-pref') { rememberVideoPref(view, e.args[0]); return; }
  if (e.channel === 'come-forward') { const t = tabs.find((x) => x.view === view); if (t && !bossOn) { window.sultan.comeForward(); activate(t.id); } return; }
  if (e.channel === 'pinch') { const t = tabs.find((x) => x.view === view); if (t && !bossOn) zoom(e.args[0] > 0 ? 1 : -1, t); return; }
  if (e.channel === 'start-action') {
    if (!isLocalStart(view) || current()?.view !== view) return;
    const [action, value] = e.args;
    if (action === 'add-site') openAddSite();
    if (action === 'background' && [...dialLinks(), ...watchLater.slice(0, 5)].some(item => item.url === value)) {
      openSavedBackground(value);
    }
    if (action === 'reopen' && recentList().some(c => c.id === value)) reopenClosed(value);
    if (action === 'edit' || action === 'remove') {
      const item = favorites.filter(f => f.url).slice(0, 12).find(f => f.url === value);
      if (item) SultanBookmarks.dialAction(item, action);
    }
    if (action === 'search' && typeof value === 'string' && value.trim() && !bossOn) {
      const match = siteShortcut(value);
      if (match === null) { toast('Not available.'); return; }
      go(view, match ? SultanSearch.url(match.provider, match.query) : SultanSearch.url(engine(), value));
    }
    if (action === 'order') {
      const result = await window.sultan.changeBookmark({ op: 'dial-order', order: value }).catch(() => null);
      if (mode !== 'real') return;
      if (result?.ok) { favorites = result.favorites; refreshStartPage(); }
      else { sendStartList(view, { dials: dialLinks() }); toast(T('Could not save')); }
    }
    return;
  }
  if (e.channel === 'private-pos') { if (/^sultan-video:/.test(safeUrl(view))) window.sultan.videosPosition(e.args[0]); return; }
  if (e.channel === 'page-lang' || e.channel === 'translate-state') { onTranslateMessage(view, e.channel, e.args[0]); return; }
  if (e.channel === 'autofill-manage') { openAddressesAndCards(); return; }
  if (e.channel === 'autofill-capture') { if (mode === 'real' && settings.autofill && view === (current() && current().view)) offerAutofillSave(e.args[0]); return; }
  if (mode !== 'real' || !settings.saveLogins) return;
  let origin;
  try { origin = new URL(view.getURL()).origin; } catch { return; }

  if (e.channel === 'logins-request' && e.args[0] === origin) {
    const creds = await window.sultan.loginsFor(origin);
    if (creds.length) view.send('logins-fill', creds);

  } else if (e.channel === 'logins-username') {
    const hint = e.args[0];
    if (hint && hint.origin === origin && hint.username) usernameHints.set(origin, { username: hint.username, at: Date.now() });

  } else if (e.channel === 'logins-capture') {
    const login = e.args[0];
    if (!login || login.origin !== origin) return;
    if (!login.username) {
      const hint = usernameHints.get(origin);
      if (hint && Date.now() - hint.at < 5 * 60 * 1000) login.username = hint.username;
    }
    if (login.username) pendingCapture = { login, view, at: Date.now() };

  } else if (e.channel === 'logins-state') {
    // 0 password boxes after a sign-in attempt means it went through; otherwise it probably failed
    if (pendingCapture && pendingCapture.view === view && Date.now() - pendingCapture.at < 20000 && e.args[0] === 0) {
      const { login } = pendingCapture;
      pendingCapture = null;
      if (view === (current() && current().view)) offerSave(login);
    }
  }
}

async function renderLogins(body) {
  body.replaceChildren();
  const list = await window.sultan.loginsList();

  const filter = el('input', { className: 'field', placeholder: 'Search saved logins', type: 'search' });
  const rows = el('div');
  const draw = () => {
    rows.replaceChildren();
    const q = filter.value.trim().toLowerCase();
    const shown = list.filter((l) => !q || (l.origin + ' ' + l.username).toLowerCase().includes(q));
    if (!shown.length) rows.append(list.length
      ? el('div', { className: 'empty', textContent: 'No matches.' })
      : mode === 'real' ? panelEmpty('logins', T('No saved logins yet. Sign in to a site and Sultan will offer to save it.'))
        : el('div', { className: 'empty', textContent: 'No saved logins yet. Sign in to a site and Sultan will offer to save it.' }));
    for (const l of shown) {
      const secret = el('code', { hidden: true });
      const who = el('div', { className: 'who' }, el('b', { textContent: hostOf(l.origin) }), el('small', { textContent: l.username }), secret);
      const show = el('button', { className: 'btn ghost', textContent: 'Show' });
      show.addEventListener('click', async () => {
        if (secret.hidden) { secret.textContent = await window.sultan.loginsReveal(l); secret.hidden = false; show.textContent = 'Hide'; }
        else { secret.hidden = true; secret.textContent = ''; show.textContent = 'Show'; }
      });
      const del = el('button', { className: 'nav-btn', title: 'Delete' });
      del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      del.addEventListener('click', async () => {
        const next = await window.sultan.loginsRemove(l);
        list.splice(0, list.length, ...next);
        draw();
      });
      rows.append(el('div', { className: 'login-row' }, who, show, del));
    }
  };
  filter.addEventListener('input', draw);

  // Add a login by hand (for accounts you already have)
  const site = el('input', { className: 'field', placeholder: 'Site address (https://...)', autocomplete: 'off' });
  const user = el('input', { className: 'field', placeholder: 'Username or email', autocomplete: 'off' });
  const pass = el('input', { className: 'field', placeholder: 'Password', type: 'password', autocomplete: 'off' });
  const add = el('button', { className: 'btn', textContent: 'Add login' });
  const note = el('div', { className: 'hint' });
  add.addEventListener('click', async () => {
    let url = site.value.trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const next = await window.sultan.loginsSave({ url, username: user.value, password: pass.value });
    if (next.some((l) => l.username === user.value && hostOf(l.origin) === hostOf(url))) {
      list.splice(0, list.length, ...next);
      site.value = user.value = pass.value = '';
      note.textContent = 'Added.';
      draw();
    } else note.textContent = 'Enter a site, username and password.';
  });

  // Import from another browser's exported passwords file
  const imp = el('button', { className: 'btn ghost', textContent: 'Import from a CSV file\u2026' });
  const impNote = el('div', { className: 'hint', textContent: 'In Chrome, Edge or Brave: Settings > Passwords > Export passwords. Then pick that file here.' });
  imp.addEventListener('click', async () => {
    const r = await window.sultan.loginsImport();
    if (r.cancelled) return;
    if (r.error) { impNote.textContent = r.error; return; }
    list.splice(0, list.length, ...r.list);
    draw();
    impNote.replaceChildren('Imported ' + r.added + (r.added === 1 ? ' login. ' : ' logins. ') + 'That file still has your passwords in plain text: ');
    const del = el('button', { className: 'btn small', textContent: 'Delete the file' });
    del.addEventListener('click', async () => { impNote.textContent = (await window.sultan.loginsDeleteCsv()) ? 'The file was deleted.' : 'The file couldn\u2019t be deleted. Delete it yourself.'; });
    impNote.append(del);
  });

  body.append(el('div', { className: 'hint', textContent: 'Encrypted with your Sultan password. Filled in automatically on the exact site they were saved for.' }), filter, rows,
    el('div', { className: 'section-title', textContent: 'Add a login' }),
    el('div', { className: 'add-login' }, site, user, pass, el('div', {}, add)), note,
    el('div', { className: 'section-title', textContent: 'Import' }), el('div', { className: 'row end' }, imp), impNote);
  draw();
}

document.getElementById('btn-logins').addEventListener('click', () => togglePanel('logins', 'Saved logins', renderLogins));

/* ====================== save video ====================== */

async function saveVideo() {
  const t = current();
  if (!t) return;
  let src = null;
  try {
    const r = await runInVideoFrame(`(() => { const v = ${FIND_VIDEO}; return v ? (v.currentSrc || v.src || '') : null; })()`);
    src = r && r.found ? r.result : null;
  } catch { src = null; }
  if (src === null) { toast('No video found'); return; }
  // Private (encrypted, plays only in Sultan) or a normal file?
  if (mode === 'real') {
    const choice = settings.videoSave === 'private' || settings.videoSave === 'file' ? settings.videoSave : await window.sultan.saveMenu();
    if (!choice) return;
    if (choice === 'private') {
      if (/\.mpd(\?|$)/i.test(src)) { toast('This site uses a streaming format Sultan can\u2019t save yet'); return; }
      const direct = /^https?:/i.test(src) && !/\.m3u8(\?|$)/i.test(src) ? src : null;
      if (!direct) toast('Looking for the video stream\u2026');
      const res = await window.sultan.savePrivate(t.view.getWebContentsId(), direct, []);
      if (res.error) toast(res.error); else toast('Saving to Private videos: see Downloads');
      return;
    }
  }
  // Streamed in pieces (blob: player or a playlist): Sultan joins the pieces itself
  if (!/^https?:/i.test(src) || /\.(m3u8|mpd)(\?|$)/i.test(src)) {
    if (/\.mpd(\?|$)/i.test(src)) { toast('This site uses a streaming format Sultan can\u2019t save yet'); return; }
    toast('Looking for the video stream\u2026');
    const res = await window.sultan.saveStream(t.view.getWebContentsId());
    if (res.cancelled) return;
    if (res.error) { toast(res.error); return; }
    toast('Saving ' + (res.height ? res.height + 'p ' : '') + 'video: see Downloads');
    return;
  }
  const started = await window.sultan.downloadVideo(t.view.getWebContentsId(), src);
  toast(started ? 'Choose where to save the video' : 'This video can\u2019t be saved');
}
document.getElementById('btn-savevideo').addEventListener('click', saveVideo);

/* ====================== dialogs ====================== */

let modalCleanup = null;
let modalOpener;
const interactive = 'button:enabled, input:enabled, select:enabled, a[href], [tabindex="0"]';
function cycleFocus(event, container) {
  const elements = [...container.querySelectorAll(interactive)].filter(x => x.tabIndex >= 0 && x.getClientRects().length);
  if (!elements.length) return;
  const first = elements[0], last = elements.at(-1);
  if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
modalEl.addEventListener('keydown', e => { if (e.key === 'Tab') cycleFocus(e, modalEl); });
function modalBackground(inert) {
  for (const part of document.querySelectorAll('body > :is(.sidebar, .main, #gxmenu, #tabsearch, #soundhint)')) part.inert = inert;
}
function openModal(title, build) {
  if (modalEl.hidden) modalOpener = document.activeElement;
  if (modalCleanup) { modalCleanup(); modalCleanup = null; }
  modalTitle.textContent = title;
  modalBody.replaceChildren();
  build(modalBody);
  modalEl.hidden = false;
  document.body.classList.add('modal');
  modalBackground(true);
  modalEl.querySelector('.card').scrollTop = 0;
  (modalBody.querySelector('.settings-filter') || document.getElementById('modal-close')).focus({ preventScroll: true });
}

function closeModal() {
  if (modalEl.hidden) return;
  if (modalCleanup) { modalCleanup(); modalCleanup = null; }
  modalEl.hidden = true;
  modalBody.replaceChildren();
  document.body.classList.remove('modal');
  modalBackground(false);
  if (modalOpener?.isConnected) modalOpener.focus();
  modalOpener = null;
}

document.getElementById('modal-close').addEventListener('click', closeModal);
modalEl.addEventListener('mousedown', (e) => { if (e.target === modalEl) closeModal(); });

/* ---------- slide-out panel next to the sidebar (one at a time, like a gaming browser's sidebar panels) ---------- */
const drawer = document.getElementById('drawer');
const drawerTitle = document.getElementById('drawer-title');
let drawerBody = document.getElementById('drawer-body');
function releaseDrawerBody() {
  // A late async builder can only append to its detached container.
  const next = el('div', { id: 'drawer-body', className: 'drawer-body' });
  drawerBody.replaceWith(next);
  drawerBody = next;
}

// Classic scripts also work in file:// windows. Only fixed local paths are used.
// Keep just the latest request per panel while its first load is in flight.
function lazyPanel(src, resolve, { toggle = false } = {}) {
  let implementation, pending, loading = false;
  function show(...args) {
    if (implementation) return implementation.open(...args);
    // Match the loaded palette's toggle behavior even during the first script fetch.
    pending = toggle && pending ? null : args;
    if (loading) return;
    loading = true;
    const script = document.createElement('script');
    script.src = src;
    script.onerror = () => {
      script.remove();
      loading = false;
      if (pending) toast(T('Not available.'));
      pending = null;
    };
    script.onload = () => {
      implementation = resolve();
      const request = pending;
      pending = null;
      if (request) implementation.open(...request);
    };
    document.head.append(script);
  }
  function stop(...args) {
    pending = null;
    if (implementation) return implementation.close(...args);
  }
  return { open: show, close: stop, cancel: stop, discard: () => { pending = null; },
    next: (...args) => (implementation?.next ? implementation.next(...args) : show()),
    result: (...args) => implementation?.result?.(...args) };
}

const pageFind = lazyPanel('find-ui.js', () => pageFindImpl);
const commandPalette = lazyPanel('palette.js', () => commandPaletteImpl, { toggle: true });
const pageSnapshot = lazyPanel('snapshot-ui.js', () => ({ open: pageSnapshotImpl.open, close: pageSnapshotImpl.cancel }));
function discardPendingTools() {
  pageFind.discard();
  commandPalette.discard();
  pageSnapshot.discard();
}
window.addEventListener('pointerdown', discardPendingTools, true);
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') discardPendingTools();
}, true);
document.getElementById('btn-snapshot').addEventListener('click', () => pageSnapshot.open());

// Closing or replacing a drawer detaches its body before a late script can render.
function lazyDrawer(src, draw) {
  return lazyPanel(src, () => ({ open(body) {
    if (body === drawerBody && !drawer.hidden) draw(body);
  } })).open;
}
const renderHistory = lazyDrawer('history-ui.js', body => drawHistory(body));
const renderDownloads = lazyDrawer('downloads-ui.js', body => drawDownloads(body));

const downloadsList = new Map(); // id -> latest state (memory only)
const dlBadge = document.getElementById('dl-badge');

function refreshBadge() {
  dlBadge.hidden = ![...downloadsList.values()].some(x => x.state === 'progressing');
}

// Clear finished and a row's Remove action can overlap. Share one native
// forget per id so a successful removal cannot be reported as a second failure.
const pendingDownloadForgets = new Map();
async function forgetFinishedDownload(id) {
  if (pendingDownloadForgets.has(id)) return pendingDownloadForgets.get(id);
  const current = downloadsList.get(id);
  if (!current) return true;
  if (current.state === 'progressing') return false;
  const pending = (async () => {
    if (!await window.sultan.downloadAction(id, 'forget')) return false;
    // Keep an active row if a newer progress event arrived during IPC.
    if (downloadsList.get(id)?.state !== 'progressing') downloadsList.delete(id);
    return true;
  })();
  pendingDownloadForgets.set(id, pending);
  try { return await pending; }
  finally { pendingDownloadForgets.delete(id); }
}

async function clearFinishedDownloads(entries = [...downloadsList.values()]) {
  const finished = entries.filter(d => d.state !== 'progressing' && downloadsList.get(d.id)?.state !== 'progressing');
  const results = await Promise.allSettled(finished.map(async d => {
    if (!await forgetFinishedDownload(d.id)) throw Error();
  }));
  refreshBadge();
  if (panelName === 'downloads') panelRedraw();
  if (results.some(result => result.status === 'rejected')) throw Error();
}

window.sultan.onDownload((d) => {
  if (d.state === 'completed' && downloadsList.get(d.id)?.state !== 'completed') { sound('done'); playEntrance(document.getElementById('btn-downloads'), 'arrived'); }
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
// Use calendar dates so the last seven days include today across DST changes.
function historyBounds(range, now = new Date()) {
  const day = offset => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime();
  if (range === 'today') return [day(0), day(1)];
  if (range === 'yesterday') return [day(-1), day(0)];
  if (range === 'week') return [day(-6), day(1)];
  return [-Infinity, Infinity];
}

document.getElementById('btn-history').addEventListener('click', () => togglePanel('history', T('History'), renderHistory));

let panelName = '';
let panelRedraw = null;   // re-renders the open panel (used by downloads)
let panelCleanup = null;

function openPanel(name, title, build) {
  closeQuick();
  if (!document.getElementById('webpanel').hidden) closeWebPanel();
  if (panelCleanup) { panelCleanup(); panelCleanup = null; }
  panelName = name;
  drawerTitle.textContent = title;
  if (!drawer.hidden) releaseDrawerBody();
  drawer.hidden = false;
  panelRedraw = () => { if (panelName === name) build(drawerBody); };
  build(drawerBody);
  if (!drawer.contains(document.activeElement)) document.getElementById('drawer-close').focus({ preventScroll: true });
  document.querySelectorAll('.side-btn[data-panel]').forEach((b) => b.classList.toggle('active', b.dataset.panel === name));
  sound('open');
}
function closePanel() {
  if (drawer.hidden) return;
  if (panelCleanup) { panelCleanup(); panelCleanup = null; }
  if (drawer.contains(document.activeElement)) document.querySelector('.side-btn[data-panel].active')?.focus();
  drawer.hidden = true;
  releaseDrawerBody();
  panelName = '';
  panelRedraw = null;
  document.querySelectorAll('.side-btn[data-panel]').forEach((b) => b.classList.remove('active'));
  sound('close');
}
function togglePanel(name, title, build) {
  if (panelName === name) closePanel(); else openPanel(name, title, build);
}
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
function letterTile(title, url) {
  let host = url;
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* keep */ }
  const tile = el('span', { className: 'letter', textContent: (String(title || host).trim()[0] || '?').toUpperCase() });
  tile.setAttribute('aria-hidden', 'true');
  tile.style.background = 'hsl(' + hueOf(host) + ' 55% 26%)';
  return tile;
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  if (tag === 'input' && props.type === 'search' && !props.dir) node.dir = 'auto';
  if (tag === 'input' && props.placeholder) node.setAttribute('aria-label', T(props.placeholder));
  if (tag === 'input' && node.classList.contains('rename')) node.setAttribute('aria-label', T('Rename'));
  if (tag === 'button' && props.title && node.matches('.nav-btn, .wp-del, .wp-btn')) node.setAttribute('aria-label', T(props.title));
  node.append(...children);
  return node;
}

// Empty-state decoration is presentation only. The six paths are local drawings,
// and translated text is a separate DOM node; icons never become accessible names.
function panelEmpty(kind, message, action, status = false) {
  const paths = {
    favorites: 'M12 3l2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.9z',
    later: 'M5 3h12l2 2v16l-7-4-7 4z M9 9l5 3-5 3z',
    downloads: 'M12 3v11m-4-4 4 4 4-4 M4 15v5h16v-5',
    history: 'M4 10a8 8 0 1 1 2 8 M4 4v6h6 M12 7v5l4 2',
    videos: 'M3 5h18v14H3z M9 8l6 4-6 4z',
    logins: 'M10 15a5 5 0 1 1 4-4l7 7-3 3-2-2-2 2-3-3z',
  };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', paths[kind]);
  svg.append(path);
  const card = el('div', { className: 'empty panel-empty' }, svg, el('p', { className: 'panel-empty-copy', textContent: message }));
  if (status) card.setAttribute('role', 'status');
  if (action) card.append(action);
  return card;
}

/* ---------- drag rows of a panel list into a new order ---------- */
function enableListDrag(list, onDone) {
  let dragging = null;
  list.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || !e.shiftKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const row = e.target.closest('.fav[draggable=true]');
    if (!row || e.target.matches('input')) return;
    const up = e.key === 'ArrowUp';
    const target = up ? row.previousElementSibling : row.nextElementSibling;
    if (!target?.matches('.fav')) return;
    e.preventDefault();
    list.insertBefore(row, up ? target : target.nextSibling);
    e.target.focus();
    onDone([...list.querySelectorAll('.fav')].map(r => r.dataset.url));
  });
  list.addEventListener('dragstart', (e) => { dragging = e.target.closest('.fav'); if (dragging) { dragging.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; } });
  list.addEventListener('dragover', (e) => {
    if (!dragging) return;
    e.preventDefault();
    const over = e.target.closest('.fav');
    if (!over || over === dragging) return;
    const r = over.getBoundingClientRect();
    list.insertBefore(dragging, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
  });
  list.addEventListener('dragend', () => {
    if (!dragging) return;
    dragging.classList.remove('dragging');
    dragging = null;
    onDone([...list.querySelectorAll('.fav')].map((r) => r.dataset.url));
  });
}

/* ---------- search box for longer lists (keeps what you typed while the panel is redrawn) ---------- */
const listQuery = {};
function listSearch(name, count, placeholder, redraw) {
  if (count <= 6) { listQuery[name] = ''; return null; }
  const box = el('input', { className: 'field', type: 'search', placeholder, value: listQuery[name] || '' });
  box.addEventListener('input', () => { listQuery[name] = box.value; redraw(); });
  return box;
}
const listMatch = (name, item) => {
  const q = (listQuery[name] || '').trim().toLowerCase();
  return !q || (item.title + ' ' + item.url).toLowerCase().includes(q);
};

/* ====================== favorites (encrypted vault) ====================== */

function renderFavorites(body) {
  if (mode === 'real') return SultanBookmarks.manager(body);
  body.replaceChildren();
  const t = current();
  const pageUrl = t ? (tabUrl(t)) : '';
  const addBtn = el('button', { className: 'btn', textContent: 'Add this page' });
  addBtn.disabled = !/^https?:/.test(pageUrl) || favorites.some((f) => f.url === pageUrl);
  addBtn.addEventListener('click', async () => {
    favorites = await window.sultan.vaultAdd({ title: t.title, url: pageUrl });
    refreshStartPage();
    renderFavorites(body);
  });
  body.append(el('div', { className: 'row' },
    el('div', { className: 'label hint', textContent: mode === 'decoy' ? 'Bookmarks' : 'Encrypted with your password. Your first 12 also appear as speed dials on the Sultan start page.' }), addBtn));

  if (!favorites.length) body.append(el('div', { className: 'empty', textContent: 'No favorites yet. Press Ctrl+D on any page to add it.' }));
  const list = el('div');
  const search = listSearch('favs', favorites.length, 'Search favorites', () => drawFavs());
  if (search) body.append(search);
  body.append(list);
  const drawFavs = () => {
  list.replaceChildren();
  const shown = favorites.filter((f) => listMatch('favs', f));
  if (favorites.length && !shown.length) list.append(el('div', { className: 'empty', textContent: 'No matches.' }));
  for (const fav of shown) {
    let host = fav.url;
    try { host = new URL(fav.url).hostname; } catch { /* keep */ }
    const open = el('button', { className: 'open', title: fav.url }, letterTile(fav.title, fav.url),
      el('span', { className: 'txt' }, el('span', { textContent: fav.title }), el('small', { textContent: host })));
    bindSavedLink(open, fav.url, () => { const cur = current(); if (cur) go(cur.view, fav.url); closePanel(); });
    const del = el('button', { className: 'nav-btn', title: 'Remove' });
    del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    del.addEventListener('click', async () => { favorites = await window.sultan.vaultRemove(fav.url); refreshStartPage(); renderFavorites(body); });
    // Rename: the pencil turns the title into a text box (Enter saves, Esc cancels)
    const ren = el('button', { className: 'nav-btn', title: 'Rename' });
    ren.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
    const row = el('div', { className: 'fav', draggable: !listQuery.favs }, open, ren, del);
    row.dataset.url = fav.url;
    ren.addEventListener('click', () => {
      const box = el('input', { className: 'field rename', value: fav.title, maxLength: 80 });
      open.replaceWith(box);
      box.focus(); box.select();
      let done = false;
      const finish = async (save) => {
        if (done) return; done = true;
        if (save && box.value.trim() && box.value.trim() !== fav.title) { favorites = await window.sultan.vaultRename(fav.url, box.value); refreshStartPage(); }
        renderFavorites(body);
      };
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') { e.stopPropagation(); finish(false); } });
      box.addEventListener('blur', () => finish(true));
    });
    list.append(row);
  }
  };
  drawFavs();
  if (search && document.activeElement !== search && listQuery.favs) search.focus();
  // Drag favorites to reorder them (not while searching); the first 12 are your speed dials
  enableListDrag(list, async (urls) => { favorites = await window.sultan.vaultOrder(urls); refreshStartPage(); });
}

document.getElementById('btn-favs').addEventListener('click', () => togglePanel('favs', 'Favorites', renderFavorites));

/* ====================== private videos (encrypted, play only in Sultan) ====================== */

let privateVideos = [];
const clock = (t) => { t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s; };
const videoUrl = (v) => 'sultan-video://v/' + v.id + '/play';
function renderVideos(body) {
  body.replaceChildren(el('div', { className: 'hint', textContent: 'Saved encrypted with your password, in Sultan’s own folder. They only play here, and only while Sultan is unlocked. Use the video button’s “Save to Private videos” to add one.' }));
  const add = el('button', { className: 'btn ghost small', textContent: 'Add from your PC\u2026' });
  add.addEventListener('click', async () => {
    add.disabled = true; add.textContent = 'Adding\u2026';
    const r = await window.sultan.videosImport();
    add.disabled = false; add.textContent = 'Add from your PC\u2026';
    if (r.ok) { privateVideos = await window.sultan.videosList(); renderVideos(body); toast('Added ' + r.added + (r.added === 1 ? ' video' : ' videos') + '. The original files are still where they were: delete them if you only want the private copy.'); }
    else if (r.error) toast(r.error);
  });
  if (mode === 'real' && !privateVideos.length) { body.append(panelEmpty('videos', T('No private videos yet.'), add)); return; }
  body.append(el('div', { className: 'row end' }, add));
  if (!privateVideos.length) { body.append(el('div', { className: 'empty', textContent: 'No private videos yet.' })); return; }
  const total = privateVideos.reduce((a, v) => a + (v.size || 0), 0);
  body.append(el('div', { className: 'hint', textContent: privateVideos.length + (privateVideos.length === 1 ? ' video' : ' videos') + ' · ' + fmtMB(total / 1048576) }));
  const list = el('div');
  const search = listSearch('videos', privateVideos.length, 'Search private videos', () => drawVideos());
  if (search) body.append(search);
  body.append(list);
  const drawVideos = () => {
  list.replaceChildren();
  const shown = privateVideos.filter((v) => listMatch('videos', { title: v.title, url: (v.people || []).join(' ') }));
  if (!shown.length) list.append(el('div', { className: 'empty', textContent: 'No matches.' }));
  for (const v of shown) {
    const open = el('button', { className: 'open', title: 'Play' }, letterTile(v.title, 'https://' + v.id),
      el('span', { className: 'txt' }, el('span', { textContent: v.title }), el('small', { textContent: fmtMB(v.size / 1048576) + '  ·  ' + laterAge(v.added || Date.now()) + (v.pos ? '  ·  stopped at ' + clock(v.pos) : '') }), v.people && v.people.length ? el('small', { className: 'people', textContent: 'with ' + v.people.join(', ') }) : ''));
    open.addEventListener('click', () => { newTab(videoUrl(v)); closePanel(); });
    const icon = (title, svg) => { const b = el('button', { className: 'nav-btn', title }); b.innerHTML = svg; return b; };
    const ren = icon('Rename', '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>');
    const exp = icon('Export a normal copy', '<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/></svg>');
    const del = icon('Delete', '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>');
    ren.addEventListener('click', () => {
      const box = el('input', { className: 'field rename', value: v.title, maxLength: 80 });
      open.replaceWith(box); box.focus(); box.select();
      let done = false;
      const finish = async (save) => {
        if (done) return; done = true;
        if (save && box.value.trim()) privateVideos = await window.sultan.videosRename(v.id, box.value);
        renderVideos(body);
      };
      box.addEventListener('keydown', (e) => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') { e.stopPropagation(); finish(false); } });
      box.addEventListener('blur', () => finish(true));
    });
    exp.addEventListener('click', async () => {
      toast('Exporting…');
      const r = await window.sultan.videosExport(v.id);
      if (r.ok) toast('Exported: ' + r.name + ' (this copy is a normal, unencrypted file)'); else if (r.error) toast(r.error);
    });
    let armed = false;
    del.addEventListener('click', async () => {
      if (!armed) { armed = true; del.classList.add('armed'); del.title = 'Click again to delete'; toast('Click again to delete “' + v.title + '”'); setTimeout(() => { armed = false; del.classList.remove('armed'); del.title = 'Delete'; }, 3000); return; }
      privateVideos = await window.sultan.videosRemove(v.id);
      renderVideos(body);
    });
    list.append(el('div', { className: 'fav video' }, open, ren, exp, del));
  }
  };
  drawVideos();
}
document.getElementById('btn-videos').addEventListener('click', () => togglePanel('videos', 'Private videos', renderVideos));
window.sultan.onVideosChanged((list) => { privateVideos = list; if (panelName === 'videos' && panelRedraw) panelRedraw(); });

/* ====================== watch later (encrypted vault) ====================== */

let watchLater = [];
function laterAge(t) {
  const d = Math.floor((Date.now() - t) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
}
function renderLater(body) {
  body.replaceChildren();
  const t = current();
  const pageUrl = t ? (tabUrl(t)) : '';
  const addBtn = el('button', { className: 'btn', textContent: 'Add this page' });
  addBtn.disabled = !/^https?:/.test(pageUrl) || watchLater.some((w) => w.url === pageUrl);
  addBtn.addEventListener('click', async () => { watchLater = await window.sultan.laterAdd({ title: t.title, url: pageUrl }); refreshStartPage(); renderLater(body); });
  const showEmpty = mode === 'real' && !watchLater.length;
  body.append(el('div', { className: 'row' },
    el('div', { className: 'label hint', textContent: mode === 'decoy' ? 'Saved for later' : 'Encrypted with your password. Right-click any link and choose “Save link to Watch later”.' }), ...(showEmpty ? [] : [addBtn])));
  if (!watchLater.length) {
    body.append(showEmpty ? panelEmpty('later', T('Nothing saved yet. Press Alt+W on a video, or right-click a link.'), addBtn)
      : el('div', { className: 'empty', textContent: 'Nothing saved yet. Press Alt+W on a video, or right-click a link.' }));
    return;
  }
  const list = el('div');
  const search = listSearch('later', watchLater.length, 'Search Watch later', () => drawLater());
  if (search) body.append(search);
  body.append(list);
  const drawLater = () => {
  list.replaceChildren();
  const shown = watchLater.filter((w) => listMatch('later', w));
  if (!shown.length) list.append(el('div', { className: 'empty', textContent: 'No matches.' }));
  for (const w of shown) {
    let host = w.url;
    try { host = new URL(w.url).hostname.replace(/^www\./, ''); } catch { /* keep */ }
    const open = el('button', { className: 'open', title: w.url }, letterTile(w.title, w.url),
      el('span', { className: 'txt' }, el('span', { textContent: w.title }), el('small', { textContent: host + '  \u00b7  ' + laterAge(w.added || Date.now()) })));
    bindSavedLink(open, w.url, () => {
      const cur = current(); if (cur) go(cur.view, w.url); closePanel();
    });
    const del = el('button', { className: 'nav-btn', title: 'Remove (watched)' });
    del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    del.addEventListener('click', async () => { watchLater = await window.sultan.laterRemove(w.url); refreshStartPage(); renderLater(body); });
    const row = el('div', { className: 'fav later', draggable: !listQuery.later }, open, del);
    row.dataset.url = w.url;
    list.append(row);
  }
  };
  drawLater();
  enableListDrag(list, async (urls) => { watchLater = await window.sultan.laterOrder(urls); refreshStartPage(); });
  const clear = el('button', { className: 'btn ghost small', textContent: 'Clear all' });
  let armed = false;
  clear.addEventListener('click', async () => {
    if (!armed) { armed = true; clear.textContent = 'Click again to clear ' + watchLater.length; setTimeout(() => { armed = false; clear.textContent = 'Clear all'; }, 3000); return; }
    watchLater = await window.sultan.laterRemove('*'); refreshStartPage(); renderLater(body);
  });
  body.append(el('div', { className: 'row end' }, clear));
}
document.getElementById('btn-later').addEventListener('click', () => togglePanel('later', 'Watch later', renderLater));
window.sultan.onFavoritesChanged((list) => { favorites = list; refreshStartPage(); if (panelName === 'favs' && panelRedraw) panelRedraw(); });
window.sultan.onLaterChanged((list) => { watchLater = list; refreshStartPage(); if (panelName === 'later' && panelRedraw) panelRedraw(); });
async function saveToLater() {
  const t = current();
  if (!t) return;
  const url = tabUrl(t);
  if (!/^https?:/.test(url)) { toast('Open a page first'); return; }
  watchLater = await window.sultan.laterAdd({ title: t.title, url });
  refreshStartPage();
}


/* ====================== Sultan Control ====================== */

// A ring gauge (270° arc) like a gaming dashboard
function gauge(label) {
  const R = 46;
  const C = 2 * Math.PI * R;
  const ARC = C * 0.75;
  const wrap = el('div', { className: 'ctl-tile' });
  const g = el('div', { className: 'gauge' });
  g.innerHTML = `<svg viewBox="0 0 112 112"><circle class="track" cx="56" cy="56" r="${R}" stroke-dasharray="${ARC} ${C}"/><circle class="bar" cx="56" cy="56" r="${R}" stroke-dasharray="${ARC} ${C}" stroke-dashoffset="${ARC}"/></svg>`;
  const v = el('div', { className: 'v', textContent: '–' });
  const u = el('div', { className: 'u' });
  g.append(el('div', { className: 'read' }, v, u));
  // a live line of the last minute, like the graphs in Sultan Control
  const spark = el('div', { className: 'spark' });
  spark.innerHTML = '<svg viewBox="0 0 100 24" preserveAspectRatio="none"><path class="area" d=""/><path class="line" d=""/></svg>';
  const line = spark.querySelector('.line'), area = spark.querySelector('.area');
  const pts = [];
  wrap.append(g, el('div', { className: 'k', textContent: label }), spark);
  const bar = g.querySelector('.bar');
  return {
    node: wrap, v, u,
    set(fraction) {
      const f = Math.max(0, Math.min(1, fraction));
      bar.style.strokeDashoffset = String(ARC * (1 - f));
      wrap.classList.toggle('high', f >= 0.85);
      pts.push(f); if (pts.length > 40) pts.shift();
      const step = 100 / 39;
      const d = pts.map((p, i) => (i ? 'L' : 'M') + (100 - (pts.length - 1 - i) * step).toFixed(1) + ' ' + (23 - p * 22).toFixed(1)).join(' ');
      line.setAttribute('d', d);
      area.setAttribute('d', d ? d + ' L100 24 L' + (100 - (pts.length - 1) * step).toFixed(1) + ' 24 Z' : '');
    },
  };
}

// A limiter card like GX Control's: name, an on/off switch, a level, and what it does
const limiterLast = {};
function limiter(name, hint, options, key) {
  const sel = el('select', { ariaLabel: T(name) });
  for (const [value, text] of options) sel.append(el('option', { value, textContent: text, selected: settings[key] === value }));
  const sw = el('input', { type: 'checkbox', className: 'sw lim-sw', checked: !!settings[key] });
  sw.setAttribute('aria-label', T(name));
  const card = el('div', { className: 'limiter' + (settings[key] ? ' on' : '') });
  const sync = () => { card.classList.toggle('on', !!settings[key]); sw.checked = !!settings[key]; sel.value = String(settings[key] || 0); };
  sel.addEventListener('change', async () => { await saveSetting({ [key]: Number(sel.value) }); sync(); sound('click'); });
  sw.addEventListener('change', async () => {
    if (sw.checked) {
      const fallback = Number((options.find(([v]) => v) || [0])[0]);
      await saveSetting({ [key]: limiterLast[key] || (options[2] ? Number(options[2][0]) : fallback) });
    } else { if (settings[key]) limiterLast[key] = settings[key]; await saveSetting({ [key]: 0 }); }
    sync();
  });
  card.append(el('div', { className: 'top-line' }, el('div', { className: 'name', textContent: name }), sel, sw), el('div', { className: 'hint', textContent: hint }));
  return card;
}

const fmtMB = (mb) => (mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : mb > 0 && mb < 1 ? (mb * 1024 < 1 ? '1 KB' : Math.round(mb * 1024) + ' KB') : Math.round(mb) + ' MB');

// Cleaner, like GX Cleaner: pick what to clear, one click
function cleanerSection() {
  const opts = [['cache', 'Cache (pictures and files sites stored)', true], ['cookies', 'Cookies and sign-ins (signs you out)', false],
    ['storage', 'Site storage (sites\u2019 own saved data)', false], ['history', 'History', false], ['downloads', 'Downloads', false], ['closed', 'Recently closed tabs', true]];
  const boxes = {};
  const rows = opts.map(([key, label, on]) => {
    const box = el('input', { type: 'checkbox', className: 'sw', checked: on });
    box.dataset.clean = key;
    box.setAttribute('aria-label', T(label));
    boxes[key] = box;
    return el('label', { className: 'row' }, el('div', { className: 'label', textContent: label }), box);
  });
  const btn = el('button', { className: 'btn', textContent: 'Clean' });
  const note = el('div', { className: 'hint' });
  btn.addEventListener('click', async () => {
    const pick = Object.fromEntries(Object.entries(boxes).map(([k, b]) => [k, b.checked]));
    if (!Object.values(pick).some(Boolean)) { note.textContent = 'Choose something to clean.'; return; }
    btn.disabled = true;
    try {
      await window.sultan.cleanerRun(pick);
      if (pick.history) { history.length = 0; keepHistorySoon(); }
      if (pick.closed) clearRecentlyClosed();
      if (pick.downloads) await clearFinishedDownloads();
      note.textContent = 'Cleaned. Your favorites, saved logins and private videos are untouched.';
      sound('open');
    } catch { note.textContent = 'Couldn\u2019t clean right now.'; } finally { btn.disabled = false; }
  });
  return el('div', { className: 'cleaner' }, el('div', { className: 'section-title', textContent: 'Cleaner' }), ...rows, el('div', { className: 'row' }, note, btn));
}

function renderControl(body) {
  body.replaceChildren();
  const cpu = gauge('CPU');
  const ram = gauge('Memory');
  const list = el('div');
  body.append(
    el('div', { className: 'hint', textContent: 'Live use of Sultan on this PC. Set limits, and put tabs you aren’t using to sleep.' }),
    el('div', { className: 'gauges' }, cpu.node, ram.node),
    el('div', { className: 'section-title', textContent: 'Hot tabs' }),
    list,
    limiter('RAM limiter', 'When Sultan uses more than this, the tabs you used least recently go to sleep (never the one you’re watching, never one playing sound).',
      [[0, 'Off'], [1024, '1 GB'], [2048, '2 GB'], [3072, '3 GB'], [4096, '4 GB'], [6144, '6 GB']], 'ramLimitMB'),
    limiter('CPU limiter', 'When Sultan keeps using more of the processor than this, the busiest tab in the background goes to sleep (never the one you\u2019re watching, never one playing sound).',
      [[0, 'Off'], [25, '25%'], [50, '50%'], [75, '75%']], 'cpuLimit'),
    limiter('Network limiter', 'Caps download and upload speed for every tab.',
      [[0, 'Off'], [1, '1 Mbit/s'], [5, '5 Mbit/s'], [10, '10 Mbit/s'], [25, '25 Mbit/s']], 'netLimit'),
    limiter('Tab sleep', 'Tabs you haven’t looked at for this long are unloaded to save memory.',
      [[0, 'Never'], [5, '5 minutes'], [10, '10 minutes'], [30, '30 minutes']], 'autoSleepMinutes'),
    cleanerSection(),
  );

  let busy = false;
  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const stats = await window.sultan.controlStats();
      if (!stats) return;
      const cpuPct = Math.min(100, stats.cpu / Math.max(1, stats.cores));
      cpu.v.textContent = (Math.round(cpuPct * 10) / 10) + '%';
      cpu.u.textContent = stats.cores + ' ' + T('cores');
      cpu.set(cpuPct / 100);
      const limit = settings.ramLimitMB || stats.totalMemMB;
      ram.v.textContent = fmtMB(stats.memMB);
      ram.u.textContent = settings.ramLimitMB ? '/ ' + fmtMB(settings.ramLimitMB) : '/ ' + fmtMB(stats.totalMemMB);
      ram.set(stats.memMB / limit);
      const byId = new Map(stats.tabs.map((x) => [x.id, x]));
      const rows = tabs.map((t) => {
        let id = -1;
        try { id = t.view.getWebContentsId(); } catch { /* not ready */ }
        return { t, st: byId.get(id) || { memMB: 0, cpu: 0 } };
      }).sort((x, y) => (y.st.cpu * 20 + y.st.memMB) - (x.st.cpu * 20 + x.st.memMB)); // hottest first: CPU weighs most, like GX's Hot Tabs Killer
      list.replaceChildren(...rows.map(({ t, st }) => {
        const sleepBtn = el('button', { className: 'btn ghost small', textContent: t.sleeping ? 'Asleep' : 'Sleep' });
        sleepBtn.disabled = t.sleeping || t.id === activeId;
        sleepBtn.addEventListener('click', () => { sleepTab(t); refresh(); });
        const closeBtn = el('button', { className: 'btn ghost small', textContent: 'Close' });
        closeBtn.addEventListener('click', () => { closeTab(t.id); refresh(); });
        const cpuNow = Math.round(st.cpu / Math.max(1, stats.cores) * 10) / 10; // share of the whole processor
        const hot = !t.sleeping && (st.cpu >= 25 || st.memMB >= 700); // a quarter of one core, or 700 MB
        return el('div', { className: 'ctl-tab' + (hot ? ' hot' : '') },
          el('div', { className: 'info' },
            el('div', { className: 'name' + (t.id === activeId ? ' current' : ''), textContent: (t.id === activeId ? '● ' : '') + (t.title || 'New tab') }),
            el('div', { className: 'num', textContent: t.sleeping ? 'asleep' : cpuNow + '% CPU · ' + st.memMB + ' MB' })),
          sleepBtn, closeBtn);
      }));
    } finally { busy = false; }
  }
  refresh();
  const timer = setInterval(refresh, 1500);
  panelCleanup = () => clearInterval(timer);
}

document.getElementById('btn-control').addEventListener('click', () => togglePanel('control', 'Sultan Control', renderControl));

// The tab that's been out of sight longest, which isn't playing sound
function sleepCandidate() {
  let pick = null;
  for (const t of tabs) {
    if (t.sleeping || t.id === activeId || !/^https?:/.test(safeUrl(t.view))) continue;
    let audible = false;
    try { audible = t.view.isCurrentlyAudible(); } catch { /* ignore */ }
    if (!audible && (!pick || t.lastActive < pick.lastActive)) pick = t;
  }
  return pick;
}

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

// RAM limiter: one tab at a time goes to sleep while Sultan is over the limit
async function ramCheck() {
  if (!settings.ramLimitMB) return;
  const stats = await window.sultan.controlStats();
  if (!stats || stats.memMB <= settings.ramLimitMB) return;
  const t = sleepCandidate();
  if (t && sleepTab(t)) toast('RAM limiter put “' + (t.title || 'a tab') + '” to sleep');
}
setInterval(() => { ramCheck().catch(() => {}); }, 15000);

// CPU limiter (like GX's): while Sultan keeps using more of the processor than you allow, the busiest
// background tab goes to sleep (never the one you're watching or one playing sound)
let cpuOver = 0;
async function cpuCheck() {
  if (!settings.cpuLimit) { cpuOver = 0; return; }
  const stats = await window.sultan.controlStats();
  if (!stats) return;
  const pct = stats.cpu / Math.max(1, stats.cores);
  if (pct <= settings.cpuLimit) { cpuOver = 0; return; }
  if (++cpuOver < 2) return; // over the limit twice in a row, not just a spike
  cpuOver = 0;
  const byId = new Map(stats.tabs.map((x) => [x.id, x.cpu]));
  let pick = null, most = 0;
  for (const t of tabs) {
    if (t.sleeping || t.id === activeId || (splitPair && splitPair.includes(t.id) && splitPair.includes(activeId)) || !/^https?:/.test(safeUrl(t.view))) continue;
    let audible = false, id = -1;
    try { audible = t.view.isCurrentlyAudible(); id = t.view.getWebContentsId(); } catch { /* ignore */ }
    const c = byId.get(id) || 0;
    if (!audible && c > most) { most = c; pick = t; }
  }
  if (pick && most >= 5 && sleepTab(pick)) toast('CPU limiter put \u201c' + (pick.title || 'a tab') + '\u201d to sleep');
}
setInterval(() => { cpuCheck().catch(() => {}); }, 10000);

/* ====================== settings ====================== */

const TOGGLES = [
  'look',
  ['bookmarksBar', T('Bookmarks bar'), T('Encrypted with your password. Your first 12 also appear as speed dials on the Sultan start page.')],
  ['startupSwords', 'Startup animation', 'Two swords clash, with sound, when Sultan starts.'],
  ['uiSounds', 'Interface sounds', 'Soft clicks and blips when you use Sultan\u2019s buttons, panels and tabs.'],
  'lock',
  ['wipeOnFailures', 'Erase everything after 5 wrong passwords', 'Wrong recovery keys count too. The lock screen warns you from the third wrong attempt. Your decoy password never counts as wrong.'],
  ['lockOnSleep', 'Lock when the PC sleeps or Windows locks', 'Closing the lid, sleep, or Win+L locks Sultan straight away.'],
  ['lockOnMinimize', 'Lock when minimised', 'Minimising the window locks Sultan.'],
  ['clearClipboard', 'Clear the clipboard when locking', 'Removes a copied link or text so it can\u2019t be pasted somewhere else later.'],
  'hiding',
  ['blurOnFocusLoss', 'Blur when Sultan loses focus', 'Hides the page behind a blurred cover as soon as you switch away.'],
  ['captureProtection', 'Block screenshots and screen sharing', 'Sultan shows up black in screen captures and recordings.'],
  ['disguise', 'Show as \u201cDocuments\u201d in the taskbar', 'Changes the window title and icon.'],
  'privacy',
  ['httpsOnly', 'Always use secure connections', 'Opens every site over https. If a site has no secure version, Sultan asks before opening it unprotected. Your router and other devices at home are left as they are.'],
  ['fingerprintGuard', 'Block fingerprinting', 'Sites can recognise a PC without cookies by reading how it draws pictures and plays sound. Sultan changes these readouts slightly for every site, as Brave does.'],
  ['adblock', 'Block ads and trackers', 'Uses EasyList, EasyPrivacy and uBlock lists, refreshed weekly.'],
  ['blockHarmful', 'Block scam sites and adult ads', 'Stops scam, phishing and malware sites with a warning, and always stops ads, pop-ups and redirects to adult sites, even where ad blocking is paused. The lists are checked on this PC, so nobody learns which sites you visit.'],
  ['cnameUncloak', 'Unmask disguised trackers', 'Some sites hide a tracker behind an address of their own. Sultan looks up where it really goes (over encrypted DNS) and blocks it, like Brave.'],
  ['widevine', 'Netflix, Disney+ and other protected streaming', 'Uses Google\u2019s Widevine module, which Sultan fetches once and keeps up to date. Takes effect after a restart.'],
  ['redirectGuard', 'Stop redirects to other sites', 'Pages can only send you to another site when you clicked a link there. Stops ads hijacking the tab. Alt+O opens a stopped address.'],
  ['downloadGuard', 'Ask before risky downloads', 'Asks before .exe, .msi, .bat, .scr and other program files are saved.'],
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

async function saveSetting(patch) {
  settings = await window.sultan.setSettings(patch);
  onSettings();
}

function appearanceChoice(body, key, label, options) {
  const select = el('select', { id: 'look-' + key });
  for (const [value, name] of options) {
    select.append(el('option', { value, textContent: T(name), selected: settings[key] === value }));
  }
  select.addEventListener('change', () => saveSetting({ [key]: select.value }));
  body.append(el('div', { className: 'row appearance-choice' },
    el('label', { className: 'label', htmlFor: select.id, textContent: T(label) }), select));
}

// The Trace look comes with an all-black start page. Only the old default pattern is replaced, and only once.
function blackStartPageOnce() {
  try {
    if (localStorage.getItem('sultan-trace') !== 'new') return;
    localStorage.setItem('sultan-trace', 'done');
  } catch { return; }
  if (visual.shellTheme === 'trace' && settings.wallpaper === 'grid') saveSetting({ wallpaper: 'none' });
}
// The window buttons and the light that follows the mouse need to know the look
function reportLook() {
  if (!SultanGlow.lively()) SultanGlow.aim(null);
  window.sultan.shellLook(document.documentElement.dataset.shellTheme, SultanGlow.lively());
  try { localStorage.setItem('sultan-motion', document.documentElement.dataset.motion); } catch { /* the lock screen follows Windows */ }
}
function applyShellScale() {
  const scale = mode === 'real' ? Number(visual.shellScale) / 100 : 1;
  document.documentElement.style.setProperty('--shell-scale', String(scale));
}
function visualChoice(body, key, label) {
  const select = el('select', { id: 'look-' + key });
  const isClock = key === 'clockLayout';
  const options = isClock ? [['off', 'Off'], ...visualOptions[key]] : visualOptions[key];
  const selected = isClock && !settings.startClock ? 'off' : visual[key];
  for (const [value, name] of options) {
    select.append(el('option', { value, textContent: T(name), selected: selected === value }));
  }
  select.onchange = () => {
    if (select.value !== 'off') {
      visual[key] = select.value;
      try { localStorage.setItem('sultan-' + key, visual[key]); } catch { /* session only */ }
    }
    if (isClock && !!settings.startClock !== (select.value !== 'off')) {
      return saveSetting({ startClock: select.value !== 'off' });
    }
    if (key === 'shellScale') {
      applyShellScale();
      select.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (key === 'shellTheme') { document.documentElement.dataset.shellTheme = visual.shellTheme; reportLook(); SultanGlow.sweep(); }
    else { refreshStartPage(); refreshOpenStartPages(); }
  };
  body.append(el('div', { className: 'row appearance-choice' },
    el('label', { className: 'label', htmlFor: select.id, textContent: label }), select));
}

function addSoundVolume(body) {
  const volume = el('input', { id: 'ui-volume', type: 'range', min: 0, max: 100, value: settings.uiSoundVolume ?? 35 });
  const value = el('span', { className: 'volume-value' });
  const sync = () => {
    value.textContent = volume.value + '%';
    volume.setAttribute('aria-valuetext', value.textContent);
  };
  sync();
  volume.addEventListener('input', sync);
  volume.addEventListener('change', async () => {
    await saveSetting({ uiSoundVolume: Number(volume.value) });
    sound('toggle');
  });
  const label = el('label', { className: 'label', htmlFor: volume.id, textContent: T('Sound volume') });
  body.append(el('div', { className: 'row' }, label, volume, value));
}

function wireSwitch(box, key, label) {
  box.dataset.setting = key;
  box.setAttribute('aria-label', T(label));
  box.addEventListener('change', async () => {
    await saveSetting({ [key]: box.checked });
    if (key === 'uiSounds') sound('toggle');
  });
}

function renderSearchEngine(body, start) {
  const eng = el('select', { id: 'search-engine', ariaLabel: T('Search engine') });
  for (const [value, provider] of Object.entries(SultanSearch.engines)) {
    eng.append(el('option', { value, textContent: provider.name, selected: settings.searchEngine === value }));
  }
  const custom = SultanSearch.custom(settings.searchTemplate);
  const choice = el('option', { value: 'custom', textContent: custom?.name || T('Add') + '…',
    selected: settings.searchEngine === 'custom' && !!custom });
  eng.append(choice);
  const input = el('input', { id: 'search-template', type: 'text', className: 'field', dir: 'ltr',
    autocomplete: 'off', spellcheck: false, maxLength: 2048, value: custom ? settings.searchTemplate : '',
    ariaLabel: T('Site address (https://...)') + ' · %s' });
  const save = el('button', { type: 'button', className: 'btn', textContent: T('Save') });
  const hint = el('div', { className: 'hint', role: 'status' });
  const editor = el('div', { hidden: eng.value !== 'custom' },
    el('div', { className: 'hint', dir: 'ltr', translate: false, textContent: 'https://example.com/search?q=%s' }),
    el('div', { className: 'row' }, el('div', { className: 'label' }, input), save), hint);
  function validateTemplate() {
    const valid = !!SultanSearch.custom(input.value.trim());
    save.disabled = !valid;
    input.setAttribute('aria-invalid', String(!valid && !!input.value));
    hint.textContent = !valid && input.value ? T('That doesn’t look like a web address.') : '';
  }
  input.oninput = validateTemplate;
  validateTemplate();
  eng.onchange = async () => {
    editor.hidden = eng.value !== 'custom';
    if (!editor.hidden) { input.focus(); return; }
    await saveSetting({ searchEngine: eng.value });
    start.options[0].textContent = engine().name;
  };
  save.onclick = async () => {
    const value = input.value.trim();
    if (eng.value !== 'custom' || !SultanSearch.custom(value)) return;
    await saveSetting({ searchEngine: 'custom', searchTemplate: value });
    choice.textContent = start.options[0].textContent = engine().name;
    toast('Address saved');
  };
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save.click(); }
  };
  body.append(el('div', {}, el('div', { className: 'row' }, el('label', { className: 'label', htmlFor: eng.id, textContent: T('Search engine') }), eng), editor));
}

function renderSiteSearch(body) {
  const box = el('div', { id: 'site-search' });
  const list = el('div');
  const add = el('button', { type: 'button', className: 'btn ghost', textContent: T('Add') });
  const save = el('button', { type: 'button', className: 'btn', textContent: T('Save') });
  const status = el('div', { className: 'hint', role: 'status' });
  const entries = () => [...list.children].map(row => ({
    key: row.querySelector('.site-key').value.trim(), template: row.querySelector('.site-url').value.trim(),
  }));
  function validate() {
    add.disabled = list.children.length >= SultanSearch.limit;
    const rows = entries();
    const keys = rows.map(row => SultanSearch.keyOf(row.key));
    for (const [i, row] of [...list.children].entries()) {
      const key = keys[i];
      const unique = keys.indexOf(key) === keys.lastIndexOf(key);
      const valid = SultanSearch.validKey(key);
      row.querySelector('.site-key').setAttribute('aria-invalid', String(!valid || !unique));
      row.querySelector('.site-url').setAttribute('aria-invalid', String(!SultanSearch.custom(rows[i].template)));
    }
    save.disabled = !SultanSearch.shortcuts(rows);
    status.textContent = save.disabled ? T('Could not save') : '';
  }
  function append(item = {}) {
    const key = el('input', { className: 'field site-key', value: item.key || '', maxLength: 32, ariaLabel: T('Name'),
      placeholder: 'wiki', spellcheck: false, autocomplete: 'off', dir: 'auto' });
    const url = el('input', { className: 'field site-url', value: item.template || '', maxLength: 2048,
      ariaLabel: T('Site address (https://...)') + ' · %s', placeholder: 'https://example.com/search?q=%s',
      spellcheck: false, autocomplete: 'off', dir: 'ltr' });
    key.setAttribute('aria-label', T('Name'));
    url.setAttribute('aria-label', T('Address') + ' · %s');
    const remove = el('button', { type: 'button', className: 'btn ghost', textContent: T('Remove') });
    const row = el('div', {}, el('div', { className: 'row' }, '@', el('div', { className: 'label' }, key), remove), url);
    remove.onclick = () => { row.remove(); validate(); add.focus(); };
    list.append(row);
    return key;
  }
  for (const item of SultanSearch.shortcuts(settings.siteSearch) || []) append(item);
  add.onclick = () => { if (!add.disabled) { append().focus(); validate(); } };
  list.oninput = validate;
  save.onclick = async () => {
    const siteSearch = SultanSearch.shortcuts(entries());
    if (!siteSearch) return;
    await saveSetting({ siteSearch });
    status.textContent = T('Address saved');
    hideSuggest();
  };
  box.append(el('div', { className: 'row' }, el('div', { className: 'label' },
    T('My search shortcuts'),
    el('div', { className: 'hint' }, '@wiki ' + T('Search the web'))), add),
    list, el('div', { className: 'row' }, el('div', { className: 'label' }, status), save));
  validate();
  body.append(box);
}

// Your own ad-block lists and rules
async function renderFilters(body) {
  const box = el('div', { id: 'my-filters' });
  body.append(box); // its place is taken before anything is waited for
  const have = await window.sultan.filters();
  if (!have) return;
  const area = (id, title, hint, lines, placeholder) => {
    const field = el('textarea', { id, className: 'field', rows: 3, dir: 'ltr', spellcheck: false, value: lines.join('\n'), placeholder });
    box.append(el('div', { className: 'filter-field' }, el('label', { htmlFor: id, textContent: T(title) }), el('div', { className: 'hint', textContent: T(hint) }), field));
    return field;
  };
  const lists = area('filter-lists', 'My filter lists', 'Addresses of extra ad-block lists, one per line. Lists for your languages load by themselves.', have.lists, 'https://example.com/list.txt');
  const rules = area('filter-rules', 'My filter rules', 'One per line, written as for uBlock Origin. They are kept encrypted.', have.rules, '||ads.example.com^\nexample.com##.banner');
  const status = el('div', { className: 'hint', role: 'status' });
  const save = el('button', { type: 'button', className: 'btn', textContent: T('Save') });
  save.onclick = async () => {
    save.disabled = true;
    const res = await window.sultan.saveFilters({ lists: lists.value, rules: rules.value });
    save.disabled = false;
    if (!res) return;
    rules.value = res.rules.join('\n');
    // what didn't work stays in the box, so a typing mistake can be put right
    lists.value = [...res.lists, ...res.bad].join('\n');
    status.textContent = res.bad.length ? T('These addresses don\u2019t lead to a list:') + ' ' + res.bad.join(', ') : T('Filters saved');
  };
  box.append(el('div', { className: 'row' }, el('div', { className: 'label' }, status), save));
}

function renderSettings(root) {
  const layout = settingsLayout(root);
  const pages = layout.pages;
  renderLanguageRows(pages.language);
  const category = { bookmarksBar: 'bookmarks', widevine: 'video', downloadGuard: 'downloads',
    keepSignedIn: 'privacy', keepHistory: 'privacy', saveLogins: 'privacy', autoUpdate: 'about' };
  let section = 'look';
  for (const entry of TOGGLES) {
    if (typeof entry === 'string') { section = entry; continue; }
    const [key, label, hint] = entry;
    const body = pages[category[key] || section];
    const box = el('input', { type: 'checkbox', className: 'sw', checked: !!settings[key] });
    wireSwitch(box, key, label);
    body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, label, el('div', { className: 'hint', textContent: hint })), box));
    if (key === 'adblock' && mode === 'real') renderFilters(body);
    if (key === 'uiSounds') {
      addSoundVolume(body);
      if (mode === 'real') {
        visualChoice(body, 'shellScale', T('Size of buttons and menus'));
        visualChoice(body, 'shellTheme', T('Colours'));
        visualChoice(body, 'clockLayout', T('Clock on the Sultan page'));
        visualChoice(body, 'tileSize', T('Size of the speed dial tiles'));
      }
      appearanceChoice(body, 'animations', 'Animations', [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']]);
      appearanceChoice(body, 'cornerStyle', 'Corner roundness', [['sharp', 'Sharp'], ['soft', 'Soft'], ['round', 'Round']]);
      appearanceChoice(body, 'uiDensity', 'UI density', [['compact', 'Compact'], ['normal', 'Normal'], ['roomy', 'Roomy']]);
      appearanceChoice(body, 'sidebarPosition', 'Sidebar position', [['left', 'Left'], ['right', 'Right']]);
      const wall = el('div', { className: 'row appearance-wall' });
      wall.append(el('div', { className: 'label' }, T('Start page wallpaper'),
        el('div', { className: 'hint', textContent: T('The wallpaper shows on the Sultan page.') })), wallpaperPicker());
      const customise = el('button', { id: 'customise-toolbar', className: 'btn ghost', textContent: T('Customise toolbar') });
      customise.onclick = toolbarEditor.open;
      body.append(el('div', { className: 'row' }, customise), wall);
    }
  }

  const range = el('input', { ariaLabel: T('Volume limit'), type: 'range', min: 10, max: 100, step: 5, value: settings.volumeCap });
  const rangeLabel = el('span', { textContent: settings.volumeCap + '%' });
  range.addEventListener('input', () => { rangeLabel.textContent = range.value + '%'; });
  range.addEventListener('change', () => saveSetting({ volumeCap: Number(range.value) }));
  pages.video.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Volume limit', el('div', { className: 'hint', textContent: 'Videos can never play louder than this.' })), range, rangeLabel));
  const forget = el('button', { className: 'btn ghost small', textContent: 'Forget' });
  forget.addEventListener('click', async () => { await window.sultan.videoPrefClear(); forget.textContent = 'Forgotten'; forget.disabled = true; });
  pages.video.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Remembered site settings', el('div', { className: 'hint', textContent: 'Clear saved video, zoom and reader settings for all sites.' })), forget));

  const idle = el('select', { ariaLabel: T('Auto-lock after') });
  for (const [value, text] of [[0, 'Never'], [5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes'], [60, '1 hour']]) {
    idle.append(el('option', { value, textContent: text, selected: settings.idleMinutes === value }));
  }
  idle.addEventListener('change', () => saveSetting({ idleMinutes: Number(idle.value) }));
  pages.lock.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Auto-lock after', el('div', { className: 'hint', textContent: 'Counts time without mouse or keyboard use on this PC. Never locks in fullscreen or while sound is playing.' })), idle));

  const start = el('select', { ariaLabel: T('Start page') });
  for (const [value, text] of [['google', engine().name], ['sultan', 'Sultan page']]) {
    start.append(el('option', { value, textContent: text, selected: settings.startPage === value }));
  }
  start.addEventListener('change', () => saveSetting({ startPage: start.value }));
  pages.tabs.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Start page', el('div', { className: 'hint', textContent: 'What new tabs and the Home button open: your search engine\u2019s home page, or the Sultan page.' })), start));
  const vs = el('select', { ariaLabel: T('Video button saves to') });
  for (const [value, text] of [['ask', 'Ask each time'], ['private', 'Private videos'], ['file', 'A normal file']]) vs.append(el('option', { value, textContent: text, selected: (settings.videoSave || 'ask') === value }));
  vs.addEventListener('change', () => saveSetting({ videoSave: vs.value }));
  pages.downloads.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Video button saves to', el('div', { className: 'hint', textContent: 'Private videos are encrypted and only play in Sultan. A normal file goes to a folder you choose.' })), vs));
  renderSearchEngine(pages.tabs, start);
  renderSiteSearch(pages.tabs);
  const gid = el('select', { ariaLabel: T('Google sign-in shows Sultan as') });
  for (const [value, text] of [['chrome', 'Google Chrome (default)'], ['firefox', 'Firefox']]) gid.append(el('option', { value, textContent: text, selected: (settings.googleIdentity || 'chrome') === value }));
  gid.addEventListener('change', () => saveSetting({ googleIdentity: gid.value }));
  pages.privacy.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Google sign-in shows Sultan as', el('div', { className: 'hint', textContent: 'If Google says \u201cThis browser or app may not be secure\u201d, switch this, close the sign-in window and try again.' })), gid));

  const dns = el('select', { ariaLabel: T('Address lookups (DNS)') });
  for (const [value, text] of [['cloudflare', 'Cloudflare'], ['quad9', 'Quad9'], ['system', 'Windows']]) dns.append(el('option', { value, textContent: text, translate: false, selected: settings.dnsProvider === value }));
  dns.addEventListener('change', () => saveSetting({ dnsProvider: dns.value }));
  pages.privacy.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Address lookups (DNS)', el('div', { className: 'hint', textContent: 'Turns site names into addresses. The provider you choose can see which sites you visit, but not which pages. Cloudflare and Quad9 are encrypted. Windows uses the setting of this PC.' })), dns));

  if (mode === 'real') {
    const make = el('button', { className: 'btn ghost', textContent: 'Choose in Windows\u2026' });
    make.addEventListener('click', async () => { if (!(await window.sultan.defaultSet())) toast('This works in the installed Sultan on Windows.'); });
    pages.tabs.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Default browser', el('div', { className: 'hint', textContent: 'Opens links from email and other programs in Sultan. Windows shows its settings: pick Sultan there. If Sultan is locked, the link opens after you unlock.' })), make));
  }
  if (mode === 'real') renderExtensions(pages.tabs);
  renderAutofillSection(pages.privacy);
  renderPermissionSection(pages.privacy);

  // Duress password
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Decoy password' }));
  const input = el('input', { type: 'password', className: 'field', placeholder: duressSet ? 'Change decoy password' : 'Set a decoy password', autocomplete: 'off' });
  const status = el('div', { className: 'hint', textContent: duressSet ? 'A decoy password is set.' : 'Entering this on the lock screen opens a plain browser with none of your favorites or settings.' });
  const save = el('button', { className: 'btn', textContent: 'Save' });
  save.addEventListener('click', async () => {
    const res = await window.sultan.setDuress(input.value);
    if (res.ok) { duressSet = true; input.value = ''; status.textContent = 'Decoy password saved.'; }
    else status.textContent = res.error;
  });
  const clear = el('button', { className: 'btn ghost', textContent: 'Remove' });
  clear.addEventListener('click', async () => {
    const res = await window.sultan.setDuress('');
    if (res.ok) { duressSet = false; status.textContent = 'Decoy password removed.'; }
  });
  pages.lock.append(el('div', { className: 'row' }, input, save, clear), status);

  // Change the main password (favorites and logins are re-encrypted with it)
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Change password' }));
  const oldPw = el('input', { type: 'password', className: 'field', placeholder: 'Current password', autocomplete: 'off' });
  const newPw = el('input', { type: 'password', className: 'field', placeholder: 'New password (at least 10 characters)', autocomplete: 'off' });
  const newPw2 = el('input', { type: 'password', className: 'field', placeholder: 'Repeat new password', autocomplete: 'off' });
  const changeBtn = el('button', { className: 'btn', textContent: 'Change password' });
  const changeNote = el('div', { className: 'hint', textContent: 'Your recovery key keeps working after a change.' });
  changeBtn.addEventListener('click', async () => {
    if (newPw.value !== newPw2.value) { changeNote.textContent = 'The new passwords don\u2019t match.'; return; }
    changeBtn.disabled = true;
    const res = await window.sultan.changePassword(oldPw.value, newPw.value);
    changeBtn.disabled = false;
    if (res.ok) { oldPw.value = newPw.value = newPw2.value = ''; changeNote.textContent = 'Password changed. Use the new one next time you unlock.'; }
    else changeNote.textContent = res.error;
  });
  pages.lock.append(el('div', { className: 'add-login' }, oldPw, newPw, newPw2, el('div', {}, changeBtn)), changeNote);

  // Recovery key: the only way back in if you forget your password
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Recovery key' }));
  const recBox = el('div');
  const drawRecovery = (shownKey) => {
    recBox.replaceChildren();
    if (shownKey) {
      const keyEl = el('div', { className: 'recovery-key', textContent: shownKey });
      const copy = el('button', { className: 'btn ghost small', textContent: 'Copy' });
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(shownKey); toast('Recovery key copied. Paste it somewhere safe, then clear your clipboard.'); } catch { toast('Copy failed. Write the key down instead.'); }
      });
      const done = el('button', { className: 'btn small', textContent: 'I\u2019ve saved it' });
      done.addEventListener('click', () => drawRecovery());
      recBox.append(
        el('div', { className: 'hint', textContent: 'Write this down or keep it somewhere safe outside this PC. It is shown only once, and anyone who has it can reset your password.' }),
        keyEl, el('div', { className: 'row' }, el('div', { className: 'label' }), copy, done));
      return;
    }
    const status = el('div', { className: 'label' }, recoverySet ? 'Recovery key created' : 'No recovery key yet',
      el('div', { className: 'hint', textContent: recoverySet
        ? 'If you forget your password, use \u201cForgot password?\u201d on the lock screen. Making a new key stops the old one working.'
        : 'Without one, a forgotten password means your favorites and logins are lost for good.' }));
    const make = el('button', { className: 'btn' + (recoverySet ? ' ghost' : ''), textContent: recoverySet ? 'Make a new key' : 'Create recovery key' });
    make.addEventListener('click', async () => {
      const res = await window.sultan.recoveryCreate();
      if (res.ok) { recoverySet = true; document.getElementById('nagbar').hidden = true; drawRecovery(res.key); } else toast(res.error || 'Could not create a recovery key');
    });
    const row = el('div', { className: 'row' }, status, make);
    if (recoverySet) {
      const remove = el('button', { className: 'btn ghost', textContent: 'Remove' });
      remove.addEventListener('click', async () => { await window.sultan.recoveryRemove(); recoverySet = false; drawRecovery(); });
      row.append(remove);
    }
    recBox.append(row);
  };
  drawRecovery();
  pages.lock.append(recBox);

  // Sync between PCs through the user's own cloud folder
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Sync between your PCs' }));
  const syncBox = el('div');
  const drawSync = async (code = '') => {
    const st = await window.sultan.syncStatus();
    const note = el('div', { className: 'hint', role: 'status' });
    if (!st.on) {
      const field = el('input', { className: 'field', placeholder: 'Sync code from your other PC', autocomplete: 'off', spellcheck: false });
      const first = el('button', { className: 'btn', textContent: 'Set up on the first PC\u2026' });
      const join = el('button', { className: 'btn ghost', textContent: 'Join with a code\u2026' });
      const start = async (typed) => {
        first.disabled = join.disabled = true;
        const res = await window.sultan.syncStart(typed);
        first.disabled = join.disabled = false;
        if (res.cancelled) return;
        if (!res.ok) { note.textContent = res.error; return; }
        drawSync(typed === undefined ? await window.sultan.syncCode() : '');
      };
      first.addEventListener('click', () => start());
      join.addEventListener('click', () => start(field.value));
      syncBox.replaceChildren(el('div', { className: 'hint', textContent: 'Keeps favorites, logins and Watch later the same on your PCs. Choose a folder that your own cloud app copies, such as OneDrive or Google Drive. The files are encrypted on this PC before they are saved there. Sultan has no server.' }),
        el('div', { className: 'add-login' }, field, el('div', {}, first, ' ', join)), note);
      return;
    }
    note.textContent = st.error;
    const show = el('button', { className: 'btn ghost', textContent: 'Show sync code' });
    show.addEventListener('click', async () => drawSync(await window.sultan.syncCode()));
    const stop = el('button', { className: 'btn ghost', textContent: 'Turn off sync' });
    stop.addEventListener('click', async () => { await window.sultan.syncStop(); drawSync(); });
    syncBox.replaceChildren(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Sync is on', el('div', { className: 'hint', translate: false, textContent: st.folder })), show, stop), note);
    if (code) syncBox.append(el('div', { className: 'recovery-key', translate: false, textContent: code }),
      el('div', { className: 'hint', textContent: 'Type this code into Sultan on your other PC. Anyone who has the code and the files can read your logins, so don\u2019t keep the code in the sync folder.' }));
  };
  drawSync();
  pages.lock.append(syncBox);

  // Encrypted backup of favorites, logins, Watch later and video settings
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Backup' }));
  const bkPw = el('input', { type: 'password', className: 'field', placeholder: 'Your Sultan password', autocomplete: 'off' });
  const bkSave = el('button', { className: 'btn', textContent: 'Export backup\u2026' });
  const bkLoad = el('button', { className: 'btn ghost', textContent: 'Restore from backup\u2026' });
  const bkNote = el('div', { className: 'hint', textContent: 'Saves your favorites, logins, Watch later list and video settings to one file, encrypted with your Sultan password. To restore, enter the password the backup was made with. Restoring adds to what you have and never overwrites it.' });
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const runBackup = async (restore) => {
    if (!bkPw.value) { bkNote.textContent = 'Enter your password first.'; bkPw.focus(); return; }
    bkSave.disabled = bkLoad.disabled = true;
    const res = restore ? await window.sultan.backupImport(bkPw.value) : await window.sultan.backupExport(bkPw.value);
    bkSave.disabled = bkLoad.disabled = false;
    if (res.cancelled) return;
    if (!res.ok) { bkNote.textContent = res.error; return; }
    bkPw.value = '';
    if (restore) {
      favorites = res.favorites; refreshStartPage();
      const a = res.added;
      bkNote.textContent = a.rules && !(a.favorites + a.logins + a.watchLater) ? 'Your filter lists and rules were restored.'
        : a.favorites + a.logins + a.watchLater ? 'Restored ' + plural(a.favorites, 'favorite') + ', ' + plural(a.logins, 'login') + ' and ' + plural(a.watchLater, 'Watch later item') + '.'
        : 'Nothing new to restore: you already have everything in that backup.';
    } else {
      const c = res.counts;
      bkNote.textContent = 'Backup saved: ' + plural(c.favorites, 'favorite') + ', ' + plural(c.logins, 'login') + ', ' + plural(c.watchLater, 'Watch later item') + '. Keep the file somewhere safe, like a USB stick.';
    }
  };
  bkSave.addEventListener('click', () => runBackup(false));
  bkLoad.addEventListener('click', () => runBackup(true));
  pages.lock.append(el('div', { className: 'add-login' }, bkPw, el('div', {}, bkSave, ' ', bkLoad)), bkNote, el('div', { className: 'hint', textContent: 'Backups and sync include your filter lists and rules too.' }));

  // Help: the welcome guide again
  pages.about.append(el('div', { className: 'section-title', textContent: 'Help' }));
  const tourBtn = el('button', { className: 'btn ghost', textContent: 'Show the welcome guide' });
  tourBtn.addEventListener('click', () => { closeModal(); openTour(); });
  pages.about.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Welcome guide', el('div', { className: 'hint', textContent: 'The panic and boss keys, sound, the recovery key and updates, in one page.' })), tourBtn));

  // Shortcut reference, with the two keys that work from any app made changeable
  const editableKeys = [];
  for (const [which, label, hint] of [
    ['panicKey', 'Panic key', 'Locks and wipes from any app.'],
    ['bossKey', 'Boss key', T('Swaps to a harmless-looking document and mutes sound. Press it again to come back.')],
  ]) {
    const btn = el('button', { className: 'btn ghost small keycap', textContent: prettyKey(settings[which]), title: 'Click, then press the new key combination' });
    const reset = el('button', { className: 'btn ghost small', textContent: 'Default' });
    const note = el('div', { className: 'hint', textContent: hint });
    let capturing = false;
    const stop = async () => { capturing = false; window.removeEventListener('keydown', onKey, true); await window.sultan.pauseKeys(false); };
    const onKey = async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { await stop(); btn.textContent = prettyKey(settings[which]); return; }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return; // wait for the actual key
      const named = { ' ': 'Space', ArrowUp: null, ArrowDown: null, ArrowLeft: null, ArrowRight: null };
      // Use the physical key for letters, digits and F-keys (Alt/Shift can change e.key)
      let k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit[0-9]$/.test(e.code) ? e.code.slice(5) : /^F\d{1,2}$/.test(e.code) ? e.code
        : e.key in named ? named[e.key] : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      if (!k) return;
      const combo = [e.ctrlKey && 'CommandOrControl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
      await stop();
      const res = await window.sultan.setKey(which, combo);
      if (res.ok) { settings[which] = res.key; note.textContent = hint; toast(label + ': ' + prettyKey(res.key)); refreshKeyHints(); }
      else note.textContent = res.error;
      btn.textContent = prettyKey(settings[which]);
    };
    btn.addEventListener('click', async () => {
      if (capturing) return;
      capturing = true;
      btn.textContent = 'Press keys\u2026';
      note.textContent = 'Hold Ctrl or Alt and press a key. Esc cancels.';
      await window.sultan.pauseKeys(true);
      window.addEventListener('keydown', onKey, true);
    });
    reset.addEventListener('click', async () => {
      const res = await window.sultan.setKey(which, 'default');
      if (res.ok) { settings[which] = res.key; btn.textContent = prettyKey(res.key); note.textContent = hint; refreshKeyHints(); } else note.textContent = res.error;
    });
    const keyLabel = T(label);
    btn.id = 'key-' + which;
    const name = el('span', { id: 'key-name-' + which, textContent: keyLabel });
    btn.setAttribute('aria-labelledby', name.id + ' ' + btn.id);
    reset.setAttribute('aria-label', keyLabel + ' · ' + T('Default'));
    editableKeys.push(el('div', { className: 'row' }, el('div', { className: 'label' }, name, note), btn, reset));
  }
  pages.shortcuts.filterShortcuts = buildShortcuts(pages.shortcuts, editableKeys);

  // Erase everything now: same as the 5-wrong-passwords wipe, on purpose
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Erase Sultan' }));
  const wipePw = el('input', { type: 'password', className: 'field', placeholder: 'Your Sultan password', autocomplete: 'off' });
  const wipeBtn = el('button', { className: 'btn danger', textContent: 'Erase everything' });
  const wipeNote = el('div', { className: 'hint', textContent: 'Deletes your password, favorites, logins, Watch later list, private videos, saved tabs, settings and recovery key from this PC, then starts fresh. Make a backup first if you want to keep anything. This can\u2019t be undone.' });
  let wipeArmed = false;
  wipeBtn.addEventListener('click', async () => {
    if (!wipePw.value) { wipeNote.textContent = 'Enter your password first.'; wipePw.focus(); return; }
    if (!wipeArmed) {
      wipeArmed = true; wipeBtn.textContent = 'Click again to erase';
      setTimeout(() => { wipeArmed = false; wipeBtn.textContent = 'Erase everything'; }, 4000);
      return;
    }
    wipeBtn.disabled = true;
    const res = await window.sultan.wipeNow(wipePw.value);
    if (!res.ok) { wipeBtn.disabled = false; wipeArmed = false; wipeBtn.textContent = 'Erase everything'; wipeNote.textContent = res.error; }
  });
  pages.lock.append(el('div', { className: 'add-login' }, wipePw, el('div', {}, wipeBtn)), wipeNote);

  // About: which engine Sultan runs on (security fixes arrive with newer versions)
  const about = el('div', { className: 'hint about', textContent: 'Sultan' });
  pages.about.append(about);
  window.sultan.about().then((a) => {
    if (!a) return;
    const age = a.ageDays < 45 ? 'up to date' : 'about ' + Math.round(a.ageDays / 30) + ' months old';
    about.textContent = 'Sultan ' + a.version + '  \u00b7  Chromium ' + a.chrome + '  \u00b7  Electron ' + a.electron + ' (' + age + '). ' +
      (a.old ? 'This engine no longer gets security fixes. A Sultan update with a newer engine fixes this, and installs by itself once it is published.'
             : 'Security fixes arrive with Sultan updates, which install by themselves.');
    about.classList.toggle('warn', !!a.old);
  });
  // whether Netflix & co. can play here
  const drm = el('div', { className: 'hint about' });
  pages.about.append(drm);
  window.sultan.widevineStatus().then((w) => {
    if (!w) return;
    drm.textContent = 'Protected streaming (Widevine): ' + ({ ready: 'ready' + (w.version ? ', version ' + w.version : ''), installing: 'being set up\u2026', failed: 'could not be set up (check the internet connection, then restart Sultan)', off: 'switched off', unsupported: 'not available in this build' }[w.state] || w.state) + '.';
  }).catch(() => {});

  layout.finish();

}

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
function openWhatsNew(version) {
  openModal('Sultan ' + version.split('.').slice(0, 2).join('.'), (body) => {
    body.append(el('div', { className: 'hint', textContent: 'What\u2019s new in this update. Everything you had is still here.' }));
    const grid = el('div', { className: 'whatsnew' });
    for (const [title, text] of WHATS_NEW[version.split('.')[0]] || []) grid.append(el('div', { className: 'wn-card' }, el('b', { textContent: title }), el('span', { textContent: text })));
    const go = el('button', { className: 'btn', textContent: 'Let\u2019s go' });
    go.addEventListener('click', closeModal);
    body.append(grid, el('div', { className: 'wn-foot' }, go));
  });
}
function openTour() {
  saveSetting({ tourDone: true });
  openModal('Welcome to Sultan', (body) => {
    body.classList.add('tour');
    const card = (icon, title, text, extra) => {
      const c = el('div', { className: 'tour-card' },
        el('div', { className: 'tour-icon', innerHTML: icon }),
        el('div', { className: 'tour-text' }, el('div', { className: 'tour-title' }, title), el('div', { className: 'hint', textContent: text })));
      if (extra) c.querySelector('.tour-text').append(extra);
      return c;
    };
    const kbd = (k) => el('kbd', { className: 'tour-key', textContent: prettyKey(k) });
    const I = (d) => '<svg viewBox="0 0 24 24">' + d + '</svg>';
    body.append(el('div', { className: 'hint tour-intro', textContent: 'Five things worth knowing. You can open this again any time from Settings > Help.' }));
    body.append(card(I('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>'),
      el('span', {}, 'Panic key: ', kbd(settings.panicKey || 'CommandOrControl+Shift+X')),
      'Locks Sultan instantly and wipes the session, from any app, even when Sultan is in the background.'));
    body.append(card(I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
      el('span', {}, 'Boss key: ', kbd(settings.bossKey || 'CommandOrControl+Shift+B')),
      'Swaps to a harmless-looking document and mutes sound. Press it again to come back.'));
    body.append(card(I('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M8 12h8"/>'),
      'Private by default',
      'Ads, trackers, disguised trackers and fingerprinting are blocked from the start, and every connection uses HTTPS when the site offers it.'));
    const rec = el('button', { className: 'btn', textContent: recoverySet ? 'Recovery key: done' : 'Create recovery key' });
    rec.disabled = !!recoverySet;
    rec.addEventListener('click', () => {
      closeModal(); openModal('Settings', renderSettings);
      const title = [...document.querySelectorAll('#modal-body .section-title')].find((e) => e.textContent === 'Recovery key' || e.textContent === T('Recovery key'));
      revealSetting(title);
    });
    body.append(card(I('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/>'),
      'Make a recovery key',
      'It is the only way back in if you forget your password. Write it on paper and keep it away from this PC.', el('div', { className: 'tour-action' }, rec)));
    body.append(card(I('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>'),
      'Updates install themselves',
      'When a new version is ready you\u2019ll see \u201cSultan x.y.z is ready\u201d. Click Restart now, or it installs next time you close Sultan.'));
    const go = el('button', { className: 'btn', textContent: 'Got it' });
    go.addEventListener('click', closeModal);
    body.append(el('div', { className: 'row tour-end' }, el('div', { className: 'label' }), go));
  });
  modalCleanup = () => modalBody.classList.remove('tour');
}

function prettyKey(k) { return String(k || '').replace(/CommandOrControl|Control/g, 'Ctrl'); }
function refreshKeyHints() {
  document.getElementById('btn-lock').title = 'Lock now (' + prettyKey(settings.panicKey || 'CommandOrControl+Shift+X') + ' from anywhere)';
}

let lastLook = '';
function refreshOpenStartPages() {
  if (mode !== 'real') return;
  const look = JSON.stringify(startAppearance());
  if (lastLook === look) return;
  lastLook = look;
  const localStart = new URL('start.html', location.href).href;
  for (const { view } of tabs) {
    // Limit live previews to the app's local start page. No titles or addresses in this event.
    if (safeUrl(view).split('#')[0] !== localStart) continue;
    try {
      view.executeJavaScript(`if (location.href.split('#')[0] === ${JSON.stringify(localStart)}) {
        dispatchEvent(new CustomEvent('sultan-appearance', { detail: ${look} }));
      }`).catch(() => {});
    } catch { /* navigating away */ }
  }
}

function onSettings() {
  const compact = mode === 'real' && settings.compactTabs === true;
  if (tabsEl.classList.contains('compact') !== compact) {
    tabsEl.classList.toggle('compact', compact);
    updateStrip();
  }
  applyShellScale();
  document.documentElement.dataset.shellTheme = mode === 'real' ? visual.shellTheme : 'dark';
  SultanTheme.appearance(mode === 'real' ? settings : { animations: settings.animations });
  reportLook();
  refreshOpenStartPages();
  applySidebarSetup();
  toolbarEditor.apply(mode === 'real' ? settings.toolbarButtons : undefined);
  updateTranslateBtn();
  refreshStartPage();
  updateStartLists({ provider: engine().name });
  refreshKeyHints();
  urlEl.placeholder = 'Search ' + engine().name + ' or enter address';
  if (!quickEl.hidden) drawQuick();
  updateShield();
  applyAudio();
  for (const t of tabs) if (t.view) injectCap(t.view);
}

/* ---------- sidebar setup (Opera GX's "…" at the bottom of the sidebar) ---------- */
const SIDEBAR_ITEMS = [['control', 'btn-control', 'Sultan Control'], ['favs', 'btn-favs', 'Favorites'], ['later', 'btn-later', 'Watch later'],
  ['videos', 'btn-videos', 'Private videos'], ['logins', 'btn-logins', 'Saved logins'], ['downloads', 'btn-downloads', 'Downloads'], ['history', 'btn-history', 'History']];
function applySidebarSetup() {
  const off = new Set(settings.sidebarHide || []);
  for (const [key, id] of SIDEBAR_ITEMS) { const b = document.getElementById(id); if (b) b.classList.toggle('user-hidden', off.has(key)); }
  if (!sideSetup.hidden) drawSideSetup();
}
const sideSetup = document.getElementById('sidesetup');
const sideSetupBtn = document.getElementById('btn-sidesetup');
function drawSideSetup() {
  const off = new Set(settings.sidebarHide || []);
  const focusIndex = [...sideSetup.querySelectorAll(interactive)].indexOf(document.activeElement);
  sideSetup.replaceChildren(el('div', { className: 'section-title', textContent: 'Sidebar' }));
  for (const [key, id, label] of SIDEBAR_ITEMS) {
    const btn = document.getElementById(id);
    if (!btn || btn.hidden) continue; // not available here (e.g. in the decoy browser)
    const box = el('input', { type: 'checkbox', className: 'sw', checked: !off.has(key) });
    box.setAttribute('aria-label', T(label));
    box.addEventListener('change', () => {
      const now = new Set(settings.sidebarHide || []);
      if (box.checked) now.delete(key); else now.add(key);
      saveSetting({ sidebarHide: [...now] });
    });
    const icon = btn.querySelector('svg').cloneNode(true);
    sideSetup.append(el('label', { className: 'row' }, el('span', { className: 'ss-icon' }, icon), el('div', { className: 'label', textContent: label }), box));
  }
  if (mode !== 'real') return;
  // Workspaces, like GX's: separate sets of tabs
  sideSetup.append(el('div', { className: 'section-title', textContent: 'Workspaces' }));
  for (const w of workspaces) {
    const del = el('button', { className: 'wp-del', title: 'Remove this workspace (its tabs move to Main)', textContent: '\u2715' });
    del.addEventListener('click', (e) => { e.preventDefault(); removeWorkspace(w.id); });
    sideSetup.append(el('div', { className: 'row wp-row' }, el('div', { className: 'label', textContent: w.name }), del));
  }
  const wsInput = el('input', { className: 'field', type: 'text', placeholder: workspaces.length ? 'Another workspace' : 'e.g. Private, Work, Chill' });
  const wsAdd = el('button', { className: 'btn', textContent: 'Add' });
  const wsGo = () => { if (addWorkspace(wsInput.value)) wsInput.value = ''; };
  wsAdd.addEventListener('click', wsGo);
  wsInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') wsGo(); e.stopPropagation(); });
  sideSetup.append(el('div', { className: 'wp-add ws-add' }, wsInput, wsAdd),
    el('div', { className: 'wp-hint', textContent: workspaces.length ? 'Switch at the top of the sidebar. Each workspace keeps its own tabs.' : 'Add one and the sidebar gets workspace buttons at the top: each keeps its own tabs (Main is the one you have now).' }));
  // Sites in the sidebar, like GX's messengers
  sideSetup.append(el('div', { className: 'section-title', textContent: 'Sites in the sidebar' }));
  for (const p of panelSites) {
    const del = el('button', { className: 'wp-del', title: 'Remove from the sidebar', textContent: '\u2715' });
    del.addEventListener('click', (e) => { e.preventDefault(); removePanelSite(p.url); });
    sideSetup.append(el('div', { className: 'row wp-row' }, el('div', { className: 'label', textContent: p.title || panelHost(p.url), title: p.url }), del));
  }
  // one-click picks, like the messengers in GX's sidebar
  const quick = el('div', { className: 'wp-quick' });
  for (const [name, url] of [['Discord', 'https://discord.com/app'], ['Telegram', 'https://web.telegram.org/k/'], ['WhatsApp', 'https://web.whatsapp.com/'], ['Spotify', 'https://open.spotify.com/'], ['Twitch', 'https://www.twitch.tv/'], ['Instagram', 'https://www.instagram.com/']]) {
    if (panelSites.some((p) => p.url === url)) continue;
    const b = el('button', { type: 'button', textContent: '+ ' + name });
    b.addEventListener('click', (e) => { e.stopPropagation(); addPanelSite(url, name); });
    quick.append(b);
  }
  if (quick.childElementCount) sideSetup.append(quick);
  const input = el('input', { className: 'field', type: 'text', placeholder: 'e.g. discord.com/app' });
  const add = el('button', { className: 'btn', textContent: 'Add' });
  const go = () => { if (addPanelSite(input.value)) input.value = ''; };
  add.addEventListener('click', go);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); e.stopPropagation(); });
  const here = el('button', { className: 'btn ghost', textContent: 'Add this page' });
  here.addEventListener('click', () => { const t = current(); const u = t && !t.sleeping ? safeUrl(t.view) : ''; if (/^https?:/.test(u)) addPanelSite(u, t.title); else toast('Open a website first'); });
  sideSetup.append(el('div', { className: 'wp-add' }, input, add), el('div', { className: 'wp-add' }, here),
    el('div', { className: 'wp-hint', textContent: 'A site opens in a panel beside the page and keeps running while you browse. Right-click its icon to remove it.' }));
  if (focusIndex >= 0) sideSetup.querySelectorAll(interactive)[focusIndex]?.focus({ preventScroll: true });
}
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
function panelHost(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } }
function drawPanelButtons() {
  sidePanelsEl.replaceChildren();
  if (mode !== 'real') return;
  for (const p of panelSites) {
    const host = panelHost(p.url);
    const btn = el('button', { className: 'side-btn wp-btn', title: (p.title || host) + ' (sidebar site)' });
    const ph = el('span', { className: 'ph', textContent: (String(p.title || host).trim()[0] || '?').toUpperCase() });
    ph.style.setProperty('--h', hueOf(host));
    btn.append(ph);
    window.sultan.favicon(new URL('/favicon.ico', p.url).href).then((data) => { if (data) { const img = el('img', { alt: '' }); img.onload = () => ph.replaceWith(img); img.src = data; /* some sites send something else than a picture */ } }).catch(() => {});
    btn.classList.toggle('active', panelOpen === p.url);
    btn.classList.toggle('live', panelViews.has(p.url));
    const unread = panelUnread.get(p.url) || 0;
    if (unread) btn.append(el('i', { className: 'badge wp-badge', textContent: unread > 99 ? '99+' : String(unread) }));
    btn.dataset.url = p.url;
    btn.addEventListener('click', () => toggleWebPanel(p.url));
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); removePanelSite(p.url); });
    sidePanelsEl.append(btn);
  }
}
function savePanelSites() { window.sultan.panelsSet(panelSites).catch(() => {}); }
function addPanelSite(raw, title) {
  let url = String(raw || '').trim();
  if (!url) return false;
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') && u.hostname !== 'localhost') throw 0; url = u.href; } catch { toast('That isn\u2019t a web address'); return false; }
  if (panelSites.some((p) => p.url === url)) { toggleWebPanel(url); return true; }
  if (panelSites.length >= 8) { toast('The sidebar holds up to 8 sites'); return false; }
  panelSites.push({ url, title: String(title || panelHost(url)).slice(0, 80) });
  savePanelSites(); drawPanelButtons();
  if (!sideSetup.hidden) drawSideSetup();
  return true;
}
function removePanelSite(url) {
  panelSites = panelSites.filter((p) => p.url !== url);
  const v = panelViews.get(url);
  if (v) { v.remove(); panelViews.delete(url); }
  if (panelOpen === url) closeWebPanel();
  savePanelSites(); drawPanelButtons();
  if (!sideSetup.hidden) drawSideSetup();
}
function toggleWebPanel(url) { if (panelOpen === url) closeWebPanel(); else openWebPanel(url); }
function openWebPanel(url) {
  const site = panelSites.find((p) => p.url === url);
  if (!site) return;
  closePanel(); closeQuick();
  let v = panelViews.get(url);
  if (!v) {
    v = document.createElement('webview');
    v.setAttribute('partition', guestPartition); // same private session as your tabs: signed in once, signed in here too
    v.setAttribute('preload', new URL('guest-preload.js', location.href).href);
    v.setAttribute('allowpopups', '');
    v.src = url;
    v.addEventListener('dom-ready', () => { try { v.setAudioMuted(shouldMute()); } catch { /* gone */ } });
    v.addEventListener('did-fail-load', (e) => {
      if (!e.isMainFrame || e.errorCode === -3) return;
      const page = new URL('error.html', location.href);
      page.search = new URLSearchParams({ c: e.errorCode, d: e.errorDescription, u: e.validatedURL, ...errorTheme() }).toString();
      go(v, page.href);
    });
    v.addEventListener('page-title-updated', (e) => {
      if (panelOpen === url) document.getElementById('webpanel-title').textContent = e.title || site.title;
      // messengers put the number of unread messages in their title, e.g. "(3) Discord": shown on the sidebar button, like GX
      const m = /^\s*[(\[](\d{1,4})\+?[)\]]/.exec(e.title || '') || /\((\d{1,4})\+?\)\s*$/.exec(e.title || '');
      panelUnread.set(url, m ? Number(m[1]) : 0);
      drawPanelButtons();
    });
    wpViews.append(v);
    panelViews.set(url, v);
  }
  for (const [u, x] of panelViews) x.classList.toggle('on', u === url);
  panelOpen = url;
  document.getElementById('webpanel-title').textContent = site.title || panelHost(url);
  webPanel.style.width = (settings.panelWidth || 420) + 'px';
  webPanel.hidden = false;
  applyPanelPin();
  document.getElementById('wp-pin').focus({ preventScroll: true });
  drawPanelButtons();
  sound('open');
}
function closeWebPanel() {
  if (webPanel.hidden) return;
  const restoreFocus = webPanel.contains(document.activeElement);
  const previous = panelOpen;
  webPanel.hidden = true;
  document.getElementById('stage').classList.remove('wp-pinned');
  panelOpen = '';
  drawPanelButtons();
  if (restoreFocus) [...sidePanelsEl.children].find(button => button.dataset.url === previous)?.focus();
  sound('close');
}
const openPanelView = () => panelViews.get(panelOpen);
// Pin: the panel sits beside the page instead of over it (like GX's pinned sidebar panels)
function applyPanelPin() {
  const pinned = !!settings.panelPinned && !webPanel.hidden;
  const stage = document.getElementById('stage');
  stage.classList.toggle('wp-pinned', pinned);
  stage.style.setProperty('--wpw', webPanel.style.width || '420px');
  const handle = document.getElementById('wp-resize');
  handle.setAttribute('aria-valuemax', String(Math.max(320, Math.min(1000, stage.clientWidth - 120))));
  handle.setAttribute('aria-valuenow', String(Math.min(Number(handle.getAttribute('aria-valuemax')), parseInt(webPanel.style.width) || 420)));
  document.getElementById('wp-pin').setAttribute('aria-pressed', String(!!settings.panelPinned));
  document.getElementById('wp-pin').classList.toggle('active', !!settings.panelPinned);
  document.getElementById('wp-pin').title = settings.panelPinned ? 'Unpin: show over the page' : 'Pin: keep beside the page';
}
document.getElementById('wp-pin').addEventListener('click', async () => { await saveSetting({ panelPinned: !settings.panelPinned }); applyPanelPin(); });
document.getElementById('wp-close').addEventListener('click', closeWebPanel);
document.getElementById('wp-back').addEventListener('click', () => { const v = openPanelView(); if (v && v.canGoBack()) v.goBack(); });
document.getElementById('wp-reload').addEventListener('click', () => { const v = openPanelView(); if (v) reloadView(v); });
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
const hostOfTab = (t) => { try { const u = new URL(tabUrl(t)); return /^https?:$/.test(u.protocol) ? u.hostname : ''; } catch { return ''; } };
// Number of ads and trackers stopped on the current tab's page
let blockedCounts = {};
window.sultan.onBlockedCounts((c) => { blockedCounts = c || {}; updateShieldCount(); updateSiteCounter(); });
function updateShieldCount() {
  const t = current();
  let n = 0;
  try { n = t && !t.sleeping ? blockedCounts[t.view.getWebContentsId()] || 0 : 0; } catch { /* not ready */ }
  let badge = shield.querySelector('.count');
  if (!badge) { badge = el('span', { className: 'count' }); shield.append(badge); }
  const text = n > 999 ? '999+' : String(n);
  if (n && badge.textContent !== text) playEntrance(badge, 'bump');
  badge.textContent = text;
  badge.hidden = !n || !settings.adblock || shield.classList.contains('paused');
  badge.id = 'shield-count';
  if (badge.hidden) shield.removeAttribute('aria-labelledby');
  else shield.setAttribute('aria-labelledby', 'btn-shield shield-count');
}
async function updateShield() {
  updateShieldCount();
  const t = current();
  const host = t ? hostOfTab(t) : '';
  const paused = !!(host && settings.adblock && await window.sultan.adblockSiteGet(host));
  shield.classList.toggle('on', !!settings.adblock && !paused);
  shield.classList.toggle('paused', paused);
  shield.title = !settings.adblock ? 'Ad & tracker blocker: off' : paused ? 'Ad & tracker blocker: paused on ' + host.replace(/^www\./, '') : 'Ad & tracker blocker: on';
  updateShieldCount();
}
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
  if (t && !t.sleeping) reloadView(t.view);
});

window.sultan.onSettings((s) => { settings = s; onSettings(); });

/* ====================== theme colour + Quick setup ====================== */

let accentIndex = SultanTheme.saved();
function setAccent(i) {
  accentIndex = SultanTheme.clamp(i);
  SultanTheme.save(accentIndex);
  if (mode !== 'decoy') SultanTheme.apply(SultanTheme.ACCENTS[accentIndex]);
  refreshStartPage();
  refreshOpenStartPages();
}
SultanTheme.apply(SultanTheme.ACCENTS[accentIndex]);

const quickEl = document.getElementById('quick');
const quickBody = document.getElementById('quick-body');
const quickBtn = document.getElementById('btn-quick');

let myWallpaperThumb = '';
// shrink a picture to at most `max` pixels wide/high, as a JPEG data address (nothing leaves the PC)
function shrinkPicture(file, max, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture')); };
    img.src = url;
  });
}
const WALLPAPERS = [['grid', 'Neon grid'], ['particles', 'Particles'], ['aurora', 'Aurora'], ['rain', 'Data rain'], ['orbit', 'Orbit'], ['weave', 'Weave'], ['dunes', 'Dunes'], ['none', 'Plain']];

function wallpaperPicker() {
  const wp = el('div', { className: 'wallpapers' });
  for (const [key, label] of WALLPAPERS) {
    const b = el('button', { className: 'wp wp-' + key, title: T(label) }, el('span', { textContent: T(label) }));
    b.addEventListener('click', async () => { await saveSetting({ wallpaper: key }); markSelection(); sound('click'); });
    wp.append(b);
  }
  // your own picture (like GX's custom wallpapers): kept encrypted with your password
  if (mode === 'real') {
    const mine = el('button', { className: 'wp wp-mine' + (settings.wallpaper === 'mine' ? ' sel' : ''), textContent: 'Your picture\u2026', title: 'Use a picture from this PC' });
    mine.replaceChildren(el('span', { textContent: mine.textContent }));
    if (myWallpaperThumb) mine.style.backgroundImage = 'url("' + myWallpaperThumb + '")';
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
    mine.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try {
        const pic = await shrinkPicture(f, 1920, 0.86);
        if (!(await window.sultan.wallpaperSet(pic))) throw new Error('refused');
        myWallpaperThumb = pic;
        mine.style.backgroundImage = 'url("' + pic + '")';
        await saveSetting({ wallpaper: 'mine' });
        markSelection();
        sound('click');
        toast('Your picture is the start page wallpaper now');
      } catch { toast('That picture couldn\u2019t be used'); }
    });
    wp.append(mine, file);
  }
  function markSelection() {
    for (const button of wp.querySelectorAll('button')) {
      const active = button.classList.contains('wp-' + settings.wallpaper);
      button.classList.toggle('sel', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }
  markSelection();
  return wp;
}

const QUICK_SWITCHES = [['videoPopout', 'Pop-out button on videos'], ['tabPreviews', 'Tab previews when you hover'], ['dialPictures', 'Pictures of the sites on speed dials'], ['darkSites', 'Dark pages (sites that have a dark design)'], ['startClock', 'Clock on the Sultan page'], ['uiSounds', 'Interface sounds'], ['adblock', 'Block ads and trackers'], ['blurOnFocusLoss', 'Blur when Sultan loses focus']];
function drawQuick() {
  if (quickEl.hidden) return;
  const focusIndex = [...quickBody.querySelectorAll(interactive)].indexOf(document.activeElement);
  quickBody.replaceChildren();

  quickBody.append(el('div', { className: 'section-title', textContent: 'Theme colour' }));
  const sw = el('div', { className: 'swatches' });
  SultanTheme.ACCENTS.forEach((a, i) => {
    const label = a.custom ? T('Pick any colour') : a.name;
    const b = el('button', { className: 'swatch' + (i === accentIndex ? ' sel' : '') + (a.custom ? ' custom' : ''), textContent: label, title: label });
    b.setAttribute('aria-pressed', String(i === accentIndex));
    b.style.setProperty('--sw', a.color);
    b.style.setProperty('--sw-on', a.on);
    if (a.custom) {
      const pick = el('input', { type: 'color', value: a.color, className: 'swatch-pick' });
      pick.setAttribute('aria-label', 'Pick any accent colour');
      const use = () => { if (SultanTheme.setCustom(pick.value)) { setAccent(i); b.style.setProperty('--sw', SultanTheme.ACCENTS[i].color); b.style.setProperty('--sw-on', SultanTheme.ACCENTS[i].on); } };
      pick.addEventListener('input', use);
      pick.addEventListener('change', () => { use(); sound('click'); drawQuick(); });
      b.addEventListener('click', () => { setAccent(i); pick.click(); });
      pick.hidden = true;
      sw.append(pick);
    } else {
      b.addEventListener('click', () => { setAccent(i); sound('click'); drawQuick(); });
    }
    sw.append(b);
  });
  quickBody.append(sw);

  quickBody.append(el('div', { className: 'section-title', textContent: 'Start page wallpaper' }));
  quickBody.append(wallpaperPicker());

  const start = el('select', { ariaLabel: T('New tabs open') });
  for (const [value, text] of [['google', engine().name], ['sultan', 'Sultan page']]) start.append(el('option', { value, textContent: text, selected: settings.startPage === value }));
  start.addEventListener('change', () => saveSetting({ startPage: start.value }));
  quickBody.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'New tabs open', el('div', { className: 'hint', textContent: 'The wallpaper shows on the Sultan page.' })), start));

  // Shaders, like GX's: a look laid over web pages
  quickBody.append(el('div', { className: 'section-title', textContent: 'Page shader' }));
  const shaders = el('div', { className: 'shaders' });
  for (const [key, label] of [['none', 'Off'], ['night', 'Night'], ['mono', 'Mono'], ['vivid', 'Vivid'], ['retro', 'Retro']]) {
    const b = el('button', { className: 'shader sh-' + key + ((settings.pageFilter || 'none') === key ? ' sel' : ''), textContent: label, title: label });
    b.setAttribute('aria-pressed', String((settings.pageFilter || 'none') === key));
    b.addEventListener('click', async () => { await saveSetting({ pageFilter: key }); sound('click'); drawQuick(); });
    shaders.append(b);
  }
  quickBody.append(shaders);

  quickBody.append(el('div', { className: 'section-title', textContent: 'Quick switches' }));
  for (const [key, label] of QUICK_SWITCHES) {
    const box = el('input', { type: 'checkbox', className: 'sw', checked: !!settings[key] });
    wireSwitch(box, key, label);
    quickBody.append(el('div', { className: 'row' }, el('div', { className: 'label', textContent: label }), box));
  }

  const all = el('button', { className: 'btn ghost', textContent: 'All settings' });
  all.addEventListener('click', () => { closeQuick(); openModal('Settings', renderSettings); });
  quickBody.append(el('div', { className: 'row' }, el('div', { className: 'label' }), all));
  if (focusIndex >= 0) quickBody.querySelectorAll(interactive)[focusIndex]?.focus({ preventScroll: true });
}

function openQuick() { closePanel(); closeWebPanel(); quickEl.hidden = false; drawQuick(); document.getElementById('quick-close').focus(); quickBtn.classList.add('active'); sound('open'); }
function closeQuick() { if (quickEl.hidden) return; if (quickEl.contains(document.activeElement)) quickBtn.focus(); quickEl.hidden = true; quickBody.replaceChildren(); quickBtn.classList.remove('active'); sound('close'); }
quickBtn.addEventListener('click', () => (quickEl.hidden ? openQuick() : closeQuick()));
document.getElementById('quick-close').addEventListener('click', closeQuick);

/* ====================== interface sounds (synthesised, off by default) ====================== */

let interfaceReady = false;
function soundLevel() {
  return settings.uiSounds && mode === 'real' && !muted && !bossOn && !focusLost &&
    !document.body.classList.contains('covered')
    ? (settings.uiSoundVolume ?? 35) : 0;
}
function sound(kind) {
  const level = soundLevel();
  if (level > 0) SultanSounds.play(kind, level);
}
function manualLock() {
  dismissedSuggestions.clear();
  hideSuggest();
  mutedSites.clear();
  clearRecentlyClosed();
  SultanSounds.queueLock(soundLevel());
  window.sultan.lock();
}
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

async function showCover() {
  const t = current();
  let shot = null;
  if (t) {
    try {
      shot = await Promise.race([
        window.sultan.capture(t.view.getWebContentsId()),
        new Promise((resolve) => setTimeout(() => resolve(null), 250)),
      ]);
    } catch { /* cover without a snapshot */ }
  }
  if (!focusLost || !settings.blurOnFocusLoss) return; // came back while capturing
  const r = viewsEl.getBoundingClientRect();
  Object.assign(coverImg.style, {
    left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px',
    backgroundImage: shot ? 'url("' + shot + '")' : 'none',
  });
  document.body.classList.add('covered');
}

window.sultan.onCursor((point) => {
  SultanGlow.aim(point); peekBars(point);
  if (point && linkHint.classList.contains('on')) linkHint.classList.toggle('aside', point.y > innerHeight - 50 && point.x < innerWidth * .6); // steps out of the way
});
// Full screen (F11): the bars are hidden until the mouse touches the top or the sidebar's edge
function peekBars(point) {
  const { classList } = document.body;
  if (!classList.contains('full') || !point) return;
  const bars = document.querySelector('.toolbar').getBoundingClientRect(), side = document.querySelector('.sidebar').getBoundingClientRect();
  const right = document.documentElement.dataset.sidebar === 'right';
  if (point.y <= 2 || (right ? point.x >= innerWidth - 2 : point.x <= 1)) classList.add('peek');
  else if (classList.contains('peek') && point.y > bars.bottom + 24 && (right ? point.x < side.left - 24 : point.x > side.right + 24)) classList.remove('peek');
}
function setFullScreen(full) {
  document.body.classList.toggle('full', full);
  document.body.classList.remove('peek');
  if (full && document.activeElement === urlEl) urlEl.blur(); // or the bars would stay for typing
}
window.sultan.onFullScreen(setFullScreen);
window.sultan.onWinFocus((focused) => {
  focusLost = !focused;
  if (focused) SultanGlow.wake(); else SultanGlow.calm();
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
  document.title = on ? 'Q3 Budget Review' : mode === 'decoy' ? 'Browser' : 'Sultan';
  if (on) { closeModal(); closePanel(); closeQuick(); hideSuggest(); closePictureInPicture(); }
  applyAudio();
});

// A picture-in-picture video floats above every app, so the boss key closes it too
function closePictureInPicture() {
  for (const t of tabs) {
    try { t.view.executeJavaScript('document.pictureInPictureElement && document.exitPictureInPicture()').catch(() => {}); } catch { /* not ready */ }
  }
}

// Fresh start (Ctrl+Shift+Delete): closes every tab and forgets cookies, cache and this session's
// history, without locking. Favorites, logins and Watch later stay.
async function freshStart() {
  dismissedSuggestions.clear();
  hideSuggest();
  pageFind.close(false); pageSnapshot.cancel(); commandPalette.close();
  const old = tabs.slice();
  mutedSites.clear();
  history.length = 0;
  keepHistorySoon();
  clearRecentlyClosed();
  for (const t of old) { try { t.view?.remove(); t.tab.remove(); } catch { /* gone */ } }
  tabs = [];
  activeId = null;
  closePanel();
  await window.sultan.freshStart();
  newTab();
  toast('Fresh start: tabs closed, cookies and history cleared');
}

/* ====================== hotkeys (sent from the main process) ====================== */

const HOTKEYS = {
  palette: () => commandPalette.open(),
  snapshot: () => pageSnapshot.open(),
  downloads: () => { closeModal(); openPanel('downloads', T('Downloads'), renderDownloads); },
  'new-tab': () => newTab(),
  'close-tab': () => { if (activeId) { closeTab(activeId); if (document.activeElement !== urlEl) focusPage(); } },
  'focus-url': () => { urlEl.focus(); urlEl.select(); },
  'next-tab': () => cycleTab(1),
  'prev-tab': () => cycleTab(-1),
  pip: togglePip,
  theater: toggleTheater,
  slower: () => changeSpeed(-0.25),
  faster: () => changeSpeed(0.25),
  mute: toggleMute,
  reload: () => { const t = current(); if (t) { if (t.sleeping) wakeTab(t); else move(t, () => reloadView(t.view)); } },
  'hard-reload': () => { const t = current(); if (!t) return; if (t.sleeping || failedPage(safeUrl(t.view))) HOTKEYS.reload(); else move(t, async () => { if (!(await window.sultan.formReload(guestId(t)))) t.view.reloadIgnoringCache(); }); },
  home: () => document.getElementById('btn-home').click(),
  'find-next': () => pageFind.next(1),
  'find-prev': () => pageFind.next(-1),
  'save-page': savePage,
  'view-source': () => { const u = current() && safeUrl(current().view); if (/^https?:/.test(u)) newTab('view-source:' + u); },
  devtools: () => { const t = current(); if (t && !t.sleeping) window.sultan.devtools(t.view.getWebContentsId()); },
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
  back: () => { const t = current(); if (t && t.view.canGoBack()) move(t, () => t.view.goBack()); },
  forward: () => { const t = current(); if (t && t.view.canGoForward()) move(t, () => t.view.goForward()); },
  'reopen-tab': () => { const c = closedTabs.at(-1); if (c) reopenClosed(c.id); else toast('No closed tab to reopen'); },
  'save-video': () => saveVideo(),
  print: () => printPage(),
  translate: () => toggleTranslate(),
  reader: () => toggleReader(),
  'open-blocked': () => { if (lastBlockedPopup) { newTab(lastBlockedPopup); lastBlockedPopup = ''; } },
};
for (let n = 1; n <= 9; n++) {
  HOTKEYS['tab-' + n] = () => { const list = tabs.filter((x) => inWs(x)); const t = n === 9 ? list[list.length - 1] : list[n - 1]; if (t) { activate(t.id); focusPage(); } };
}
// The same pinch, when the engine gives it to the window instead of the page (see guest-preload.js)
let pinched = 0;
window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey || e.target.localName !== 'webview' || e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50) return;
  pinched += e.deltaY;
  if (Math.abs(pinched) < 25) return;
  const t = tabs.find((x) => x.view === e.target);
  if (t && !bossOn) zoom(pinched < 0 ? 1 : -1, t);
  pinched = 0;
}, { passive: true });
window.sultan.onWheelZoom((id, way) => { const t = tabs.find((x) => { try { return x.view.getWebContentsId() === id; } catch { return false; } }); if (t && !bossOn) zoom(way, t); });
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

function drawMini() {
  const focused = document.activeElement;
  const title = document.getElementById('mp-title');
  const hidePlayer = !miniSrc || bossOn;
  const hideNext = hidePlayer || miniSources.length < 2;
  const canMoveFocus = !bossOn && document.hasFocus() &&
    !document.body.matches('.boss, .covered, .modal, .plain');
  function moveFocus(targets) {
    for (const target of targets) {
      if (!target || target.disabled || target.hidden || !target.getClientRects().length) continue;
      target.focus({ preventScroll:true });
      if (document.activeElement === target) break;
    }
  }
  // Focus the surviving control before a visibility change can defer blur.
  // Never bring the ordinary shell address into focus during boss/lock.
  if (canMoveFocus) {
    if (hidePlayer && [miniPlay, title, miniNext].includes(focused)) moveFocus([urlEl]);
    else if (hideNext && focused === miniNext) {
      if (!miniBusy) miniPlay.disabled = false;
      moveFocus(miniBusy ? [title, urlEl] : [miniPlay, title, urlEl]);
    }
  }
  miniEl.hidden = hidePlayer;
  miniNext.hidden = hideNext;
  if (miniEl.hidden) return;
  miniEl.classList.toggle('paused', miniSrc.paused);
  // Move focus before disabling Play. Native blur/focusout from a disabled
  // button can be deferred until a later rendering update; do not make
  // keyboard continuity depend on that event or its recovery microtask.
  if (miniBusy && document.activeElement === miniPlay && canMoveFocus) {
    moveFocus([title, miniNext, urlEl]);
  }
  miniPlay.disabled = miniBusy;
  miniPlay.title = T(miniSrc.paused ? 'Play' : 'Pause');
  miniPlay.setAttribute('aria-label', miniPlay.title + ' · ' + miniSrc.title);
  title.title = T('Go to it');
  title.setAttribute('aria-label', title.title + ' · ' + miniSrc.title);
  document.querySelector('#mp-title span').textContent = miniSrc.title;
  if (!miniNext.hidden) {
    const next = miniSources[(miniSources.indexOf(miniSrc) + 1) % miniSources.length];
    // The title contains site text; translate only the action fragments.
    miniNext.translate = false;
    miniNext.title = T('Mini player') + ' · ' + T('Next (Enter)') + ' · ' + next.title;
    miniNext.setAttribute('aria-label', miniNext.title);
    if (miniPlay.nextSibling !== miniNext) miniPlay.after(miniNext);
  }
}
function scanMini() {
  const sources = [];
  function add(view, source, tab) {
    try {
      if (shouldMute() || (tab ? tab.tabMuted || mutedSites.has(audioHost(tab)) : view.isAudioMuted())) return;
      const url = view.getURL();
      const saved = miniPaused.get(view);
      const paused = saved && saved.url === url && Date.now() - saved.at < 1800000;
      const audible = tab?.playing || view.isCurrentlyAudible();
      if (!audible && !paused) return;
      // Chromium can report residual audio briefly after pause.
      if (audible && paused && Date.now() - saved.at > 1500) miniPaused.delete(view);
      sources.push({ ...source, title: source.title || view.getTitle() || panelHost(source.panel), view, url, paused: !!paused && miniPaused.has(view) });
    } catch { /* detached or loading */ }
  }
  for (const [panel, view] of panelViews) {
    if (panelOpen !== panel) add(view, { panel });
  }
  for (const t of tabs) {
    if (!t.sleeping && t.id !== activeId) add(t.view, { id:t.id, title:t.title || T('Playing') }, t);
  }
  miniSources = sources;
  miniSrc = sources.find(s => s.view === miniSrc?.view) || sources[0] || null;
  drawMini();
}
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
function closeGxMenu() {
  if (gxMenu.hidden) return;
  if (gxMenu.contains(document.activeElement)) crestEl.focus();
  gxMenu.hidden = true;
  crestEl.classList.remove('open');
  crestEl.setAttribute('aria-expanded', 'false');
}
gxMenu.addEventListener('keydown', e => {
  if (e.key === 'Tab') { closeGxMenu(); return; }
  const options = [...gxMenu.querySelectorAll('button')].filter(b => b.offsetWidth);
  const i = options.indexOf(document.activeElement);
  const dest = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: options.length - 1 }[e.key];
  if (!Number.isInteger(dest)) return;
  e.preventDefault();
  options[(dest + options.length) % options.length].focus();
});
// Take the committed guest URL at invocation time. The address field may contain
// an unfinished search and the cached tab title may belong to a previous page.
function pageToCopy() {
  const view = current()?.view;
  if (!view || mode !== 'real' || bossOn) return null;
  try {
    const url = new URL(safeUrl(view));
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

async function copyPage(markdown) {
  const url = pageToCopy();
  if (!url) return toast('Not available.');
  let title = '';
  try { title = current().view.getTitle().replace(/\s+/gu, ' ').trim(); } catch { /* use the URL */ }
  let text = title && title !== url ? title + '\n' + url : url;
  if (markdown) {
    // Escape Markdown punctuation in the label and preserve literal URL parentheses.
    const label = (title || url).replace(/[\\[\]()*_<>~&\x60]/g, '\\$&');
    const href = url.replace(/[()&]/g, '\\$&');
    text = '[' + label + '](' + href + ')';
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied');
  } catch { toast('Copy failed'); }
}

// Only an explicit menu or palette command creates a QR image of the committed URL.
function showPageQR() {
  const url = pageToCopy();
  if (!url) return toast('Not available.');
  const view = current().view;
  const modules = LocalQR.encode(url);
  if (!modules) return toast('Not available.');
  const size = modules.length + 8; // four-module quiet zone on every side
  const scale = Math.max(2, Math.floor(400 / size));
  const canvas = el('canvas', { id: 'page-qr', width: size * scale, height: size * scale });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', T('QR code'));
  Object.assign(canvas.style, {
    display: 'block', margin: '0 auto', maxWidth: '100%', height: 'auto',
    backgroundColor: '#fff', imageRendering: 'pixelated', forcedColorAdjust: 'none',
  });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  modules.forEach((row, y) => row.forEach((value, x) => {
    if (value) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
  }));
  const shownUrl = el('p', { textContent: url, dir: 'ltr' });
  Object.assign(shownUrl.style, { overflowWrap: 'anywhere', userSelect: 'text', textAlign: 'start' });
  openModal(T('QR code'), body => {
    body.append(canvas, shownUrl);
    const navigate = e => { if (e.isMainFrame) closeModal(); };
    view.addEventListener('did-start-navigation', navigate);
    view.addEventListener('did-navigate-in-page', navigate);
    modalCleanup = () => {
      view.removeEventListener('did-start-navigation', navigate);
      view.removeEventListener('did-navigate-in-page', navigate);
      canvas.width = canvas.height = 0;
      shownUrl.textContent = '';
    };
  });
}

function menuEntries(collect) {
  const real = mode === 'real';
  const item = (label, keys, fn, opts = {}) => {
    if (collect) collect(label, keys, fn);
    const b = el('button', { className: 'gm-item' + (opts.danger ? ' danger' : ''), type: 'button' }, el('span', { textContent: label }), el('kbd', { textContent: keys || '' }));
    b.addEventListener('click', () => { closeGxMenu(); fn(); });
    return b;
  };
  const sep = () => el('div', { className: 'gm-sep' });
  const vbtn = (label, keys, fn) => {
    if (collect) collect(label, keys, fn);
    const b = el('button', { className: 'gm-vbtn', type: 'button', textContent: label, title: label + ' (' + keys + ')' }); b.addEventListener('click', () => { closeGxMenu(); fn(); }); return b; };
  return [
    el('div', { className: 'gm-head' }, el('b', { textContent: 'SULTAN' }), el('span', { textContent: real ? T('Private by default') : T('Browser') })),
    item('New tab', 'Ctrl+T', () => newTab()),
    item('Reopen closed tab', 'Ctrl+Shift+T', () => HOTKEYS['reopen-tab']()),
    item('Search in tabs', 'Ctrl+Space', openTabSearch),
    ...(real ? [item(T('Paste and open'), '', pasteAndGo)] : []),
    item('Command palette', 'Ctrl+K', () => commandPalette.open()),
    ...(real ? [item('Page snapshot', 'Ctrl+Shift+S', () => pageSnapshot.open())] : []),
    sep(),
    ...(pageToCopy() ? [
      item(T('Copy title and URL'), '', () => copyPage(false)),
      item(T('Copy title and URL') + ' (Markdown)', '', () => copyPage(true)),
      item(T('QR code'), '', showPageQR),
    ] : []),
    item('Translate page', '', () => toggleTranslate(true)),
    item('Reader mode', '', () => toggleReader()),
    item('Print\u2026', 'Ctrl+P', () => printPage()),
    sep(),
    // video tools for the video on this page, wherever it sits (also inside embedded players)
    el('div', { className: 'gm-video', id: 'gm-video', hidden: true },
      el('div', { className: 'gm-label', textContent: 'Video on this page' }),
      el('div', { className: 'gm-vrow' },
        vbtn('Theater', 'Alt+T', () => toggleTheater()), vbtn('Pop-out', 'Alt+P', () => togglePip()), vbtn('Loop', 'Alt+R', () => abLoop())),
      el('div', { className: 'gm-vrow' },
        vbtn('\u2212 Speed', 'Alt+[', () => changeSpeed(-0.25)), vbtn('Speed +', 'Alt+]', () => changeSpeed(0.25)), vbtn('Save', 'Alt+D', () => saveVideo())),
      sep()),
    item('Favorites', '', () => document.getElementById('btn-favs').click()),
    item('History', 'Ctrl+H', () => document.getElementById('btn-history').click()),
    item('Downloads', 'Ctrl+J', () => document.getElementById('btn-downloads').click()),
    ...(real ? [item('Private videos', '', () => document.getElementById('btn-videos').click()), item('Saved logins', '', () => document.getElementById('btn-logins').click())] : []),
    sep(),
    // the decoy browser has none of these: they would show what this browser really is
    ...(real ? [
      item('Sultan Control', '', () => document.getElementById('btn-control').click()),
      item('Quick setup (look and colour)', '', () => openQuick()),
      item('Settings', '', () => document.getElementById('btn-settings').click()),
      item('Welcome guide', '', () => openTour()),
      sep()] : []),
    item('Lock Sultan', 'Ctrl+Shift+X', manualLock),
    item('Close Sultan', 'Alt+F4', () => window.sultan.quit(), { danger: true }),
  ];
}
function openGxMenu() {
  closeQuick(); closePanel();
  gxMenu.replaceChildren(...menuEntries());
  for (const button of gxMenu.querySelectorAll('button')) button.setAttribute('role', 'menuitem');
  gxMenu.hidden = false;
  crestEl.setAttribute('aria-expanded', 'true');
  gxMenu.querySelector('button').focus();
  crestEl.classList.add('open');
  // show the video tools only when this page (or a player embedded in it) has a video
  runInVideoFrame('true').then((r) => { const box = document.getElementById('gm-video'); if (box && r && r.found && !gxMenu.hidden) box.hidden = false; });
  sound('open');
}
crestEl.addEventListener('click', (e) => { e.stopPropagation(); if (gxMenu.hidden) openGxMenu(); else closeGxMenu(); });
document.addEventListener('mousedown', (e) => { if (!gxMenu.hidden && !gxMenu.contains(e.target) && !crestEl.contains(e.target)) closeGxMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !gxMenu.hidden) { e.preventDefault(); closeGxMenu(); } });
window.addEventListener('blur', closeGxMenu);
window.sultan.onOpenTab((url) => newTab(url || START_PAGE, { opener: current() }));
// `from` is the page the link was on: you may have switched tabs since the click
window.sultan.onTabWasDownload((id) => { const t = tabs.find((x) => guestId(x) === id); if (t && tabs.length > 1) closeTab(t.id, []); });
window.sultan.onOpenTabBehind((url, from, extra) => newTab(url || START_PAGE, { extra,
  opener: tabs.find((x) => { try { return x.view.getWebContentsId() === from; } catch { return false; } }) || current(), background: true }));
window.sultan.onToast(toast);

// Popups to other sites are blocked; Alt+O opens the most recent one if it was something you wanted
let lastBlockedPopup = '';
/* ---------- frozen pages: offer to wait or reload ---------- */
const hangBar = document.getElementById('hangbar');
function updateHangBar() {
  const t = current();
  hangBar.hidden = !(t && t.hung && !t.hangWaiting);
}
window.sultan.onTabHung((wcId, hung) => {
  const t = tabs.find((x) => { try { return x.view.getWebContentsId() === wcId; } catch { return false; } });
  if (!t) return;
  t.hung = hung;
  if (!hung) t.hangWaiting = false;
  updateHangBar();
});
// Electron doesn't report frozen embedded pages reliably, so Sultan checks the tab you're looking at
// itself: a tiny question every 3 seconds; no answer within 5 seconds means the page is stuck.
function pingActiveTab() {
  const t = current();
  if (!t || t.sleeping || t.pingPending || document.hidden) return;
  try { if (t.view.isLoading() || !/^https?:/.test(t.view.getURL())) return; } catch { return; }
  t.pingPending = true;
  let answered = false;
  Promise.resolve().then(() => t.view.executeJavaScript('1')).catch(() => {}).then(() => {
    answered = true; t.pingPending = false;
    if (t.hung) { t.hung = false; t.hangWaiting = false; updateHangBar(); }
  });
  setTimeout(() => { if (!answered && tabs.includes(t)) { t.hung = true; updateHangBar(); } }, 5000);
}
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
window.sultan.onAdPageBlocked((wcId, url, code) => {
  const t = tabs.find((x) => { try { return x.view.getWebContentsId() === wcId; } catch { return false; } });
  if (!t) return;
  const page = new URL('error.html', location.href);
  page.search = new URLSearchParams({ c: code, d: '', u: url, ...errorTheme() }).toString();
  go(t.view, page.href);
});

window.sultan.onPopupBlocked((url, wcId) => {
  // A pop-up that turned into another site on the way: its empty tab goes too
  const empty = wcId && tabs.find((t) => guestId(t) === wcId);
  if (empty && tabs.length > 1) closeTab(empty.id);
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


// Ctrl+A selects text in fields, not the whole window
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a' && !e.target.closest?.('input, textarea, [contenteditable]')) e.preventDefault();
});

/* ====================== start ====================== */

(async function boot() {
  const init = await window.sultan.init();
  mode = init.mode;
  guestPartition = init.partition;
  extensionsOn = init.extensionsOn;
  if (extensionsOn) window.sultan.extButtons().then(drawExtensionButtons);
  settings = init.settings;
  favorites = init.favorites;
  window.sultan.laterList().then((l) => { watchLater = l; refreshStartPage(); });
  window.sultan.videosList().then((l) => { privateVideos = l; });
  duressSet = init.duressSet;
  recoverySet = !!init.recoverySet;

  START_PAGE = computeStartPage();
  if (mode === 'real') blackStartPageOnce();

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
    // ... and no text, tooltip or label names Sultan, in any language
    const plainName = (s) => s.replace(/SULTAN/g, 'BROWSER').replace(/^Sultan/, 'Browser').replace(/Sultan/g, /^en/.test(SULTAN_LANG) ? 'the browser' : 'Browser');
    const say = window.T;
    window.T = Object.assign((s) => plainName(say(s)), say);
    sultanTranslateDom(Object.assign(plainName, { size: 1 }), document.body);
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
  if (mode === 'real') { playEntrance(crestEl.querySelector('.logo'), 'unlocked'); SultanGlow.sweep(); }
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

  // Links you clicked in other programs while Sultan was closed or locked
  for (const url of await window.sultan.linksWaiting() || []) newTab(url);

  // Tell Sultan which tabs are open, so they can be reopened next time (only used with the switch on)
  if (mode === 'real') {
    let lastReport = '';
    setInterval(() => {
      const list = tabs.map((t) => ({ url: tabUrl(t), title: t.title, active: t.id === activeId, pinned: !!t.pinned, group: t.group || undefined, ws: t.ws || 0 }));
      const sig = JSON.stringify(list);
      if (sig !== lastReport) { lastReport = sig; window.sultan.reportTabs(list); }
    }, 1000);
  }
})();



/* ---------- printing, reader mode ---------- */
async function savePage() {
  const t = current();
  if (bossOn || mode !== 'real' || !t?.view || t.sleeping || !/^https?:/.test(safeUrl(t.view))) return;
  try {
    const result = await window.sultan.exportPage(t.view.getWebContentsId(), 'html', {});
    if (result !== null && feedbackAllowed()) toast(result ? T('Saved: ') + 'HTML' : 'Could not save');
  } catch { if (feedbackAllowed()) toast('Not available.'); }
}
function printPage() {
  const t = current();
  if (bossOn || !t?.view || t.sleeping || !modalEl.hidden || document.querySelector('dialog[open]')) return;
  const view = t.view;
  let id;
  try { id = view.getWebContentsId(); } catch { return; }
  const url = safeUrl(view);
  const initialMode = mode;
  const feedbackAllowed = () => !bossOn && mode === initialMode && t.view === view && view.isConnected;
  const pages = el('input', { className:'field', id:'print-pages', dir:'ltr',
    placeholder:T('All'), autocomplete:'off' });
  const margin = el('select', { className:'field', id:'print-margin' });
  for (const value of SultanPrint.margins) {
    margin.append(el('option', { value, textContent:value === 'default' ? T('Default') : value + ' px' }));
  }
  const row = (label, control) => el('label', { className:'row' },
    el('span', { className:'label', textContent:T(label) }), control);
  const example = el('div', { className:'hint', id:'print-example', dir:'ltr', textContent:'1, 3-5, 8' });
  // Keep the live region mounted before input starts so a screen reader can
  // announce the transition to an invalid range. Reuse translated UI keys.
  const error = el('div', { className:'hint', id:'print-error', textContent:'' });
  error.setAttribute('role', 'status');
  error.setAttribute('aria-atomic', 'true');
  pages.setAttribute('aria-label', T('Pages'));
  pages.setAttribute('aria-describedby', example.id + ' ' + error.id);
  pages.setAttribute('aria-invalid', 'false');
  const submit = el('button', { type:'submit', id:'print-submit', className:'btn', textContent:T('Print…') });
  const cancel = el('button', { type:'button', id:'print-cancel', className:'btn ghost', textContent:T('Cancel') });
  cancel.onclick = closeModal;
  const actions = el('div', { className:'row print-actions' }, submit);
  const pdf = el('button', { type:'button', id:'save-pdf', className:'btn', textContent:T('Save') + ' PDF' });
  const html = el('button', { type:'button', id:'save-html', className:'btn ghost', textContent:T('Save') + ' HTML' });
  if (mode === 'real' && /^https?:\/\//i.test(url)) actions.append(pdf, html);
  actions.append(cancel);
  const form = el('form', { id:'print-form' }, row('Pages',pages), example, error, row('Margins',margin), actions);
  const request = () => ({ pages:pages.value, margin:margin.value });
  pages.oninput = () => {
    const invalid = !SultanPrint.options(request());
    pages.setAttribute('aria-invalid', String(invalid));
    submit.disabled = pdf.disabled = invalid;
    const message = invalid ? T('Pages') + ': ' + T('Try again') : '';
    if (error.textContent !== message) error.textContent = message;
  };
  form.onsubmit = event => { event.preventDefault(); send('print'); };
  pdf.onclick = () => send('pdf');
  html.onclick = () => send('html');
  async function send(format) {
    const settings = format === 'html' ? {} : request();
    if (!form.isConnected || !SultanPrint.options(settings)) return;
    closeModal();
    try {
      if (bossOn || current() !== t || t.view !== view || t.sleeping || url !== safeUrl(view) ||
          id !== view.getWebContentsId()) return;
      if (format === 'print') {
        if (!await window.sultan.print(id, settings) && feedbackAllowed()) toast('Not available.');
        return;
      }
      const result = await window.sultan.exportPage(id, format, settings);
      if (result !== null && feedbackAllowed() && mode === 'real') {
        toast(result ? T('Saved: ') + format.toUpperCase() : 'Could not save');
      }
    } catch { if (feedbackAllowed()) toast('Not available.'); }
  }
  openModal(T('Print…'), body => {
    body.append(form);
    const navigate = e => { if (e.isMainFrame) closeModal(); };
    view.addEventListener('did-start-navigation', navigate);
    view.addEventListener('did-navigate-in-page', navigate);
    modalCleanup = () => {
      view.removeEventListener('did-start-navigation', navigate);
      view.removeEventListener('did-navigate-in-page', navigate);
    };
  });
  pages.focus();
}
async function toggleReader() {
  const t = current();
  if (!t || t.sleeping || !/^https?:/.test(safeUrl(t.view))) { toast('Reader mode works on articles on websites'); return; }
  let id = 0;
  try { id = t.view.getWebContentsId(); } catch { return; }
  const r = await window.sultan.readerToggle(id);
  if (r && r.none) toast('No article found on this page for reader mode');
}

/* ---------- translating pages (like Chrome's translate button) ---------- */
const trBtn = document.getElementById('btn-translate');
const langBase = (l) => String(l || '').toLowerCase().split(/[-_]/)[0];
let trTarget = { to: 'en-US', name: 'English' };
// Remember picker choices for this window only. No page text leaves on language detection.
const sessionTargets = new Map();
async function refreshTranslateTarget() {
  try {
    const next = await window.sultan.translateInfo();
    if (next && next.to !== trTarget.to) sessionTargets.clear();
    if (next) trTarget = next;
  } catch { /* keep */ }
  updateTranslateBtn();
}
function updateTranslateBtn() {
  if (!trBtn) return;
  const t = current();
  const web = t && !t.sleeping && /^https?:/.test(safeUrl(t.view));
  const foreign = web && t.pageLang && langBase(t.pageLang) !== langBase(trTarget.to) && !/^(und|zxx|mul)$/i.test(t.pageLang);
  trBtn.hidden = !(web && (t.translated || (settings.translateOffer !== false && foreign)));
  trBtn.classList.toggle('on', !!(t && t.translated === 'done'));
  trBtn.classList.toggle('busy', !!(t && t.translated === 'working'));
  trBtn.title = t && t.translated === 'done' ? T('Show original') : T('Translate this page into') + ' ' + trTarget.name;
}
function toggleTranslate(choose = false) {
  const t = current();
  if (bossOn || !t || t.sleeping || !/^https?:/.test(safeUrl(t.view))) { toast('Only web pages can be translated'); return; }
  if (t.translated) { t.view.send('sultan:translate-restore'); t.translated = ''; updateTranslateBtn(); return; }
  const view = t.view;
  const url = safeUrl(view);
  const source = langBase(t.pageLang);
  const remember = /^[a-z]{2,3}$/.test(source) && !['und','zxx','mul'].includes(source);
  const { LANGUAGES, CODES } = window.SultanI18n;
  function start(to) {
    if (bossOn || current() !== t || t.view !== view || t.sleeping || t.translated ||
        safeUrl(view) !== url || !CODES.includes(to)) return;
    t.translated = 'working';
    updateTranslateBtn();
    view.send('sultan:translate', { to });
  }
  // The address bar and the native "Translate to [language]" command keep their default.
  if (!choose) return start(trTarget.to);
  const target = sessionTargets.get(source) || trTarget.to;
  const pick = el('select', { id: 'page-translate-target', className: 'notranslate', dir: 'auto',
    ariaLabel: T('Translate this page into') });
  for (const [code, name] of LANGUAGES) {
    pick.append(el('option', { value: code, textContent: name, lang: code, selected: code === target }));
  }
  openModal(T('Translate page'), body => {
    const cancel = el('button', { type: 'button', className: 'btn ghost', textContent: T('Cancel') });
    const submit = el('button', { type: 'submit', className: 'btn' }, T('Translate this page'),
      ' · ', el('bdi', { className: 'notranslate', textContent: 'Google Translate' }));
    const form = el('form', {},
      el('div', { className: 'row' }, el('label', { htmlFor: pick.id, textContent: T('Translate this page into') }), pick),
      el('div', { className: 'row end' }, cancel, submit));
    cancel.onclick = closeModal;
    form.onsubmit = event => {
      event.preventDefault();
      if (!form.isConnected || !CODES.includes(pick.value)) return;
      const to = pick.value;
      closeModal();
      if (current() !== t || t.view !== view || safeUrl(view) !== url) return;
      if (remember) sessionTargets.set(source, to);
      start(to);
    };
    // Never carry confirmation across a reload, even at the same address.
    const dismiss = () => { if (form.isConnected) closeModal(); };
    view.addEventListener('did-start-navigation', dismiss);
    modalCleanup = () => view.removeEventListener('did-start-navigation', dismiss);
    body.append(form);
  });
  pick.focus();
}
function onTranslateMessage(view, channel, arg) {
  const t = tabs.find((x) => x.view === view);
  if (!t) return;
  if (channel === 'page-lang') t.pageLang = typeof arg === 'string' ? arg : '';
  else if (arg && arg.state === 'done') t.translated = 'done';
  else if (arg && arg.state === 'failed') { t.translated = ''; if (t === current()) toast('Translation didn\u2019t work. Check the internet connection and try again.'); }
  else if (arg && arg.state === 'off') t.translated = '';
  if (t === current()) updateTranslateBtn();
}
if (trBtn) trBtn.addEventListener('click', (e) => { e.preventDefault(); toggleTranslate(); });
refreshTranslateTarget();

/* ---------- language (Sultan's own texts) ---------- */
function renderLanguageRows(body) {
  body.append(el('div', { className: 'section-title', textContent: 'Language' }));
  const pick = el('select', { className: 'notranslate', ariaLabel: T('Sultan’s language') });
  const target = el('select', { className: 'notranslate', ariaLabel: T('Translate pages into') });
  const note = el('div', { className: 'hint', textContent: 'Menus, settings and Sultan\u2019s pages. Chrome\u2019s own parts (the PDF viewer, printing, spelling) switch after a restart.' });
  const restart = el('button', { className: 'btn small', textContent: 'Restart now', hidden: true });
  restart.addEventListener('click', () => window.sultan.restart());
  window.sultan.languages().then((info) => {
    if (!info) return;
    const sysName = (info.languages.find((l) => l[0] === info.system) || [])[1] || info.system;
    pick.append(el('option', { value: 'auto', textContent: 'Windows language (' + sysName + ')', selected: (settings.language || 'auto') === 'auto' }));
    target.append(el('option', { value: '', textContent: 'Same as Sultan', selected: !settings.translateTo }));
    for (const [code, name] of info.languages) {
      pick.append(el('option', { value: code, textContent: name, selected: settings.language === code }));
      target.append(el('option', { value: code, textContent: name, selected: settings.translateTo === code }));
    }
    // the two "automatic" choices are Sultan's own words, so they get translated
    pick.options[0].classList.remove('notranslate'); target.options[0].classList.remove('notranslate');
    pick.options[0].textContent = T('Windows language') + ' (' + sysName + ')';
    target.options[0].textContent = T('Same as Sultan');
  });
  pick.addEventListener('change', async () => {
    await saveSetting({ language: pick.value });
    note.textContent = T('Restart Sultan to see everything in the new language.');
    restart.hidden = false;
    refreshTranslateTarget();
  });
  target.addEventListener('change', async () => { await saveSetting({ translateTo: target.value }); refreshTranslateTarget(); });
  body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Sultan\u2019s language', note), pick, restart));
  body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Translate pages into', el('div', { className: 'hint', textContent: 'The language the translate button turns pages into.' })), target));
}

/* ---------- addresses and cards (autofill) ---------- */
function openAddressesAndCards() {
  if (mode !== 'real') return;
  closePanel(); closeQuick();
  openModal('Settings', renderSettings);
  setTimeout(() => { const s = document.getElementById('af-section'); revealSetting(s); }, 50);
}
/* ---------- site permissions: camera, microphone, location, notifications ---------- */
const PERM_NAMES = { camera: 'camera', microphone: 'microphone', geolocation: 'your location', notifications: 'notifications', 'clipboard-read': 'your clipboard', midi: 'MIDI devices' };
const permQueue = []; // { id, wcId, host, kinds }
const permbar = document.getElementById('permbar');
function permText(req) {
  if (req.file) return [el('b', { className: 'notranslate', textContent: req.host }), ' ' + T('wants to change the file') + ' ', el('b', { className: 'notranslate', textContent: req.file })];
  const list = req.kinds.map((k) => T(PERM_NAMES[k] || k));
  const what = list.length > 1 ? list.slice(0, -1).join(', ') + ' ' + T('and') + ' ' + list[list.length - 1] : list[0];
  return [el('b', { className: 'notranslate', textContent: req.host }), ' ' + T('wants to use') + ' ' + what];
}
function showPermbar() {
  const t = current();
  const req = t && permQueue.find((r) => { try { return r.wcId === t.view.getWebContentsId(); } catch { return false; } });
  if (!req) { permbar.hidden = true; permbar.dataset.id = ''; return; }
  permbar.dataset.id = String(req.id);
  document.getElementById('permbar-text').replaceChildren(...permText(req));
  permbar.hidden = false;
}
function answerPerm(allow) {
  const id = Number(permbar.dataset.id);
  const i = permQueue.findIndex((r) => r.id === id);
  if (i < 0) return;
  permQueue.splice(i, 1);
  window.sultan.permAnswer(id, allow, true);
  showPermbar();
}
document.getElementById('permbar-allow').addEventListener('click', () => answerPerm(true));
document.getElementById('permbar-block').addEventListener('click', () => answerPerm(false));
/* ---------- questions from pages (page-asks.js) ---------- */
const askQueue = [];
let asking = false;
const askButton = (className, text, onclick, extra = {}) => { const b = el('button', { className, textContent: text, ...extra }); b.addEventListener('click', onclick); return b; };
const ASKS = {
  leave: (q, answer) => ['Leave this page?', [el('div', { className: 'hint', textContent: 'What you typed here may be lost.' }),
    el('div', { className: 'ask-buttons' }, askButton('btn stay-page', 'Stay', () => answer(null)), askButton('btn ghost leave-page', 'Leave', () => answer(true)))]],
  // alert, confirm and prompt of the page you are looking at
  talk: (q, answer) => {
    const field = q.type === 'prompt' ? el('input', { className: 'field', id: 'talk-field', value: q.value, autocomplete: 'off', translate: false, dir: 'auto', ariaLabel: q.text.trim().slice(0, 200) || q.site || T('Site information') }) : null;
    const quiet = el('input', { type: 'checkbox', id: 'talk-quiet' });
    const give = (yes) => answer({ yes, quiet: quiet.checked, value: yes && field ? field.value : null });
    const form = el('form', {}, el('div', { className: 'talk-text', id: 'page-ask-detail', translate: false, dir: 'auto', textContent: q.text }), field || '',
      q.again ? el('label', { className: 'talk-quiet' }, quiet, el('span', { textContent: 'No more messages from this page' })) : '',
      el('div', { className: 'ask-buttons page-dialog-actions' }, el('button', { className: 'btn', id: 'talk-ok', textContent: 'OK' }), q.type === 'alert' ? '' : askButton('btn ghost', 'Cancel', () => give(false), { type: 'button' })));
    form.addEventListener('submit', (e) => { e.preventDefault(); give(true); });
    setTimeout(() => (field || document.getElementById('talk-ok'))?.focus(), 0);
    return [q.site || T('Site information'), [form]];
  },
  again: (q, answer) => ['Send the form again?', [el('div', { className: 'hint', id: 'page-ask-detail', textContent: 'This page is the answer to a form. Reloading sends it again, which can repeat an order or a payment.' }),
    el('div', { className: 'ask-buttons page-dialog-actions' }, askButton('btn', 'Cancel', () => answer(null)), askButton('btn ghost send-again', 'Send again', () => answer(true)))]],
  close: (q, answer) => ['A download is still running', [el('div', { className: 'hint', id: 'page-ask-detail', textContent: 'If you close Sultan now, it stops.' }),
    el('div', { className: 'ask-buttons page-dialog-actions' }, askButton('btn', 'Cancel', () => answer(null)), askButton('btn ghost close-anyway', 'Close Sultan', () => answer(true)))]],
  program: (q, answer) => ['Keep this program?', [el('div', { className: 'page-ask-source', id: 'page-ask-source', dir: 'auto', translate: false, textContent: q.name + (q.site ? ' \u2190 ' + q.site : '') }), el('div', { className: 'hint', id: 'page-ask-detail', textContent: 'Programs can change your PC. Only keep it if you trust this site.' }),
    el('div', { className: 'ask-buttons page-dialog-actions' }, askButton('btn keep-program', 'Keep', () => answer(true)), askButton('btn ghost', 'Cancel', () => answer(null)))]],
  app: (q, answer) => ['Open another app?', [el('div', { translate: false, textContent: q.site + ' \u2192 ' + q.name }), el('div', { className: 'hint', textContent: 'This site wants to open an app on your PC.' }),
    el('div', { className: 'ask-buttons' }, askButton('btn open-app', 'Open', () => answer(true)), askButton('btn ghost', 'Cancel', () => answer(null)))]],
  login: (q, answer) => {
    const user = el('input', { className: 'field', id: 'auth-user', placeholder: T('Username'), ariaLabel: T('Username'), autocomplete: 'off', spellcheck: false }), pass = el('input', { className: 'field', id: 'auth-pass', type: 'password', placeholder: T('Password'), ariaLabel: T('Password'), autocomplete: 'off' });
    const form = el('form', { className: 'add-login' }, user, pass, el('div', { className: 'ask-buttons' }, el('button', { className: 'btn', id: 'auth-ok', textContent: 'Sign in' }), askButton('btn ghost', 'Cancel', () => answer(null), { type: 'button' })));
    form.addEventListener('submit', (e) => { e.preventDefault(); answer({ user: user.value, password: pass.value }); });
    setTimeout(() => user.focus(), 0);
    return ['Sign in', [el('div', { translate: false, textContent: q.host }), ...(q.plain ? [el('div', { className: 'hint', textContent: 'This connection isn\u2019t encrypted, so others on the network could read the password.' })] : []), form]];
  },
  share: (q, answer) => ['Share your screen', [el('div', { translate: false, textContent: q.site }), el('div', { className: 'hint', textContent: 'Choose what this site can see. Sultan itself stays black in the picture while \u201cBlock screenshots and screen sharing\u201d is on.' }),
    el('div', { className: 'share-grid' }, ...q.sources.map((s) => { const b = askButton('btn ghost share-source', '', () => answer(s.id)); b.append(s.picture ? el('img', { src: s.picture, alt: '' }) : '', el('span', { translate: false, textContent: s.name })); return b; })),
    ...(q.sources.length ? [] : [el('div', { textContent: 'Nothing on this PC can be shared right now.' })])]],
  passkey: (q, answer) => ['Choose an account', [el('div', { className: 'hint', translate: false, textContent: q.site }), ...q.accounts.map((a) => askButton('btn ghost passkey-choice', a.name, () => answer(a.id), { translate: false }))]],
};
let askTimer = null;
function nextAsk() {
  if (asking || !askQueue.length) return;
  // What a page says waits until you look at that page, and until your own open window is closed
  const now = current() && !current().sleeping ? guestId(current()) : 0;
  const at = askQueue.findIndex((q) => q.kind !== 'talk' || (q.wcId === now && modalEl.hidden && !bossOn));
  clearTimeout(askTimer);
  if (at < 0) { askTimer = setTimeout(nextAsk, 400); return; }
  const [q] = askQueue.splice(at, 1);
  if (!Object.hasOwn(ASKS, q.kind)) { window.sultan.askAnswer(q.id, null); return; }
  asking = true;
  let result = null;
  const [title, parts] = ASKS[q.kind](q, (value) => { result = value; closeModal(); });
  openModal(q.kind === 'talk' ? title : T(title), (body) => {
    body.append(...parts);
    const dialog = modalEl.querySelector('.card');
    const described = body.querySelector('#page-ask-detail');
    if (described) dialog.setAttribute('aria-describedby', q.kind === 'program' ? 'page-ask-source page-ask-detail' : 'page-ask-detail');
    modalCleanup = () => {
      if (described) dialog.removeAttribute('aria-describedby');
      asking = false; window.sultan.askAnswer(q.id, result); setTimeout(nextAsk, 0);
    }; // closing it any other way means no
  });
}
window.sultan.onAsk((q) => { askQueue.push(q); nextAsk(); });
// You chose to leave a page with unsaved text: what you did is done again
let lastMove = null;
function move(t, action) { lastMove = { t, action, at: Date.now() }; action(); }
window.sultan.onLeaveAgain((wcId) => {
  if (lastMove && guestId(lastMove.t) === wcId && Date.now() - lastMove.at < 60000) { const { action } = lastMove; lastMove = null; action(); } else toast('You can leave this page now. Please try again.');
});
window.sultan.onPermAsk((req) => { permQueue.push(req); showPermbar(); });

function renderPermissionSection(body) {
  if (mode !== 'real') return;
  body.append(el('div', { className: 'section-title', textContent: 'Site permissions' }));
  const box = el('div');
  body.append(box);
  const draw = async () => {
    const list = await window.sultan.permList();
    box.replaceChildren();
    if (!list.length) { box.append(el('div', { className: 'hint', textContent: 'No site has asked yet. When a site wants your camera, microphone, location or notifications, Sultan asks you once and remembers your answer here.' })); return; }
    for (const s of list) {
      const items = Object.entries(s.perms).map(([k, v]) => T(PERM_NAMES[k] || k) + ': ' + T(v === 'allow' ? 'allowed' : 'blocked')).join(' \u00b7 ');
      const del = el('button', { className: 'btn ghost small', textContent: 'Reset' });
      del.addEventListener('click', async () => { for (const k of Object.keys(s.perms)) await window.sultan.permSet(s.site, k, ''); draw(); });
      box.append(el('div', { className: 'row' }, el('div', { className: 'label notranslate' }, s.site, el('div', { className: 'hint', textContent: items })), del));
    }
  };
  draw();
}

function renderAutofillSection(body) {
  if (mode !== 'real') return;
  body.append(el('div', { className: 'section-title', id: 'af-section', textContent: 'Addresses and cards' }));
  const box = el('div');
  body.append(box);
  const draw = (data) => {
    box.replaceChildren();
    for (const a of data.addresses) {
      const del = el('button', { className: 'btn ghost small', textContent: 'Remove' });
      del.addEventListener('click', async () => draw(await window.sultan.autofillRemove('address', a.id)));
      const edit = el('button', { className: 'btn ghost small', textContent: 'Edit' });
      edit.addEventListener('click', () => form('address', a));
      box.append(el('div', { className: 'row af-row' }, el('div', { className: 'label notranslate' }, a.name || a.email || a.street, el('div', { className: 'hint', textContent: [a.street, [a.zip, a.city].filter(Boolean).join(' '), a.country].filter(Boolean).join(', ') })), edit, del));
    }
    for (const c of data.cards) {
      const del = el('button', { className: 'btn ghost small', textContent: 'Remove' });
      del.addEventListener('click', async () => draw(await window.sultan.autofillRemove('card', c.id)));
      const edit = el('button', { className: 'btn ghost small', textContent: 'Edit' });
      edit.addEventListener('click', () => form('card', c));
      box.append(el('div', { className: 'row af-row' }, el('div', { className: 'label notranslate' }, c.brand + ' \u2022\u2022\u2022\u2022 ' + c.last4, el('div', { className: 'hint', textContent: [c.name, c.expMonth ? String(c.expMonth).padStart(2, '0') + '/' + c.expYear : ''].filter(Boolean).join(' \u00b7 ') })), edit, del));
    }
    if (!data.addresses.length && !data.cards.length) box.append(el('div', { className: 'hint', textContent: 'Nothing saved yet. Add an address or card here, or Sultan offers to save one after you fill in a form.' }));
    const addA = el('button', { className: 'btn ghost small', textContent: 'Add address' });
    const addC = el('button', { className: 'btn ghost small', textContent: 'Add card' });
    addA.addEventListener('click', () => form('address'));
    addC.addEventListener('click', () => form('card'));
    box.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Addresses and cards'), addA, addC));
  };
  const form = (kind, rec) => {
    rec = rec || {};
    const f = (key, ph, extra = {}) => el('input', { className: 'field', type: 'text', placeholder: ph, value: rec[key] || '', autocomplete: 'off', spellcheck: false, ...extra });
    const fields = kind === 'card'
      ? { name: f('name', 'Name on card'), number: f('number', rec.last4 ? T('Card number (leave empty to keep \u2022\u2022\u2022\u2022') + ' ' + rec.last4 + ')' : 'Card number', { inputMode: 'numeric' }), expMonth: f('expMonth', 'Month (MM)', { inputMode: 'numeric' }), expYear: f('expYear', 'Year (YYYY)', { inputMode: 'numeric' }) }
      : { name: f('name', 'Full name'), org: f('org', 'Company (optional)'), street: f('street', 'Street and number'), zip: f('zip', 'Postcode'), city: f('city', 'City'), state: f('state', 'State or region (optional)'), country: f('country', 'Country'), email: f('email', 'Email'), phone: f('phone', 'Phone') };
    if (kind === 'card' && rec.id) { fields.number.value = ''; fields.expMonth.value = rec.expMonth || ''; fields.expYear.value = rec.expYear || ''; }
    const msg = el('div', { className: 'hint', textContent: kind === 'card' ? 'The security code (CVC) is never saved: you type it each time.' : '' });
    const save = el('button', { className: 'btn', textContent: 'Save' });
    const cancel = el('button', { className: 'btn ghost', textContent: 'Cancel' });
    cancel.addEventListener('click', async () => draw(await window.sultan.autofillList()));
    save.addEventListener('click', async () => {
      const out = { id: rec.id };
      for (const [k, input] of Object.entries(fields)) out[k] = input.value;
      const r = await window.sultan.autofillSave(kind, out);
      if (r && r.ok) draw(r); else msg.textContent = (r && r.error) || 'Could not save';
    });
    box.replaceChildren(el('div', { className: 'add-login af-form' }, ...Object.values(fields), msg, el('div', {}, save, ' ', cancel)));
    Object.values(fields)[0].focus();
  };
  window.sultan.autofillList().then(draw);
}
async function offerAutofillSave(offer) {
  if (!offer || !offer.rec || (offer.kind !== 'address' && offer.kind !== 'card')) return;
  const have = await window.sultan.autofillList();
  const r = offer.rec;
  if (offer.kind === 'card') {
    const last4 = String(r.number || '').slice(-4);
    if (have.cards.some((c) => c.last4 === last4 && c.expMonth === r.expMonth)) return;
    savebarText.textContent = T('Save this card in Sultan?') + ' \u2022\u2022\u2022\u2022 ' + last4;
  } else {
    if (have.addresses.some((a) => a.street === r.street && (a.zip === r.zip || a.city === r.city))) return;
    savebarText.textContent = T('Save this address in Sultan?') + ' ' + [r.name, r.street, r.city].filter(Boolean).join(', ');
  }
  pendingLogin = null;
  pendingAutofill = offer;
  savebarSave.textContent = 'Save';
  savebar.hidden = false;
  clearTimeout(savebarTimer);
  savebarTimer = setTimeout(hideSavebar, 60000);
}
