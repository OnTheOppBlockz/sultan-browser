// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

function cycleFocus(event, container) {
  const elements = [...container.querySelectorAll(interactive)].filter(x => x.tabIndex >= 0 && x.getClientRects().length);
  if (!elements.length) return;
  const first = elements[0], last = elements.at(-1);
  if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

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
    result: (...args) => implementation?.result?.(...args) };
}

function discardPendingTools() {
  pageFind.discard();
  commandPalette.discard();
  pageSnapshot.discard();
}

// Closing or replacing a drawer detaches its body before a late script can render.
function lazyDrawer(src, draw) {
  return lazyPanel(src, () => ({ open(body) {
    if (body === drawerBody && !drawer.hidden) draw(body);
  } })).open;
}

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

// Use calendar dates so the last seven days include today across DST changes.
function historyBounds(range, now = new Date()) {
  const day = offset => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime();
  if (range === 'today') return [day(0), day(1)];
  if (range === 'yesterday') return [day(-1), day(0)];
  if (range === 'week') return [day(-6), day(1)];
  return [-Infinity, Infinity];
}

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

function listSearch(name, count, placeholder, redraw) {
  if (count <= 6) { listQuery[name] = ''; return null; }
  const box = el('input', { className: 'field', type: 'search', placeholder, value: listQuery[name] || '' });
  box.addEventListener('input', () => { listQuery[name] = box.value; redraw(); });
  return box;
}

function renderFavorites(body) {
  if (mode === 'real') return SultanBookmarks.manager(body);
  body.replaceChildren();
  const t = current();
  const pageUrl = t ? (t.sleeping ? t.sleepUrl : safeUrl(t.view)) : '';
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

function laterAge(t) {
  const d = Math.floor((Date.now() - t) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
}

function renderLater(body) {
  body.replaceChildren();
  const t = current();
  const pageUrl = t ? (t.sleeping ? t.sleepUrl : safeUrl(t.view)) : '';
  const addBtn = el('button', { className: 'btn', textContent: 'Add this page' });
  addBtn.disabled = !/^https?:/.test(pageUrl) || watchLater.some((w) => w.url === pageUrl);
  addBtn.addEventListener('click', async () => { watchLater = await window.sultan.laterAdd({ title: t.title, url: pageUrl }); refreshStartPage(); renderLater(body); });
  body.append(el('div', { className: 'row' },
    el('div', { className: 'label hint', textContent: mode === 'decoy' ? 'Saved for later' : 'Encrypted with your password. Right-click any link and choose “Save link to Watch later”.' }), addBtn));
  if (!watchLater.length) { body.append(el('div', { className: 'empty', textContent: 'Nothing saved yet. Press Alt+W on a video, or right-click a link.' })); return; }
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

async function saveToLater() {
  const t = current();
  if (!t) return;
  const url = t.sleeping ? t.sleepUrl : safeUrl(t.view);
  if (!/^https?:/.test(url)) { toast('Open a page first'); return; }
  watchLater = await window.sultan.laterAdd({ title: t.title, url });
  refreshStartPage();
}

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
      cpu.u.textContent = stats.cores + ' cores';
      cpu.set(cpuPct / 100);
      const limit = settings.ramLimitMB || stats.totalMemMB;
      ram.v.textContent = fmtMB(stats.memMB);
      ram.u.textContent = settings.ramLimitMB ? 'of ' + fmtMB(settings.ramLimitMB) + ' limit' : 'of ' + fmtMB(stats.totalMemMB);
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

// RAM limiter: one tab at a time goes to sleep while Sultan is over the limit
async function ramCheck() {
  if (!settings.ramLimitMB) return;
  const stats = await window.sultan.controlStats();
  if (!stats || stats.memMB <= settings.ramLimitMB) return;
  const t = sleepCandidate();
  if (t && sleepTab(t)) toast('RAM limiter put “' + (t.title || 'a tab') + '” to sleep');
}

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
