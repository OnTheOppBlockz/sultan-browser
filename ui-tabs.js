/* ====================== tabs ====================== */

// loadURL rejects when a page fails to load; the error page handles that, so swallow it here
function go(view, url) {
  const t = tabs.find((x) => x.view === view);
  if (t) lastMove = { t, action: () => go(view, url), at: Date.now() };
  try { const p = view.loadURL(url); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
}


// marks tabs as "narrow" when the strip gets crowded, so the name gets the room of the close button, and as "tiny" when only the icon fits
const tabObserver = new ResizeObserver((entries) => {
  requestAnimationFrame(() => { for (const en of entries) { const wide = en.borderBoxSize[0].inlineSize; en.target.classList.toggle('narrow', wide < 160); en.target.classList.toggle('tiny', wide < 64 && !tabRail()); } });
});

// Tabs in a column beside the page. Full screen keeps the strip that slides down from the top.
const tabRail = () => !!document.documentElement.dataset.rail;
function applyTabPosition() {
  const compact = mode === 'real' && settings.compactTabs === true;
  const side = mode === 'real' && settings.tabPosition === 'side' && !document.body.classList.contains('full');
  tabsEl.classList.toggle('compact', compact);
  if (side) document.documentElement.dataset.rail = compact ? 'slim' : 'wide';
  else delete document.documentElement.dataset.rail;
  setTabColumn(settings.tabColumn);
  updateStrip();
}
// A dragged line puts a cover over the window at the first press, so it never gets a 'dblclick' of its own.
// Call this before adding the line's own pointerdown.
function onDoublePress(line, run) {
  let last = -Infinity;
  line.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const again = e.timeStamp - last < 400;
    last = again ? -Infinity : e.timeStamp;
    if (!again) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run();
  });
}
// Drag the column's edge, use the arrow keys on it, or double-click it for the normal width
const setTabColumn = (width) => {
  const px = Math.max(140, Math.min(420, Math.round(width) || 220));
  document.documentElement.style.setProperty('--tab-column', px + 'px');
  document.getElementById('tab-grip').setAttribute('aria-valuenow', String(px));
  return px;
};
(() => {
  const grip = document.getElementById('tab-grip');
  const right = () => settings.sidebarPosition === 'right';
  onDoublePress(grip, () => saveSetting({ tabColumn: 220 }));
  grip.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    saveSetting({ tabColumn: setTabColumn((settings.tabColumn || 220) + ((e.key === 'ArrowRight') !== right() ? 20 : -20)) });
  });
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const bounds = tabsEl.getBoundingClientRect();
    const scale = Number(visual.shellScale) / 100;
    let width = settings.tabColumn || 220;
    const cover = el('div', { className: 'drag-cover' }); // web pages would swallow the movement
    document.body.append(cover);
    cover.addEventListener('pointermove', (ev) => { width = setTabColumn((right() ? bounds.right - ev.clientX : ev.clientX - bounds.left) / scale); });
    const up = () => { cover.remove(); saveSetting({ tabColumn: width }); };
    cover.addEventListener('pointerup', up);
    cover.addEventListener('pointerleave', up);
    cover.addEventListener('pointercancel', up);
  });
})();
// Many tabs get narrower, down to their icon, so that all stay in sight. Only with still more does the strip scroll, and its ends fade
function outOfSight(tab, bounds = tabsEl.getBoundingClientRect()) {
  const r = tab.getBoundingClientRect(), middle = (r.left + r.right) / 2;
  return middle < bounds.left || middle > bounds.right;
}
function fadeEnds() {
  tabsEl.classList.toggle('more-before', !tabRail() && tabsEl.scrollLeft > 4);
  tabsEl.classList.toggle('more-after', !tabRail() && tabsEl.scrollLeft < tabsEl.scrollWidth - tabsEl.clientWidth - 4);
}
tabsEl.addEventListener('scroll', () => requestAnimationFrame(fadeEnds), { passive: true });
// A link opened a tab behind this one: bring it into sight, unless that would push away the tab you are on
function revealTab(tab) {
  requestAnimationFrame(() => {
    if (!tab.isConnected || !tab.offsetWidth) return;
    updateStrip();
    const from = tabsEl.scrollLeft;
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const front = current()?.tab;
    if (front && !tabRail() && outOfSight(front)) tabsEl.scrollLeft = from;
    fadeEnds();
  });
}
function crowded() {
  if (tabRail() || tabsEl.classList.contains('compact')) return false;
  const top = tabsEl.parentElement, style = getComputedStyle(top);
  const room = top.clientWidth - parseFloat(style.paddingRight) - parseFloat(style.paddingLeft) - [...top.children].reduce((sum, x) => sum + (x === tabsEl ? 0 : x.offsetWidth), 0);
  return tabs.reduce((sum, t) => sum + (!t.tab.offsetWidth ? 0 : t.pinned ? t.tab.offsetWidth : 130), 30) > room;
}
// Closing one tab after the other with the mouse: until it leaves the strip every tab keeps its width and the next one
// takes the place of the closed one, so that its cross comes to lie under the mouse
let held = false;
function closeUnderMouse(t) {
  const next = tabs.slice(tabs.indexOf(t) + 1).find((x) => x.tab.offsetWidth && !x.pinned);
  if (!next || t.pinned || tabRail()) { releaseStrip(); return closeTab(t.id); }
  const sizes = tabs.filter((x) => !x.pinned && x.tab.offsetWidth).map((x) => [x, getComputedStyle(x.tab).width]); // (to the fraction of a pixel)
  const wideOf = (tab) => sizes.find(([x]) => x === tab)[1], wide = wideOf(t), front = t.id === activeId;
  // A scrolled strip would slide back by what goes
  if (tabsEl.scrollLeft > 0) tabsEl.style.paddingRight = (parseFloat(getComputedStyle(tabsEl).paddingRight) || 0) + parseFloat(front ? wideOf(next) : wide) + 'px';
  held = false; // going to the next tab must not let go of them
  for (const [x, width] of sizes) Object.assign(x.tab.style, { flex: 'none', width });
  if (front) { activate(next.id); next.tab.style.width = wide; }
  held = true;
  closeTab(t.id);
}
function releaseStrip() {
  if (!held) return;
  held = false;
  for (const x of tabs) x.tab.style.flex = x.tab.style.width = '';
  tabsEl.style.paddingRight = '';
  updateStrip();
}
tabsEl.parentElement.addEventListener('pointerleave', releaseStrip);
let stripFrame = 0;
function updateStrip() {
  if (stripFrame) return;
  stripFrame = requestAnimationFrame(() => {
    stripFrame = 0;
    if (!held) tabsEl.classList.toggle('crowded', crowded());
    fadeEnds();
    const selected = current()?.tab;
    if (!selected || !selected.offsetWidth) return;
    const bounds = tabsEl.getBoundingClientRect();
    const box = selected.getBoundingClientRect();
    if (box.left < bounds.left - 1 || box.right > bounds.right + 1 || (tabRail() && (box.top < bounds.top || box.bottom > bounds.bottom)))
      selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}
new ResizeObserver(updateStrip).observe(tabsEl);

// With lots of tabs the strip scrolls: mouse wheel moves it sideways
tabsEl.addEventListener('wheel', (e) => {
  if (tabRail() || tabsEl.scrollWidth <= tabsEl.clientWidth) return;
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
  const order = new Map([...tabsEl.children].map((node, i) => [node, i]));
  tabs.sort((a, b) => (order.get(a.tab) ?? -1) - (order.get(b.tab) ?? -1));
  refreshIslands();
  t.tab.title = t.pinned ? t.title : '';
  savePins();
}
function savePins() {
  if (mode !== 'real') return;
  const list = tabs.filter((x) => x.pinned).map((x) => ({ url: tabUrl(x), title: x.title, ...(x.space ? { ws: x.space } : {}) }));
  window.sultan.pinsSet(list).catch(() => {});
}

/* ---------- search in tabs (Ctrl+Space, as in Opera GX) ---------- */
const tabSearch = document.getElementById('tabsearch');
const tabSearchInput = document.getElementById('tabsearch-input');
const tabSearchList = document.getElementById('tabsearch-list');
let tabSearchSel = 0;
let tabSearchOpener = null;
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
  const open = tabs.map((t) => ({ t, url: knownTabUrl(t) }))
    .filter(({ t, url }) => hit(t.title, url));
  open.sort((a, b) => (b.t.lastActive || 0) - (a.t.lastActive || 0)); // most recently used first
  // then the tabs you closed recently (newest first), to bring one back
  const closed = closedTabs.slice().reverse()
    .filter(c => hit(c.title, c.url) || c.members?.some(m => hit(m.title, m.url)))
    .map(c => ({ closed: c, url: c.url }));
  return open.concat(closed);
}
function pickTabSearch(it) {
  if (!it) return;
  const valid = it.closed ? closedTabs.includes(it.closed) : tabs.includes(it.t);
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
function openTabSearch() {
  closePanel(); closeQuick(); hidePreview();
  if (tabSearch.hidden || !tabSearch.contains(document.activeElement)) tabSearchOpener = document.activeElement;
  tabSearchInput.value = '';
  tabSearchSel = 0;
  tabSearch.hidden = false;
  drawTabSearch();
  tabSearchInput.setAttribute('aria-expanded', 'true');
  document.getElementById('btn-tabsearch').setAttribute('aria-expanded', 'true');
  tabSearchInput.focus();
}
function closeTabSearch() {
  const restore = tabSearch.contains(document.activeElement);
  tabSearch.hidden = true;
  tabSearchInput.setAttribute('aria-expanded', 'false');
  tabSearchInput.removeAttribute('aria-activedescendant');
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
document.getElementById('btn-tabsearch').addEventListener('click', () => {
  if (tabSearch.hidden) openTabSearch(); else closeTabSearch();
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
  if (tabRail()) { // beside the column, on the page's side
    const strip = tabsEl.getBoundingClientRect();
    tabPreview.style.left = (strip.left > innerWidth / 2 ? Math.max(8, strip.left - 312) : strip.right + 8) + 'px';
    tabPreview.style.top = Math.round(Math.max(8, Math.min(innerHeight - 280, r.top))) + 'px';
  }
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
setInterval(() => { if (!current()?.playing) snapActive(); }, 8000); // taking a picture can make a video stutter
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
    if (e.key !== (tabRail() ? 'ArrowRight' : 'ArrowDown') || e.ctrlKey || e.altKey || e.shiftKey || !previewAllowed(t)) return;
    e.preventDefault();
    showPreview(t, true);
  });
}

function enableTabDrag(tab, t) {
  let startX = 0;
  let startY = 0;
  let moved = false;
  let cover = null;
  let splitDrop = false;
  let last = null;
  let over = false;
  const hint = () => document.getElementById('split-hint');
  let drop;
  const mark = target => {
    drop?.node.classList.remove('drop-before', 'drop-after', 'drop-out');
    drop = target;
    if (drop) drop.node.classList.add(drop.before == null ? 'drop-out' : drop.before ? 'drop-before' : 'drop-after');
  };
  // Held at either end of the strip, a dragged tab scrolls it, so hidden places can be reached too
  const edgeScroll = () => {
    if (!moved) return;
    const r = tabsEl.getBoundingClientRect();
    const [pos, began, from, to, side] = tabRail() ? [last.clientY, startY, r.top, r.bottom, 'scrollTop'] : [last.clientX, startX, r.left, r.right, 'scrollLeft'];
    const by = !over ? 0 : pos < Math.min(from + 36, began) ? -16 : pos > Math.max(to - 36, began) ? 16 : 0; // only towards the edge
    if (by) { const was = tabsEl[side]; tabsEl[side] += by; if (tabsEl[side] !== was) move(last); }
    requestAnimationFrame(edgeScroll);
  };
  const move = (e) => {
    last = e;
    if (!moved && Math.abs(e.clientX - startX) < 6 && !(tabRail() && Math.abs(e.clientY - startY) >= 6)) return;
    if (!moved) {
      moved = true; tab.classList.add('dragging');
      requestAnimationFrame(edgeScroll);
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
    const strip = tabsEl.getBoundingClientRect();
    over = !splitDrop && (tabRail() ? e.clientX >= strip.left && e.clientX < strip.right : e.clientY < views.top);
    mark(over ? groupDrop(t, e.clientX, e.clientY) : null);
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
    if (moved && e.type === 'pointerup' && target) { const order = pickedTabs.has(t) ? pickedList() : []; target.apply(); bringPicked(t, order); }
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
    startY = e.clientY;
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
  tab.innerHTML = '<img class="fav" alt="" hidden><span class="ph" aria-hidden="true"></span><span class="title"></span><button class="audio" hidden title="Mute tab"><svg viewBox="0 0 24 24"><path class="fill" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="wave" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="cross" d="M16 9.5l5 5M21 9.5l-5 5"/></svg></button><button class="close" title="Close tab"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';

  // Keep the tab selector, mute and close as sibling buttons for assistive technology.
  const selector = el('button', { type: 'button', className: 'tab-select' });
  tab.querySelector('.title').id = 'tab-title-' + id;
  selector.setAttribute('aria-labelledby', 'tab-title-' + id);
  selector.setAttribute('aria-keyshortcuts', 'Control+Shift+ArrowLeft Control+Shift+ArrowRight Control+Shift+ArrowUp Control+Shift+ArrowDown ArrowDown ArrowRight');
  tab.prepend(selector);
  selector.addEventListener('keydown', (event) => {
    const [back, ahead] = tabRail() ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (![back, ahead, 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const available = tabs.filter(x => x.tab.offsetWidth && (!event.shiftKey || !!x.pinned === !!t.pinned));
    const at = available.indexOf(t);
    const step = event.key === back ? -1 : 1;
    const dest = event.key === 'Home' ? 0 : event.key === 'End' ? available.length - 1 : at + step;
    const next = available[dest];
    if (!next || next === t) return;
    if (event.ctrlKey && event.shiftKey) {
      placeTab(t, next, dest < at);
      selector.focus();
    } else {
      if (event.shiftKey) pickTab(next, true, t);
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
  // A link opens with the sign-ins of the page it is on, also from a pinned tab
  t.ws = Number.isInteger(opts.ws) ? opts.ws : opts.opener ? (!opts.opener.pinned || opts.opener.space ? opts.opener.ws || 0 : spaceOf(currentWs) ? 0 : currentWs) : currentWs;
  t.space = spaceOf(t.ws);
  tabs.push(t);

  // detail 0: chosen with the keyboard, which then stays on the tab strip
  tab.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) { pickTab(t, e.shiftKey); return; } clearPicked(); if (activeId !== id) sound('tab'); activate(id); if (e.detail) focusPage(); });
  tab.querySelector('.close').setAttribute('aria-label', T('Close tab'));
  updateTabAudio(t);
  tab.querySelector('.close').addEventListener('click', (e) => { e.stopPropagation(); if (e.detail) closeUnderMouse(t); else closeTab(id); if (e.detail && document.activeElement !== urlEl) focusPage(); });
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
    if (pickedTabs.has(t)) return pickedMenu(t);
    clearPicked();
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
    const byId = new Map(tabs.map(x => [x.id, x]));
    const byElement = new Map(tabs.map(x => [x.tab, x]));
    const fromOpener = x => {
      const seen = new Set();
      while (x?.openedBy && !seen.has(x.id)) {
        if (x.openedBy === opener.id) return true;
        seen.add(x.id);
        x = byId.get(x.openedBy);
      }
      return false;
    };
    for (let n; (n = byElement.get(after?.nextElementSibling)) && fromOpener(n) && (n.group || null) === (t.group || null);) after = n.tab;
    tabsEl.insertBefore(tab, after ? after.nextElementSibling : tabsEl.firstElementChild);
    const order = new Map(Array.from(tabsEl.children, (node, i) => [node, i]));
    tabs.sort((a, b) => order.get(a.tab) - order.get(b.tab));
  } else tabsEl.appendChild(tab);
  tab.classList.toggle('ws-hidden', !inWs(t));
  if (interfaceReady) playEntrance(tab, 'arriving');
  updateStrip();
  tabObserver.observe(tab);
  // Refresh open search results after a background or restored tab joins the strip.
  // The queued refresh preserves the displayed selection by identity.
  scheduleTabSearchRefresh();
  if (t.sleeping) return t;
  attachTabView(t, url);
  if (opts.background && current()) {
    selector.setAttribute('aria-pressed', 'false');
    applyAudio();
    revealTab(tab);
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
  view.setAttribute('partition', t.space ? 'space:' + t.space : guestPartition);
  view.setAttribute('preload', new URL('guest-preload.js', location.href).href); // login autofill
  view.setAttribute('allowpopups', '');
  t.view = view;
  const extra = t.extra; // from a link or form that opens in a new tab
  if (extra?.referrer) view.setAttribute('httpreferrer', extra.referrer);
  if (extra?.form) view.addEventListener('dom-ready', () => window.sultan.sendForm(extra.form, view.getWebContentsId()), { once: true });
  view.src = extra?.form ? 'about:blank' : url;

  t.knownUrl = ''; // cleared whenever the page may have moved: see knownTabUrl
  view.addEventListener('media-started-playing', () => { watchAudioOutputs(); injectCap(view); holdUnseen(t); t.playing = true; t.mediaTurn = (t.mediaTurn || 0) + 1; updateTabAudio(t); });
  view.addEventListener('media-paused', async () => {
    const turn = t.mediaTurn = (t.mediaTurn || 0) + 1;
    const still = await countPlaying(view); // one of them stopped: the video embedded beside it may go on
    if (turn !== t.mediaTurn) return; // something started or stopped meanwhile
    t.playing = still > 0; updateTabAudio(t);
  });
  view.addEventListener('did-start-navigation', (e) => { t.knownUrl = ''; if (e.isMainFrame && !e.isInPlace) { if (activeId === id) closeSiteInfo(); t.playing = false; updateTabAudio(t); } });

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
    t.knownUrl = ''; t.hung = false; if (activeId === id) updateHangBar();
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
    const source = miniSources.find(item => item.view === view);
    if (source) { source.title = t.title; drawMini(); }
    setBadge();
    const at = safeUrl(view), h = history.find((x) => x.url === at); // (asked once: it is a question to the main process)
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
  view.addEventListener('did-stop-loading', () => { t.knownUrl = ''; tab.classList.remove('loading'); if (activeId === id) { refreshCommittedAddress(t, view); updateNav(); } else restSoon(t); });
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
    t.knownUrl = '';
    if (activeId === id) reportActiveTab();
    if (isLocalStart(view)) sendStartList(view, { initial: true, closed: recentList(), dials: dialLinks() });
    // A replacement guest must receive its mute state even on a same-tab reload.
    t.appliedMute = undefined;
    applyAudio();
    injectCap(view);
    applyVideoPref(view);
  });
  view.addEventListener('did-navigate', (e) => {
    t.knownUrl = '';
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
    if (activeId === id) { refreshCommittedAddress(t, view); updateShield(); updateNav(); }
    // A new site: drop the old site's icon until the new one arrives (some sites have none)
    let navHost = ''; try { const u = new URL(safeUrl(view)); if (/^https?:$/.test(u.protocol)) navHost = u.hostname; } catch { /* not a web page */ }
    if (!navHost || navHost !== t.iconHost) favEl.hidden = true;
    t.iconHost = navHost;
    setBadge();
    injectCap(view);
  });
  view.addEventListener('did-navigate-in-page', (e) => { if (!e.isMainFrame) return; t.knownUrl = ''; if (activeId === id) { refreshCommittedAddress(t, view); updateNav(); } });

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

// An inactive tab gives back all its memory, and comes back as it was when you click it (tab-sleep.js)
function sleepTab(t) {
  if (t.sleeping || t.id === activeId || (splitPair && splitPair.includes(t.id) && splitPair.includes(activeId))) return false;
  const url = safeUrl(t.view);
  if (!/^https?:/.test(url)) return false;
  const { view } = t, id = view.getWebContentsId();
  dropAsks(id);
  clearTimeout(t.restTimer);
  t.sleeping = true;
  t.sleepUrl = url;
  t.knownUrl = '';
  t.previewData = t.extra = null; // (a form that opened this tab must not be sent again)
  t.playing = t.heard = false;
  updateTabAudio(t);
  t.tab.classList.add('sleeping');
  t.tab.classList.remove('loading');
  // Its place, its way back and what its sites keep for the tab are taken down first. Woken meanwhile, it simply stays
  window.sultan.tabSleep(id, t.id).catch(() => {}).then(() => {
    if (!tabs.includes(t) || !t.sleeping || t.view !== view) return window.sultan.tabForget(t.id);
    view.remove();
    t.view = null;
  });
  return true;
}
function wakeTab(t) {
  if (!t.sleeping) return;
  t.sleeping = false;
  t.knownUrl = '';
  t.tab.classList.remove('sleeping');
  if (t.view) return; // it was only just falling asleep
  window.sultan.tabWake(t.id, t.sleepUrl);
  attachTabView(t, t.sleepUrl);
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
  // A queued action can refer to a tab that has since been closed.
  // Never deselect the live page or carry its address input to another tab.
  const target = tabs.find((x) => x.id === id);
  if (!target) return;
  releaseStrip();
  const addressTabChanged = activeId !== id;
  if (activeId !== id) {
    hideSuggest();
    urlEl.dataset.edited = '0';
    urlEl.dataset.fresh = '0';
  }
  linkHint.classList.remove('on');
  if (activeId !== id) announceTab('Switch to tab');
  if (activeId !== id) closeSiteInfo();
  if (!inWs(target)) { currentWs = target.ws || 0; applyWsVisibility(); drawWorkspaces(); }
  if (typeof hidePreview === 'function') hidePreview();
  if (activeId !== id) pageFind.close(false);
  if (activeId !== id) pageSnapshot.cancel();
  if (activeId !== id && (document.getElementById('page-translate-target') || document.getElementById('page-qr'))) closeModal();
  if (activeId !== id && !pickedTabs.has(tabs.find((x) => x.id === id))) clearPicked();
  { const left = current(); if (left && left.id !== id) restSoon(left); }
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
    if (on) refreshCommittedAddress(t, t.view, addressTabChanged);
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
