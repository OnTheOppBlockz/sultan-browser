/* ---------- Chrome extensions ---------- */
const guestId = (t) => { try { return t.view.getWebContentsId(); } catch { return 0; } }; // 0 until its page exists
function reportActiveTab() { const id = extensionsOn && current() ? guestId(current()) : 0; if (id) window.sultan.extActive(id); }
// Called by the main process (extensions.js) when an extension asks about tabs
function extensionTabs() {
  return tabs.map((t, index) => ({ t, index, wc: guestId(t) })).filter((x) => x.wc && !x.t.space).map(({ t, index, wc }) => ({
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
// What one extension may do, in plain words, and the switches to give it less
const EXTENSION_CAN = {
  cookies: 'Read and change cookies, which keep you signed in',
  tabs: 'See the addresses of all open tabs',
  webNavigation: 'See which pages you open',
  activeTab: 'See the open page when you press its button',
  clipboardRead: 'Read what you copied',
  contextMenus: 'Add entries to the right-click menu',
  notifications: 'Show messages',
  downloads: 'Downloads',
};
function extensionAccess(x, draw) {
  const some = !!x.limits?.sites, asks = x.reach === 'all' || x.reach.length;
  const where = el('select', {}, el('option', { value: 'all', textContent: 'On every site it asks for' }), el('option', { value: 'some', textContent: 'Only on sites I choose' }));
  where.value = some ? 'some' : 'all';
  where.setAttribute('aria-label', T('Websites'));
  const sites = el('textarea', { className: 'field', rows: 4, spellcheck: false, placeholder: 'example.com', value: some ? x.limits.sites.join('\n') : '' });
  sites.setAttribute('aria-label', T('Only on sites I choose'));
  const hint = el('div', { className: 'hint', textContent: 'One site per line. Addresses under it count too. An empty list means no site at all.' });
  const show = () => { sites.hidden = hint.hidden = where.value !== 'some'; };
  where.addEventListener('change', () => { show(); if (!sites.hidden) sites.focus(); });
  show();
  const switches = x.can.map((name) => {
    const box = el('input', { type: 'checkbox', className: 'sw', checked: !x.limits?.off.includes(name) });
    box.dataset.can = name;
    box.setAttribute('aria-label', T(EXTENSION_CAN[name]));
    return el('div', { className: 'row' }, el('div', { className: 'label', textContent: EXTENSION_CAN[name] }), box);
  });
  const save = el('button', { className: 'btn small', textContent: 'Save' });
  save.addEventListener('click', async () => {
    save.disabled = true;
    const list = await window.sultan.extSet(x.dir, { sites: asks && where.value === 'some' ? sites.value.split(/[\s,]+/).filter(Boolean) : null, off: switches.map((r) => r.lastChild).filter((b) => !b.checked).map((b) => b.dataset.can) });
    save.disabled = false;
    draw(list);
  });
  return el('div', { className: 'ext-access' },
    ...(asks ? [el('div', { className: 'row' }, el('div', { className: 'label' }, 'Websites', ...(x.reach === 'all' ? [] : [el('div', { className: 'hint', translate: false, textContent: x.reach.join(', ') })])), where), sites, hint]
      : [el('div', { className: 'hint', textContent: 'It does not ask for access to websites.' })]),
    ...switches,
    ...(asks || switches.length ? [el('div', { className: 'row' }, el('div', { className: 'label hint', textContent: 'The extension starts again. Reload open pages. Something in it may stop working without what you turn off.' }), save)] : []));
}
function renderExtensions(body) {
  body.append(el('div', { className: 'section-title', textContent: 'Extensions' }));
  const box = el('input', { type: 'checkbox', className: 'sw', checked: !!settings.extensions });
  wireSwitch(box, 'extensions', 'Chrome extensions');
  const restart = el('button', { className: 'btn small', textContent: 'Restart now', hidden: !!settings.extensions === extensionsOn });
  box.addEventListener('change', () => { restart.hidden = box.checked === extensionsOn; });
  restart.addEventListener('click', () => window.sultan.restart());
  body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Chrome extensions', el('div', { className: 'hint', textContent: 'With extensions on, site data can be stored on disk. Sultan tries to clear it on lock; extension data can remain. Restart required.' })), restart, box));
  if (!extensionsOn) return;
  const rows = el('div'), note = el('div', { className: 'hint', role: 'status' });
  const emptyHelp = el('div', { className: 'hint', textContent: 'Choose the .zip or .crx file from the extension maker\u2019s own download page. Adding a newer file updates an extension. Not every Chrome extension works in Sultan.' });
  const draw = (list) => { if (!Array.isArray(list)) return; rows.replaceChildren(...list.map((x) => {
    const act = (text, action) => { const b = el('button', { className: 'btn ghost small', textContent: text }); b.addEventListener('click', async () => draw(await window.sultan.extSet(x.dir, action))); return b; };
    const only = x.limits?.sites;
    const sites = only ? el('div', { className: 'hint' }, T('Only on sites I choose') + ': ', el('span', { translate: false, textContent: only.join(', ') || '–' })) : x.reach === 'all' ? el('div', { className: 'hint', textContent: 'Can read and change every website' }) : el('div', { className: 'hint', translate: false, textContent: x.reach.slice(0, 6).join(', ') });
    const may = el('button', { className: 'btn ghost small', textContent: 'Permissions' });
    may.setAttribute('aria-expanded', 'false');
    const row = el('div', { className: 'row ext-row' }, x.icon ? el('img', { src: x.icon, alt: '' }) : '', el('div', { className: 'label' }, el('span', { translate: false, textContent: x.name + ' ' + x.version }), sites), ...(x.version ? [may] : []),
      ...(x.options ? [act('Options', 'options')] : []), act(x.on ? 'Turn off' : 'Turn on', x.on ? 'off' : 'on'), act('Remove', 'remove'));
    let open = null;
    may.addEventListener('click', () => {
      if (open) { open.remove(); open = null; } else row.after(open = extensionAccess(x, draw));
      may.setAttribute('aria-expanded', String(!!open));
    });
    return row;
  })); for (const c of ['quiet-empty', 'quiet-empty--extensions']) emptyHelp.classList.toggle(c, mode === 'real' && !list.length); };
  const add = el('button', { className: 'btn', textContent: 'Add extension\u2026' });
  add.addEventListener('click', async () => {
    add.disabled = true;
    const res = await window.sultan.extInstall();
    add.disabled = false;
    note.textContent = res.ok || res.cancelled ? '' : res.error;
    if (res.ok) draw(res.list);
  });
  window.sultan.extList().then(draw);
  body.append(rows, el('div', { className: 'row' }, el('div', { className: 'label' }, emptyHelp), add), note);
}

function safeUrl(view) {
  if (!view) return '';
  try { return view.getURL(); } catch { return ''; }
}

// Is this one of Sultan's own pages? Compared in full: a website may use the same file name
function isOwnPage(url, name) { return url.split(/[?#]/)[0] === new URL(name, location.href).href; }
// What an error page stands in for: { url, code }
function failedPage(url) {
  if (!isOwnPage(url, 'error.html')) return null;
  try { const p = new URL(url).searchParams; return { url: p.get('u') || '', code: Number(p.get('c')) }; } catch { return null; }
}
// The address a tab is about, also while it sleeps or shows an error page, so an outage never loses a tab
function tabUrl(t) {
  const url = t.sleeping ? t.sleepUrl : safeUrl(t.view) || t.view?.src || ''; // src: nothing has arrived yet
  return failedPage(url)?.url || url;
}
// For checks that run every second: asking a tab for its address stops Sultan until the engine answers, so with
// many tabs the last answer is kept until that tab's page moves (attachTabView clears it)
function knownTabUrl(t) {
  if (t.sleeping || t.id === activeId || !t.knownUrl) t.knownUrl = tabUrl(t);
  return t.knownUrl;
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
  if (urlEl.dataset.edited === '1' || !exact || urlEl.selectionStart !== 0 || urlEl.selectionEnd !== urlEl.value.length || urlEl.value !== formatCommittedAddress(exact)) return;
  e.preventDefault(); e.clipboardData.setData('text/plain', exact);
});
// Writes the page address into the address bar, without trampling on what you're typing
function showUrl(url) {
  let text = url;
  if (isOwnPage(url, 'start.html') || isOwnPage(url, 'start-decoy.html')) text = '';
  else if (isOwnPage(url, 'error.html')) text = failedPage(url)?.url || '';
  const focused = document.activeElement === urlEl;
  if (focused && urlEl.dataset.edited === '1') return; // you're typing: leave it alone
  urlEl.dataset.exact = text;
  text = formatCommittedAddress(text);
  urlEl.dir = /^(?:view-source:)?https?:\/\//i.test(text) ? 'ltr' : 'auto';
  const allSelected = focused && urlEl.value.length > 0 && urlEl.selectionStart === 0 && urlEl.selectionEnd === urlEl.value.length;
  if (urlEl.value !== text) urlEl.value = text;
  showSiteEnd();
  updateTranslateBtn();
  if ((allSelected || (focused && urlEl.dataset.fresh === '1')) && text) urlEl.select(); // keep "type to replace" working while a page loads
}

/* ---------- tab islands (like Opera GX): a page and the tabs opened from its links share a coloured line ---------- */
const collapsedIslands = new Set(); // ids of island roots folded into one tab
// Follow the full opener chain. A fixed depth of 20 splits a long island
// even though each tab is still open; guard malformed cycles without a tab cap.
function tabRoot(byId) {
  const roots = new Map();
  return t => {
    const chain = [], seen = new Set();
    let r = t;
    while (!roots.has(r) && !seen.has(r)) {
      seen.add(r); chain.push(r);
      if (!r.openedBy || !byId.has(r.openedBy)) break;
      r = byId.get(r.openedBy);
    }
    const root = roots.get(r) || (seen.has(r) && chain.at(-1) !== r
      ? chain.slice(chain.indexOf(r)).reduce((a, b) => a.id < b.id ? a : b) : r);
    for (const x of chain) roots.set(x, root);
    return root;
  };
}
function islandOf(t) {
  if (t.group) return null;
  const byId = new Map(tabs.map((x) => [x.id, x]));
  const rootOf = tabRoot(byId);
  const root = rootOf(t);
  const members = tabs.filter((x) => rootOf(x) === root && !x.pinned && !x.group);
  return members.length >= 2 ? { root, members } : null;
}
function refreshIslands() {
  updateStrip();
  refreshGroups();
  const byId = new Map(tabs.map((t) => [t.id, t]));
  const rootOf = tabRoot(byId);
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
var workspaces = [];   // [{ id, name, own }]; workspace 0 is the main one and always there ("var": used before this line runs)
var currentWs = 0;
// A workspace with its own sign-ins is a space of its own: its pages never share cookies with others (spaces.js). 0 is the ordinary one
function spaceOf(ws) { return workspaces.some((w) => w.id === ws && w.own) ? ws : 0; }
function inWs(t) { return t.pinned ? (t.space || 0) === spaceOf(currentWs) : (t.ws || 0) === currentWs; } // pinned tabs show in every workspace with the same sign-ins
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
    const b = el('button', { className: 'ws-btn' + (w.id === currentWs ? ' active' : '') + (w.own ? ' own' : ''), title: w.name + ' (workspace)', textContent: (w.name.trim()[0] || '?').toUpperCase() });
    b.setAttribute('aria-label', (w.id ? w.name : T('Main')) + T(' (workspace)') + (w.own ? ' \u00b7 ' + T('Own sign-ins') : ''));
    if (w.own) b.title = b.getAttribute('aria-label');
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
function saveWorkspaces() { return window.sultan.workspacesSet(workspaces).catch(() => {}); }
// An engine session belongs to a page for good, so a tab that goes to a space with other sign-ins is opened again there
function moveToWs(list, id) {
  for (const t of list) {
    if ((t.space || 0) === spaceOf(id)) { t.ws = id; continue; }
    const url = tabUrl(t), front = t.id === activeId, web = /^https?:/.test(url);
    const again = newTab(web ? url : START_PAGE, { ws: id, pinned: t.pinned, quiet: true, tabMuted: t.tabMuted, background: true, ...(web ? { restored: { title: t.title, url } } : {}) });
    again.group = t.group; again.lastActive = t.lastActive;
    tabsEl.insertBefore(again.tab, t.tab);
    const order = [...tabsEl.children];
    tabs.sort((a, b) => order.indexOf(a.tab) - order.indexOf(b.tab));
    if (front) activate(again.id);
    closeTab(t.id, []);
  }
}
async function setOwnSignIns(id, on) {
  const w = workspaces.find((x) => x.id === id);
  if (!w || !!w.own === on) return;
  const its = tabs.filter((t) => (t.ws || 0) === id && (!t.pinned || t.space === id || on));
  if (on) { w.own = true; if (!await saveWorkspaces()) { delete w.own; return; } } else delete w.own;
  moveToWs(on ? its.filter((t) => !t.pinned) : its, id);
  if (!on) { for (const t of tabs) if (t.space === id) t.space = 0; if (!await saveWorkspaces()) w.own = true; savePins(); } // only now: no page of the old space is left
  applyWsVisibility(); drawWorkspaces();
}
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
  moveToWs(tabs.filter((t) => (t.ws || 0) === id), 0);
  // Closed tabs and groups also move to Main before the ID can be reused.
  for (const entry of closedTabs) if (entry.ws === id) entry.ws = 0;
  workspaces = workspaces.filter((w) => w.id !== id);
  savePins();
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
  onDoublePress(bar, endSplit);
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

// Questions of a page that is gone are answered with no
function dropAsks(wcGone) {
  for (let k = askQueue.length - 1; k >= 0; k--) if (askQueue[k].kind === 'talk' && askQueue[k].wcId === wcGone) window.sultan.askAnswer(askQueue.splice(k, 1)[0].id, null);
  for (let k = permQueue.length - 1; k >= 0; k--) if (permQueue[k].wcId === wcGone) { window.sultan.permAnswer(permQueue[k].id, false, false); permQueue.splice(k, 1); }
}
function closeTab(id, batch = null) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i === -1) return;
  if (activeId === id) { pageFind.close(false); pageSnapshot.cancel(); if (document.getElementById('page-qr')) closeModal(); }
  announceTab('Close tab');
  if (!batch) sound('closeTab');
  const [t] = tabs.splice(i, 1);
  clearTimeout(t.restTimer);
  if (pickedTabs.delete(t)) { if (pickedTabs.size < 2) pickedTabs.clear(); showPicked(); }
  for (const x of tabs) if (x.openedBy === t.id) x.openedBy = t.openedBy; // its link tabs now belong to the page it came from
  scheduleTabSearchRefresh();
  if (previewFor === t) hidePreview();
  if (splitPair && splitPair.includes(id)) { const other = splitPair.find((x) => x !== id); splitPair = null; if (activeId === id) { activeId = other; } setTimeout(() => activate(activeId), 0); }
  const lastUrl = tabUrl(t);
  if (/^https?:/.test(lastUrl)) {
    const entry = { id: t.id, url: lastUrl, title: t.title || lastUrl, ws: t.pinned && !t.space ? currentWs : t.ws };
    if (batch) batch.push(entry);
    else rememberClosed([entry]);
  }
  // a site still asking for the camera etc. gets "no" once its tab is gone (nothing is remembered)
  let wcGone = -1; try { if (t.view) wcGone = t.view.getWebContentsId(); } catch { /* never loaded */ }
  dropAsks(wcGone);
  if (/^https?:/.test(lastUrl) && mode === 'real') window.sultan.tabClosing(wcGone, t.id); else if (t.sleeping) window.sultan.tabForget(t.id);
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
  window.sultan.tabForgetClosed();
  if (!tabSearch.hidden) closeTabSearch();
  updateStartLists({ closed: [] });
}

function reopenClosed(id) {
  const index = closedTabs.findIndex(c => c.id === id);
  if (index < 0) return;
  const [entry] = closedTabs.splice(index, 1);
  updateStartLists({ closed: recentList() });
  const ws = workspaces.some(w => w.id === entry.ws) ? entry.ws : 0;
  if (!entry.members) { // with its way back (tab-sleep.js). The engine doesn't tell the name of a page it knows already
    window.sultan.tabWake(entry.id, entry.url);
    const t = newTab(entry.url, { ws });
    t.title = entry.title;
    t.tab.querySelector('.title').textContent = entry.title;
    return t;
  }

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

// The end of a site's name says whose it is. In "accounts.bank.example.….other.example" it must not lie out of sight
const urlRuler = document.createElement('canvas').getContext('2d');
function showSiteEnd() {
  if (document.activeElement === urlEl) return;
  const site = urlEl.value.match(/^(?:view-source:)?https?:\/\/[^/?#]+/i)?.[0];
  let at = 0;
  if (site) {
    const style = getComputedStyle(urlEl);
    urlRuler.font = style.font;
    urlRuler.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    at = Math.max(0, Math.ceil(urlRuler.measureText(site).width) + 6 - (urlEl.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)));
  }
  urlEl.scrollLeft = at;
}
new ResizeObserver(showSiteEnd).observe(urlEl);
urlEl.addEventListener('blur', () => requestAnimationFrame(showSiteEnd));
