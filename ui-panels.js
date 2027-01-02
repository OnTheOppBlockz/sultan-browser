/* ====================== dialogs ====================== */

let modalCleanup = null;
let modalOpener;
const modalInert = new Map();
const interactive = 'button:enabled,input:enabled:not([type=hidden]),select:enabled,textarea:enabled,a[href],area[href],iframe,[tabindex],[contenteditable]:not([contenteditable=false]),summary,audio[controls],video[controls]';
function visibleFocus(node) {
  return !!(node?.isConnected && !node.disabled && !node.closest('[hidden],[inert]') &&
    node.getClientRects().length && getComputedStyle(node).visibility === 'visible');
}
function modalStops(container) {
  const elements = [...container.querySelectorAll(interactive)].filter(x => x.tabIndex >= 0 && visibleFocus(x));
  // Match native radio tab order (one stop per named group) and positive
  // tabindex order. Unnamed radios are independent controls.
  const stops = elements.filter(x => {
    if (x.type !== 'radio' || !x.name) return true;
    const group = elements.filter(y => y.type === 'radio' && y.name === x.name && y.form === x.form && y.getRootNode() === x.getRootNode());
    return x === (group.find(y => y.checked) || group[0]);
  });
  return stops.sort((a,b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
}
function cycleFocus(event, container) {
  if (event.defaultPrevented || event.isComposing) return;
  const elements = modalStops(container);
  if (!elements.length) { event.preventDefault(); container.focus(); return; }
  const first = elements[0], last = elements.at(-1), active = document.activeElement;
  if (!elements.includes(active) || (event.shiftKey ? active === first : active === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}
function initialModalFocus() {
  const target = modalBody.querySelector('.settings-filter, #talk-field') || modalBody.querySelector('#talk-ok') || document.getElementById('modal-close');
  (visibleFocus(target) ? target : modalStops(modalEl)[0] || modalEl).focus({ preventScroll: true });
}
modalEl.tabIndex = -1;
modalEl.addEventListener('keydown', e => { if (e.key === 'Tab') cycleFocus(e, modalEl); });
document.addEventListener('focusin', e => {
  if (!modalEl.hidden && !modalEl.contains(e.target) && !e.target.closest('#toast')) initialModalFocus();
});
function modalBackground(inert) {
  if (inert) {
    for (const part of document.querySelectorAll('body > :is(.sidebar, .main, #gxmenu, #tabsearch, #site-info, .shot-card)')) {
      if (!modalInert.has(part)) modalInert.set(part, part.inert);
      part.inert = true;
    }
  } else {
    for (const [part, prior] of modalInert) part.inert = prior;
    modalInert.clear();
  }
}
function openModal(title, build) {
  // Close/cancel the actual owners, including pending lazy loads. Removing
  // their dialog nodes directly would skip snapshot restoration or cleanup.
  commandPalette.close(); pageSnapshot.cancel();
  closeGxMenu(); closeTabSearch();
  for (const popover of document.querySelectorAll(':popover-open')) popover.hidePopover();
  if (modalEl.hidden) modalOpener = document.activeElement;
  try {
    if (modalCleanup) { const clean = modalCleanup; modalCleanup = null; clean(); }
    modalTitle.textContent = title;
    modalTitle.dir = 'auto';
    modalBody.replaceChildren();
    build(modalBody);
    modalEl.hidden = false;
    document.body.classList.add('modal');
    modalBackground(true);
    modalEl.querySelector('.card').scrollTop = 0;
    initialModalFocus();
  } catch (error) {
    // A failed builder must not leave the previous dialog or its inert
    // background stranded. The normal cleanup still runs.
    modalEl.hidden = false;
    closeModal();
    throw error;
  }
}

function closeModal() {
  if (modalEl.hidden) return;
  const clean = modalCleanup; modalCleanup = null;
  try { if (clean) clean(); }
  finally {
    modalEl.hidden = true;
    modalBody.replaceChildren();
    document.body.classList.remove('modal');
    modalBackground(false);
    const opener = modalOpener; modalOpener = null;
    if (!document.body.matches('.boss,.covered')) {
      if (opener !== document.body && visibleFocus(opener)) opener.focus({ preventScroll: true });
    }
  }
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
  // A thin bar under the button: how far everything that is loading has come
  const now = [...downloadsList.values()].filter(x => x.state === 'progressing');
  const known = now.filter(x => x.total > 0), sum = key => known.reduce((n, x) => n + x[key], 0);
  dlBadge.hidden = !now.length;
  dlBadge.style.setProperty('--done', (known.length ? Math.min(100, 100 * sum('received') / sum('total')) : 100).toFixed(1) + '%');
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
  if (!downloadsList.has(d.id)) playEntrance(document.getElementById('btn-downloads'), 'arrived'); // it started: look here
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
  document.querySelectorAll('button[data-panel]').forEach((b) => b.classList.toggle('active', b.dataset.panel === name));
  sound('open');
}
function closePanel() {
  if (drawer.hidden) return;
  const back = drawer.contains(document.activeElement); // asked first: cleaning up may take the focused row away
  if (panelCleanup) { panelCleanup(); panelCleanup = null; }
  if (back) document.querySelector('button[data-panel].active')?.focus();
  drawer.hidden = true;
  releaseDrawerBody();
  panelName = '';
  panelRedraw = null;
  document.querySelectorAll('button[data-panel]').forEach((b) => b.classList.remove('active'));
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
  body.replaceChildren(el('div', { className: 'hint', textContent: 'Saved encrypted with your password, in Sultan’s own folder. They only play here, and only while Sultan is unlocked.' }));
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
      el('span', { className: 'txt' }, el('span', { textContent: v.title }), el('small', { textContent: fmtMB(v.size / 1048576) + '  ·  ' + laterAge(v.added || Date.now()) + (v.pos ? '  ' + T(' · stopped at ') + clock(v.pos) : '') }), v.people && v.people.length ? el('small', { className: 'people', textContent: v.people.join(', ') }) : ''));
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
// "today", "yesterday", "5 days ago" in your language, by the calendar
const dayWords = new Intl.RelativeTimeFormat(SULTAN_LANG, { numeric: 'auto' });
function laterAge(t) {
  const day = (at) => new Date(at).setHours(0, 0, 0, 0);
  return dayWords.format(Math.min(0, Math.round((day(t) - day(Date.now())) / 86400000)), 'day');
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
