// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

// loadURL rejects when a page fails to load; the error page handles that, so swallow it here
function go(view, url) {
  try { const p = view.loadURL(url); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ }
}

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
  const list = tabs.filter((x) => x.pinned).map((x) => ({ url: x.sleeping ? x.sleepUrl : safeUrl(x.view), title: x.title }));
  window.sultan.pinsSet(list).catch(() => {});
}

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
  const open = (stripSearch ? tabs.filter(inWs) : tabs).map((t) => ({ t, url: t.sleeping ? t.sleepUrl : safeUrl(t.view) }))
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

function canSleepFromCard(t) {
  if (t.sleeping || t.playing || splitPair?.includes(t.id) || !/^https?:/.test(safeUrl(t.view))) return false;
  try { return !t.view.isCurrentlyAudible(); } catch { return false; }
}

async function showPreview(t, keyboard) {
  hidePreview();
  if (!previewAllowed(t)) return;
  previewFor = t;
  const revision = previewRevision;
  const r = t.tab.getBoundingClientRect();
  tabPreview.style.left = Math.max(8, Math.min(innerWidth - 312, r.left)) + 'px';
  tabPreview.style.top = Math.round(r.bottom + 3) + 'px';
  const wasSleeping = t.sleeping;
  const address = t.sleeping ? t.sleepUrl : safeUrl(t.view);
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
    sleeping: !!opts.restored, sleepUrl: opts.restored ? url : '', lastActive: Date.now(),
  };
  if (t.sleeping) tab.classList.add('sleeping');
  if (opts.pinned) {
    t.pinned = true;
    tab.classList.add('pinned');
    tab.title = t.title;
  }
  tab.querySelector('.title').textContent = t.title;
  t.ws = Number.isInteger(opts.ws) ? opts.ws : currentWs;
  tabs.push(t);

  tab.addEventListener('click', () => { if (activeId !== id) sound('tab'); activate(id); });
  tab.querySelector('.close').setAttribute('aria-label', T('Close tab'));
  updateTabAudio(t);
  tab.querySelector('.close').addEventListener('click', (e) => { e.stopPropagation(); closeTab(id); });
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
      isWeb: /^https?:/.test(t.sleeping ? t.sleepUrl : safeUrl(t.view)),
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
    if (!opener.pinned) for (let n = tabs.find((x) => x.tab === after.nextElementSibling); n && n.openedBy === opener.id && (n.group || null) === (t.group || null); n = tabs.find((x) => x.tab === after.nextElementSibling)) after = n.tab;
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
  // Memory-only session (no "persist:" prefix): nothing is ever written to disk
  view.setAttribute('partition', 'sultan-private');
  view.setAttribute('preload', new URL('guest-preload.js', location.href).href); // login autofill
  view.setAttribute('allowpopups', '');
  t.view = view;
  view.src = url;

  view.addEventListener('media-started-playing', () => { t.playing = true; updateTabAudio(t); if (t.id === activeId) updateSoundHint(true); });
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
    const url = (e.favicons || []).find((u) => /^https?:/.test(u));
    if (!url) return;
    const data = await window.sultan.favicon(url);
    if (data) { favEl.src = data; favEl.hidden = false; }
  });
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
  view.addEventListener('did-stop-loading', () => tab.classList.remove('loading'));
  view.addEventListener('did-fail-load', async (e) => {
    if (!e.isMainFrame || e.errorCode === -3) return; // -3 = cancelled (e.g. a download or a newer click)
    let code = e.errorCode;
    // -20 = blocked: was it a whole ad page that Sultan stopped?
    if (code === -20) { try { if (await window.sultan.adblockWhy(view.getWebContentsId(), e.validatedURL) === 'adpage') code = 2001; } catch { /* keep -20 */ } }
    // A page opened over https because it was asked for with http: does the site have https at all?
    let http = '';
    if (code <= -100 && code > -600 && /^https:/i.test(e.validatedURL)) { try { http = await window.sultan.httpsFallback(view.getWebContentsId(), e.validatedURL); } catch { /* none */ } }
    if (http) code = 3001;
    if (activeId === id) sound('error');
    const page = new URL('error.html', location.href);
    page.search = new URLSearchParams({ c: code, d: code === 2001 || code === 3001 ? '' : e.errorDescription, u: http || e.validatedURL, ...errorTheme() }).toString();
    go(view, page.href);
  });
  view.addEventListener('ipc-message', (e) => handleGuestMessage(view, e));
  view.addEventListener('focus', () => { if (splitPair && splitPair.includes(id) && activeId !== id) activate(id); });
  view.addEventListener('dom-ready', () => {
    if (isLocalStart(view)) sendStartList(view, { initial: true, closed: recentList(), dials: dialLinks() });
    // A replacement guest must receive its mute state even on a same-tab reload.
    t.appliedMute = undefined;
    applyAudio();
    injectCap(view);
    applyVideoPref(view);
  });
  view.addEventListener('did-navigate', () => {
    if (activeId === id) pageFind.close(false);
    if (mutedSites.size) applyAudio();
    t.previewData = null;
    if (previewFor === t) hidePreview();
    if (activeId === id) closeSiteInfo();
    t.pageLang = ''; t.translated = '';
    if (t.theater) setTheaterChrome(t, false); // a new page starts without theater mode
    if (t.pinned) savePins(); // a pinned tab remembers where it is
    remember(safeUrl(view), t.title);
    if (activeId === id) { showUrl(safeUrl(view)); updateShield(); }
    // A new site: drop the old site's icon until the new one arrives (some sites have none)
    let navHost = ''; try { const u = new URL(safeUrl(view)); if (/^https?:$/.test(u.protocol)) navHost = u.hostname; } catch { /* not a web page */ }
    if (!navHost || navHost !== t.iconHost) favEl.hidden = true;
    t.iconHost = navHost;
    setBadge();
    injectCap(view);
  });
  view.addEventListener('did-navigate-in-page', () => { if (activeId === id) showUrl(safeUrl(view)); });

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

// Speaker on the tab: sound on for the tab you're watching, crossed out for muted or background tabs
function updateTabAudio(t) {
  const btn = t.tab.querySelector('.audio');
  if (!btn) return;
  btn.hidden = !t.playing && !t.tabMuted;
  const silent = tabSilent(t);
  const label = T(t.tabMuted ? 'Unmute tab' : 'Mute tab');
  btn.classList.toggle('silent', silent);
  btn.setAttribute('aria-label', label);
  btn.title = label + (silent && t.playing ? ' · ' + T('Playing muted') : '');
}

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

function activate(id) {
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
  updateShield();
  if (typeof refreshIslands === 'function') refreshIslands();
  current()?.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (typeof setTheaterChrome === 'function') setTheaterChrome(null);
  if (typeof updateHangBar === 'function') updateHangBar();
}

function safeUrl(view) {
  if (!view) return '';
  try { return view.getURL(); } catch { return ''; }
}

// Writes the page address into the address bar, without trampling on what you're typing
function showUrl(url) {
  let text = url;
  if (/\/start(-decoy)?\.html(#.*)?$/.test(url)) text = '';
  else if (/\/error\.html(\?|$)/.test(url)) {
    try { text = new URL(url).searchParams.get('u') || ''; } catch { text = ''; }
  }
  const focused = document.activeElement === urlEl;
  if (focused && urlEl.dataset.edited === '1') return; // you're typing: leave it alone
  const allSelected = focused && urlEl.value.length > 0 && urlEl.selectionStart === 0 && urlEl.selectionEnd === urlEl.value.length;
  if (urlEl.value !== text) urlEl.value = text;
  updateTranslateBtn();
  if ((allSelected || (focused && urlEl.dataset.fresh === '1')) && text) urlEl.select(); // keep "type to replace" working while a page loads
}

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
  scheduleTabSearchRefresh();
  if (previewFor === t) hidePreview();
  if (splitPair && splitPair.includes(id)) { const other = splitPair.find((x) => x !== id); splitPair = null; if (activeId === id) { activeId = other; } setTimeout(() => activate(activeId), 0); }
  const lastUrl = t.sleeping ? t.sleepUrl : safeUrl(t.view);
  if (/^https?:/.test(lastUrl)) {
    const entry = { id: t.id, url: lastUrl, title: t.title || lastUrl, ws: t.pinned ? currentWs : t.ws };
    if (batch) batch.push(entry);
    else rememberClosed([entry]);
  }
  // a site still asking for the camera etc. gets "no" once its tab is gone (nothing is remembered)
  let wcGone = -1; try { if (t.view) wcGone = t.view.getWebContentsId(); } catch { /* never loaded */ }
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
  const local = tabs.filter(inWs).map(t => ({ t, url: t.sleeping ? t.sleepUrl : safeUrl(t.view) }));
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
  const url = t.sleeping ? t.sleepUrl : safeUrl(t.view);
  if (action === 'reload') { if (t.sleeping) wakeTab(t); else t.view.reload(); }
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

function pageZoom(view) {
  try {
    const n = view.getZoomFactor();
    if (Number.isFinite(n) && n > 0) return n;
  } catch { /* not ready */ }
  return null;
}

function zoom(direction) {
  const t = current();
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

async function bookmarkPage() {
  const t = current();
  const url = t ? safeUrl(t.view) : '';
  if (!/^https?:/.test(url)) { toast('Open a web page first'); return; }
  favorites = await window.sultan.vaultAdd({ title: t.title, url });
  refreshStartPage();
  if (panelName === 'favs' && panelRedraw) panelRedraw();
  toast('Saved to favorites');
}

function cycleTab(step) {
  const list = tabs.filter((t) => inWs(t));
  const i = list.findIndex((t) => t.id === activeId);
  if (i === -1 || !list.length) return;
  activate(list[(i + step + list.length) % list.length].id);
}
