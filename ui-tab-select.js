/* ---------- several tabs at once: Ctrl+click adds a tab, Shift+click everything in between ---------- */
const pickedTabs = new Set();
let pickAnchor = null;
const pickedList = () => tabs.filter((t) => pickedTabs.has(t) && inWs(t));
function showPicked() {
  const live = new Set(tabs);
  for (const t of pickedTabs) if (!live.has(t) || !inWs(t)) pickedTabs.delete(t);
  if (pickedTabs.size < 2) { pickedTabs.clear(); pickAnchor = null; }
  else if (!live.has(pickAnchor) || !inWs(pickAnchor)) pickAnchor = pickedList()[0];
  const description = T('Selected tabs') + ': ' + pickedTabs.size;
  for (const t of tabs) {
    const on = pickedTabs.has(t), was = t.tab.classList.contains('picked');
    if (!on && !was) continue;
    if (on !== was) t.tab.classList.toggle('picked', on);
    t.tab.querySelector('.tab-select').setAttribute('aria-description', on ? description : '');
  }
}
function clearPicked() {
  pickAnchor = null;
  if (!pickedTabs.size) return;
  pickedTabs.clear();
  showPicked();
}
// The tab you are on counts from the start, as in other browsers
function pickTab(t, range, from = current()) {
  if (!tabs.includes(t) || !inWs(t) || !t.tab.offsetWidth) return;
  if (!pickedTabs.size && from && tabs.includes(from) && inWs(from) && from.tab.offsetWidth) { pickedTabs.add(from); pickAnchor = from; }
  if (range) {
    const row = tabs.filter((x) => inWs(x) && x.tab.offsetWidth); // not the ones folded away
    const b = row.indexOf(t), a = row.includes(pickAnchor) ? row.indexOf(pickAnchor) : b;
    if (b < 0) return;
    pickedTabs.clear();
    for (const x of row.slice(Math.min(a, b), Math.max(a, b) + 1)) pickedTabs.add(x);
  } else {
    if (pickedTabs.has(t)) pickedTabs.delete(t); else pickedTabs.add(t);
    pickAnchor = t;
  }
  if (pickedTabs.size < 2) { pickedTabs.clear(); pickAnchor = null; }
  showPicked();
}
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !pickedTabs.size || !modalEl.hidden || !drawer.hidden || !quickEl.hidden) return;
  e.preventDefault();
  clearPicked();
}, true);

// Dragging one of them brings the others along, in the same order
function bringPicked(t, order) {
  if (!tabs.includes(t) || !inWs(t)) return;
  const at = order.indexOf(t), live = new Set(tabs);
  const same = x => live.has(x) && inWs(x) && !!x.pinned === !!t.pinned;
  if (at < 0) return;
  let changed = false;
  for (const x of order.slice(0, at)) if (same(x) && placeTab(x, t, true, true)) changed = true;
  let last = t;
  for (const x of order.slice(at + 1)) if (same(x) && placeTab(x, last, false, true)) { changed = true; last = x; }
  if (changed) {
    syncStrip();
    if (t.pinned) savePins();
  }
}

async function pickedMenu(t) {
  const list = pickedList(), ws = currentWs;
  if (list.length < 2 || !list.includes(t)) return;
  const loose = list.filter((x) => !x.pinned);
  const action = await window.sultan.tabsMenu({
    count: list.length, muted: list.every((x) => x.tabMuted), pinned: !loose.length,
    canGroup: loose.length > 0, grouped: loose.some((x) => x.group), groups: loose.length ? groupDetails(loose[0]).groups : [],
    web: list.some((x) => /^https?:/.test(tabUrl(x))), canSleep: list.some((x) => !x.sleeping && x.id !== activeId),
    workspaces: workspaces.length && loose.length ? [{ id: 0, name: T(wsName(0)) }, ...workspaces].filter((w) => w.id !== currentWs).map((w) => ({ id: w.id, name: w.name })) : [],
  });
  // Something closed or moved while the menu was open: do nothing rather than something else
  const now = pickedList();
  if (!action || ws !== currentWs || now.length !== list.length || list.some(x => !now.includes(x))) return;
  const web = list.map((x) => ({ title: x.title, url: tabUrl(x) })).filter((x) => /^https?:/.test(x.url));
  if (action === 'reload') { for (const x of list) if (!x.sleeping) reloadView(x.view); }
  else if (action === 'mute' || action === 'unmute') { for (const x of list) x.tabMuted = action === 'mute'; applyAudio(); }
  else if (action === 'pin') { for (const x of list) if (!x.pinned && /^https?:/.test(tabUrl(x))) setPinned(x, true); }
  else if (action === 'unpin') { for (const x of [...list].reverse()) setPinned(x, false); }
  else if (action === 'group-new' && loose.length) editGroup(loose[0], null, loose.slice(1));
  else if (action === 'group-remove') moveTabsToGroup([...loose].reverse(), null); // from the end, so the order stays
  else if (action.startsWith('group-')) {
    const target = tabs.find(x => x.ws === ws && x.group && action === 'group-' + x.group.id);
    if (target) moveTabsToGroup(loose, target.group);
  }
  else if (action.startsWith('ws-')) {
    const id = Number(action.slice(3));
    if (!Number.isInteger(id) || id === ws || (id !== 0 && !workspaces.some(w => w.id === id))) return;
    const along = loose.some((x) => x.id === activeId); // you go along with the page you are on
    for (const x of loose) x.group = null;
    moveToWs(loose, id);
    applyWsVisibility(); drawWorkspaces();
    if (along) activate(activeId);
    clearPicked();
  } else if (action === 'later') { for (const x of web) watchLater = await window.sultan.laterAdd(x); refreshStartPage(); }
  else if (action === 'favorite') { for (const x of web) favorites = await window.sultan.vaultAdd(x); refreshStartPage(); toast('Added to favorites'); }
  else if (action === 'sleep') { for (const x of list) sleepTab(x); }
  else if (action === 'close') closePicked(list);
}
function closePicked(list) {
  // Go to a tab that stays first, so closing never wakes or loads the ones in between
  const closing = new Set(list);
  clearPicked(); // avoid a full selection repaint after every individual close
  if (list.some((x) => x.id === activeId)) {
    const at = tabs.indexOf(current());
    const next = tabs.slice(0, at).findLast(x => inWs(x) && !closing.has(x)) || tabs.find(x => inWs(x) && !closing.has(x));
    if (next) activate(next.id); else newTab(START_PAGE, { quiet: true });
  }
  const batch = [];
  sound('closeTab');
  for (const x of list) closeTab(x.id, batch);
  refreshIslands();
  rememberClosed(batch);
}

/* ---------- memory: a tab you left lets go of what it only keeps in case ---------- */
// Pictures of earlier pages and decoded copies stay in memory for a minute or more. Soon after you leave a tab it gives
// them back. The page itself stays as it is: nothing reloads, and it is there at once when you return.
const REST_AFTER = 15 * 1000;
function restSoon(t) {
  clearTimeout(t.restTimer);
  t.restTimer = setTimeout(() => {
    if (!tabs.includes(t) || t.sleeping || t.playing || t.view?.classList.contains('active')) return;
    try { window.sultan.tabRest(t.view.getWebContentsId()); } catch { /* not loaded yet */ }
  }, REST_AFTER);
}
