/* ---------- several tabs at once: Ctrl+click adds a tab, Shift+click everything in between ---------- */
const pickedTabs = new Set();
let pickAnchor = null;
const pickedList = () => tabs.filter((t) => pickedTabs.has(t) && inWs(t));
function showPicked() {
  for (const t of tabs) {
    const on = pickedTabs.has(t);
    t.tab.classList.toggle('picked', on);
    t.tab.querySelector('.tab-select').setAttribute('aria-description', on ? T('Selected tabs') + ': ' + pickedTabs.size : '');
  }
}
function clearPicked() {
  if (!pickedTabs.size) return;
  pickedTabs.clear();
  pickAnchor = null;
  showPicked();
}
// The tab you are on counts from the start, as in other browsers
function pickTab(t, range, from = current()) {
  if (!pickedTabs.size && from && inWs(from)) { pickedTabs.add(from); pickAnchor = from; }
  if (range) {
    const row = tabs.filter((x) => x.tab.offsetWidth); // not the ones folded away
    const b = row.indexOf(t), a = row.includes(pickAnchor) ? row.indexOf(pickAnchor) : b;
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
  const at = order.indexOf(t), same = (x) => !!x.pinned === !!t.pinned;
  if (at < 0) return;
  for (const x of order.slice(0, at)) if (same(x)) placeTab(x, t, true);
  let last = t;
  for (const x of order.slice(at + 1)) if (same(x)) { placeTab(x, last, false); last = x; }
}

async function pickedMenu(t) {
  const list = pickedList(), ws = currentWs;
  const loose = list.filter((x) => !x.pinned);
  const action = await window.sultan.tabsMenu({
    count: list.length, muted: list.every((x) => x.tabMuted), pinned: !loose.length,
    canGroup: loose.length > 0, grouped: loose.some((x) => x.group), groups: groupDetails(t).groups,
    web: list.some((x) => /^https?:/.test(tabUrl(x))), canSleep: list.some((x) => !x.sleeping && x.id !== activeId),
    workspaces: workspaces.length && loose.length ? [{ id: 0, name: T(wsName(0)) }, ...workspaces].filter((w) => w.id !== currentWs).map((w) => ({ id: w.id, name: w.name })) : [],
  });
  // Something closed or moved while the menu was open: do nothing rather than something else
  if (!action || ws !== currentWs || list.some((x) => !tabs.includes(x) || !inWs(x))) return;
  const web = list.map((x) => ({ title: x.title, url: tabUrl(x) })).filter((x) => /^https?:/.test(x.url));
  if (action === 'reload') { for (const x of list) if (!x.sleeping) reloadView(x.view); }
  else if (action === 'mute' || action === 'unmute') { for (const x of list) x.tabMuted = action === 'mute'; applyAudio(); }
  else if (action === 'pin') { for (const x of list) if (!x.pinned && /^https?:/.test(tabUrl(x))) setPinned(x, true); }
  else if (action === 'unpin') { for (const x of [...list].reverse()) setPinned(x, false); }
  else if (action === 'group-new') editGroup(loose[0], null, loose.slice(1));
  else if (action === 'group-remove') { for (const x of [...loose].reverse()) moveToGroup(x, null); } // from the end, so the order stays
  else if (action.startsWith('group-')) { for (const x of loose) groupAction(x, action); }
  else if (action.startsWith('ws-')) {
    const id = Number(action.slice(3));
    for (const x of loose) { x.group = null; x.ws = id; }
    applyWsVisibility(); refreshIslands(); drawWorkspaces();
    if (loose.some((x) => x.id === activeId)) activate(activeId); // you go along with the page you are on
    clearPicked();
  } else if (action === 'later') { for (const x of web) watchLater = await window.sultan.laterAdd(x); refreshStartPage(); }
  else if (action === 'favorite') { for (const x of web) favorites = await window.sultan.vaultAdd(x); refreshStartPage(); toast('Added to favorites'); }
  else if (action === 'sleep') { for (const x of list) sleepTab(x); }
  else if (action === 'close') closePicked(list);
}
function closePicked(list) {
  // Go to a tab that stays first, so closing never wakes or loads the ones in between
  if (list.some((x) => x.id === activeId)) {
    const stay = tabs.filter((x) => inWs(x) && !list.includes(x)), at = tabs.indexOf(current());
    const next = stay.findLast((x) => tabs.indexOf(x) < at) || stay[0];
    if (next) activate(next.id); else newTab(START_PAGE, { quiet: true });
  }
  const batch = [];
  sound('closeTab');
  for (const x of list) closeTab(x.id, batch);
  clearPicked();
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
