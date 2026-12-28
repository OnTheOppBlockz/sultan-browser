/* ---------- sidebar setup (Opera GX's "…" at the bottom of the sidebar) ---------- */
const SIDEBAR_ITEMS = [['control', 'btn-control', 'Sultan Control'], ['favs', 'btn-favs', 'Favorites'], ['later', 'btn-later', 'Watch later'],
  ['videos', 'btn-videos', 'Private videos'], ['logins', 'btn-logins', 'Saved logins'], ['history', 'btn-history', 'History']];
function applySidebarSetup() {
  const off = new Set(settings.sidebarHide || []);
  for (const [key, id] of SIDEBAR_ITEMS) { const b = document.getElementById(id); if (b) b.classList.toggle('user-hidden', off.has(key)); }
  if (!sideSetup.hidden) drawSideSetup();
}
const sideSetup = document.getElementById('sidesetup');
const sideSetupBtn = document.getElementById('btn-sidesetup');
function drawSideSetup() {
  const off = new Set(settings.sidebarHide || []);
  const focused = sideSetup.contains(document.activeElement) ? document.activeElement.dataset.setupKey : null;
  const scroll = sideSetup.scrollTop;
  const currentFields = new Map([...sideSetup.querySelectorAll('input[type=text]')].map(n => [n.dataset.setupKey, n.value]));
  const keyed = (node, key) => { node.dataset.setupKey = key; return node; };
  const restore = () => {
    const controls = [...sideSetup.querySelectorAll(interactive)];
    for (const node of controls) if (currentFields.has(node.dataset.setupKey)) node.value = currentFields.get(node.dataset.setupKey);
    if (focused) {
      const match = controls.find(node => node.dataset.setupKey === focused && !node.disabled);
      const alternate = controls.find(node => focused.startsWith('site:') && node.dataset.setupKey === focused.replace(/:(up|down)$/, (_, direction) => direction === 'up' ? ':down' : ':up') && !node.disabled);
      (match || alternate || controls.find(node => node.dataset.setupKey === (focused.startsWith('workspace') ? 'workspace-input' : 'site-input')) || sideSetupBtn).focus({ preventScroll: true });
    }
    sideSetup.scrollTop = scroll;
  };
  sideSetup.replaceChildren(el('div', { className: 'section-title', textContent: 'Sidebar' }));
  for (const [key, id, label] of SIDEBAR_ITEMS) {
    const btn = document.getElementById(id);
    if (!btn || btn.hidden) continue; // not available here (e.g. in the decoy browser)
    const box = el('input', { type: 'checkbox', className: 'sw', checked: !off.has(key) });
    keyed(box, 'toggle:' + key);
    box.setAttribute('aria-label', T(label));
    box.addEventListener('change', () => {
      const now = new Set(settings.sidebarHide || []);
      if (box.checked) now.delete(key); else now.add(key);
      saveSetting({ sidebarHide: [...now] });
    });
    const icon = btn.querySelector('svg').cloneNode(true);
    sideSetup.append(el('label', { className: 'row' }, el('span', { className: 'ss-icon' }, icon), el('div', { className: 'label', textContent: label }), box));
  }
  if (mode !== 'real') { restore(); return; }
  // Workspaces, like GX's: separate sets of tabs
  sideSetup.append(el('div', { className: 'section-title', textContent: 'Workspaces' }));
  if (workspaces.length) {
    const active = workspaces.find(w => w.id === currentWs);
    const name = el('bdi', { textContent: active ? active.name : T('Main') });
    name.setAttribute('translate', 'no');
    sideSetup.append(el('div', { className: 'ws-current' },
      name,
      el('div', { className: 'wp-hint', textContent: active?.own ? 'Own sign-ins' : 'Shared sign-ins' })));
  }
  for (const w of workspaces) {
    const del = el('button', { className: 'wp-del', title: 'Remove this workspace (its tabs move to Main)', textContent: '\u2715' });
    keyed(del, 'workspace:' + w.id);
    del.setAttribute('aria-label', T('Remove this workspace (its tabs move to Main)') + ': ' + w.name);
    del.addEventListener('click', (e) => { e.preventDefault(); if (w.own) question(true); else removeWorkspace(w.id); });
    const own = el('input', { type: 'checkbox', className: 'sw', checked: !!w.own });
    keyed(own, 'workspace-own:' + w.id);
    own.setAttribute('aria-label', T('Own sign-ins') + ': ' + w.name);
    own.setAttribute('role', 'switch');
    const name = el('bdi', { className: 'label', textContent: w.name });
    name.setAttribute('translate', 'no');
    const askName = el('bdi', { textContent: w.name });
    askName.setAttribute('translate', 'no');
    let leaving = false; // the whole workspace goes, not only its sign-ins
    const cancel = () => { ask.hidden = true; (leaving ? del : own).focus(); };
    const yes = el('button', { className: 'btn small', onclick: () => {
      // Preserve keyed focus through the redraw (or return to the add field on removal).
      cancel();
      if (leaving) removeWorkspace(w.id); else setOwnSignIns(w.id, false).then(() => drawSideSetup());
    } });
    const message = el('div', { className: 'label', id: 'ws-ask-text-' + w.id, textContent: 'This signs you out of every site in this workspace.' });
    const moved = el('div', { className: 'label', id: 'ws-ask-move-' + w.id, textContent: 'Remove this workspace (its tabs move to Main)', hidden: true });
    const question = (all) => {
      leaving = all; yes.textContent = T(all ? 'Remove' : 'Turn off'); moved.hidden = !all;
      ask.setAttribute('aria-describedby', message.id + (all ? ' ' + moved.id : ''));
      ask.hidden = false; ask.querySelector('button').focus();
    };
    const ask = el('div', { className: 'row ws-ask', role: 'group', hidden: true },
      el('div', { className: 'ws-ask-name', id: 'ws-ask-name-' + w.id }, askName), message, moved,
      el('button', { className: 'btn ghost small', textContent: 'Cancel', onclick: cancel }), yes);
    ask.setAttribute('aria-labelledby', 'ws-ask-name-' + w.id);
    ask.setAttribute('aria-describedby', message.id);
    ask.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } });
    own.addEventListener('change', () => {
      if (own.checked) return setOwnSignIns(w.id, true).then(() => drawSideSetup());
      own.checked = true; question(false);
    });
    sideSetup.append(el('div', { className: 'row wp-row ws-row' }, name, del),
      el('label', { className: 'row ws-own' }, el('div', { className: 'label' }, 'Own sign-ins'), own), ask);
  }
  const wsInput = el('input', { className: 'field', type: 'text', placeholder: workspaces.length ? 'Another workspace' : 'e.g. Private, Work, Chill' });
  const wsAdd = el('button', { className: 'btn', textContent: 'Add' });
  keyed(wsInput, 'workspace-input'); keyed(wsAdd, 'workspace-add');
  const wsGo = () => { const value = wsInput.value; wsInput.value = ''; if (!addWorkspace(value)) wsInput.value = value; };
  wsAdd.addEventListener('click', wsGo);
  wsInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') wsGo(); e.stopPropagation(); });
  sideSetup.append(el('div', { className: 'wp-add ws-add' }, wsInput, wsAdd),
    el('div', { className: 'wp-hint', textContent: workspaces.length ? 'Switch at the top of the sidebar. Each workspace keeps its own tabs.' : 'Add one and the sidebar gets workspace buttons at the top: each keeps its own tabs (Main is the one you have now).' }));
  if (workspaces.length) sideSetup.append(el('div', { className: 'wp-hint', textContent: 'Own sign-ins: cookies and site data stay separate in that workspace, so you can use a second account there. Favorites, saved logins and history are shared. Extensions don\u2019t run there.' }));
  if (workspaces.length) sideSetup.append(el('div', { className: 'wp-hint', textContent: 'A dot on a workspace button means it has its own sign-ins.' }));
  // Sites in the sidebar, like GX's messengers
  sideSetup.append(el('div', { className: 'section-title', textContent: 'Sites in the sidebar' }));
  for (const [i, p] of panelSites.entries()) {
    const title = p.title || panelHost(p.url);
    const move = (offset, direction, label, symbol) => {
      const btn = keyed(el('button', { className: 'wp-del', title: T(label), textContent: symbol,
        disabled: i + offset < 0 || i + offset >= panelSites.length }), 'site:' + p.url + ':' + direction);
      btn.setAttribute('aria-label', T(label) + ': ' + title);
      btn.addEventListener('click', e => { e.preventDefault(); movePanelSite(p.url, offset); });
      return btn;
    };
    const del = keyed(el('button', { className: 'wp-del', title: T('Remove from the sidebar'), textContent: '\u2715' }), 'site:' + p.url + ':remove');
    del.setAttribute('aria-label', T('Remove from the sidebar') + ': ' + title);
    del.addEventListener('click', (e) => { e.preventDefault(); removePanelSite(p.url); });
    sideSetup.append(el('div', { className: 'row wp-row' }, el('div', { className: 'label', textContent: title, title: p.url }),
      move(-1, 'up', 'Move up', '↑'), move(1, 'down', 'Move down', '↓'), del));
  }
  // one-click picks, like the messengers in GX's sidebar
  const quick = el('div', { className: 'wp-quick' });
  for (const [name, url] of [['Discord', 'https://discord.com/app'], ['Telegram', 'https://web.telegram.org/k/'], ['WhatsApp', 'https://web.whatsapp.com/'], ['Spotify', 'https://open.spotify.com/'], ['Twitch', 'https://www.twitch.tv/'], ['Instagram', 'https://www.instagram.com/']]) {
    if (panelSites.some((p) => p.url === url)) continue;
    const b = el('button', { type: 'button', textContent: '+ ' + name });
    keyed(b, 'quick:' + url);
    b.addEventListener('click', (e) => { e.stopPropagation(); addPanelSite(url, name); });
    quick.append(b);
  }
  if (quick.childElementCount) sideSetup.append(quick);
  const input = el('input', { className: 'field', type: 'text', placeholder: 'e.g. discord.com/app' });
  const add = el('button', { className: 'btn', textContent: 'Add' });
  keyed(input, 'site-input'); keyed(add, 'site-add');
  const go = () => { const value = input.value; input.value = ''; if (!addPanelSite(value)) input.value = value; };
  add.addEventListener('click', go);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); e.stopPropagation(); });
  const here = el('button', { className: 'btn ghost', textContent: 'Add this page' });
  keyed(here, 'site-here');
  here.addEventListener('click', () => { const t = current(); const u = t && !t.sleeping ? safeUrl(t.view) : ''; if (/^https?:/.test(u)) addPanelSite(u, t.title); else toast('Open a website first'); });
  sideSetup.append(el('div', { className: 'wp-add' }, input, add), el('div', { className: 'wp-add' }, here),
    el('div', { className: 'wp-hint', textContent: 'A site opens in a panel beside the page and keeps running while you browse. Right-click its icon to remove it.' }));
  restore();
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
  const scale = Number(getComputedStyle(document.documentElement).getPropertyValue('--shell-scale')) || 1; // it stands in the enlarged sidebar
  sideSetup.style.top = Math.max(50, Math.min(sideSetupBtn.getBoundingClientRect().top / scale - 120, (window.innerHeight - sideSetup.getBoundingClientRect().height) / scale - 12)) + 'px';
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
  const old = new Map([...sidePanelsEl.children].map(node => [node.dataset.url, node]));
  const children = [];
  if (mode === 'real') for (const p of panelSites) {
    const host = panelHost(p.url);
    const title = p.title || host;
    let btn = old.get(p.url);
    if (!btn || btn.dataset.title !== title) {
      btn = el('button', { className: 'side-btn wp-btn', title: title + ' (sidebar site)' });
      const ph = el('span', { className: 'ph', textContent: (String(title).trim()[0] || '?').toUpperCase() });
      ph.style.setProperty('--h', hueOf(host));
      btn.append(ph);
      window.sultan.favicon(new URL('/favicon.ico', p.url).href).then(data => {
        if (data && ph.isConnected) { const img = el('img', { alt: '' }); img.onload = () => ph.replaceWith(img); img.src = data; }
      }).catch(() => {});
      btn.dataset.url = p.url;
      btn.dataset.title = title;
      btn.addEventListener('click', () => toggleWebPanel(p.url));
      btn.addEventListener('contextmenu', e => { e.preventDefault(); removePanelSite(p.url); });
    }
    btn.classList.toggle('active', panelOpen === p.url);
    btn.classList.toggle('live', panelViews.has(p.url));
    const unread = panelUnread.get(p.url) || 0;
    let badge = btn.querySelector('.wp-badge');
    if (unread) {
      if (!badge) { badge = el('i', { className: 'badge wp-badge' }); btn.append(badge); }
      badge.textContent = unread > 99 ? '99+' : String(unread);
    } else badge?.remove();
    children.push(btn);
  }
  const focused = sidePanelsEl.contains(document.activeElement) ? document.activeElement.dataset.url : null;
  const keep = new Set(children);
  for (const node of [...sidePanelsEl.children]) if (!keep.has(node)) node.remove();
  let cursor = sidePanelsEl.firstElementChild;
  for (const node of children) {
    if (node === cursor) cursor = cursor.nextElementSibling;
    else sidePanelsEl.insertBefore(node, cursor);
  }
  if (focused && !sidePanelsEl.contains(document.activeElement))
    (children.find(node => node.dataset.url === focused) || sideSetupBtn).focus({ preventScroll: true });
}
function savePanelSites() { window.sultan.panelsSet(panelSites).catch(() => {}); }
function movePanelSite(url, offset) {
  const from = panelSites.findIndex(p => p.url === url);
  const to = from + offset;
  if (from < 0 || ![-1, 1].includes(offset) || to < 0 || to >= panelSites.length) return false;
  [panelSites[from], panelSites[to]] = [panelSites[to], panelSites[from]];
  savePanelSites(); drawPanelButtons();
  if (!sideSetup.hidden) drawSideSetup();
  return true;
}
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
  panelUnread.delete(url);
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

// Shield: site-only repair first; global blocking is a separate choice.
const hostOfTab = (t) => { try { const u = new URL(tabUrl(t)); return /^https?:$/.test(u.protocol) ? u.hostname : ''; } catch { return ''; } };
const shieldHost = (host) => host.replace(/^www\./, '');
const shieldText = (message, host) => T(message).replace('{site}', shieldHost(host));
const shieldPauseMark = document.createElementNS('http://www.w3.org/2000/svg', 'path');
shieldPauseMark.setAttribute('class', 'shield-pause-mark');
shieldPauseMark.setAttribute('d', 'M10 9v6M14 9v6');
shield.querySelector('svg').append(shieldPauseMark);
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
let shieldRead = 0;
async function updateShield() {
  const read = ++shieldRead, t = current(), host = t ? hostOfTab(t) : '', enabled = !!settings.adblock;
  updateShieldCount();
  let paused = false;
  try { paused = !!(host && enabled && await window.sultan.adblockSiteGet(host)); }
  catch {
    // An unavailable status must not be announced as on or off.
    if (read !== shieldRead || current() !== t || (t && hostOfTab(t) !== host)) return;
    shield.classList.remove('on', 'paused');
    shield.title = T('Blocking status unavailable'); shield.setAttribute('aria-label', shield.title);
    const badge = shield.querySelector('.count'); if (badge) badge.hidden = true;
    shield.removeAttribute('aria-labelledby');
    return;
  }
  if (read !== shieldRead || current() !== t || (t && hostOfTab(t) !== host) || !!settings.adblock !== enabled) return;
  shield.classList.toggle('on', enabled && !paused);
  shield.classList.toggle('paused', paused);
  shield.title = enabled ? paused ? shieldText('Blocking paused on {site}', host) : T('Ad & tracker blocker: on') : T('Ad & tracker blocker: off');
  shield.setAttribute('aria-label', shield.title);
  updateShieldCount();
}
let shieldBusy = false;
async function chooseShieldAction() {
  if (shieldBusy || bossOn) return;
  const t = current(), host = t ? hostOfTab(t) : '';
  const samePage = () => !bossOn && current() === t && !!t && !t.sleeping && hostOfTab(t) === host;
  shieldBusy = true;
  try {
    const action = await window.sultan.shieldMenu(host);
    if (!action || bossOn) return;
    // The menu was built for the original tab/host. Do not repair another page.
    if (action !== 'toggle-all' && (!host || !samePage())) return;
    if (action === 'toggle-all') {
      if (!(await saveSetting({ adblock: !settings.adblock }))) return;
    } else if (action === 'toggle-site') {
      if (!settings.adblock) return;
      const wanted = !(await window.sultan.adblockSiteGet(host));
      if (!samePage() || !settings.adblock) return;
      const paused = await window.sultan.adblockSite(host, wanted);
      // The main process must reject a failed save and restore its previous state.
      if (paused !== wanted || (await window.sultan.adblockSiteGet(host)) !== wanted) throw Error('Site blocking not changed');
      if (!bossOn) toast(shieldText(wanted
        ? (mode === 'real' ? 'Blocking paused on {site} until you turn it back on' : 'Blocking paused on {site} for this session')
        : 'Blocking back on for {site}', host));
    } else if (action === 'toggle-forget') {
      const k = shieldHost(host);
      const on = await window.sultan.siteForget(host, !(await window.sultan.videoPrefGet(host) || {}).forget);
      if (on) { for (let i = history.length - 1; i >= 0; i--) { try { const h = new URL(history[i].url).hostname.replace(/^www\./, ''); if (h === k || h.endsWith('.' + k)) history.splice(i, 1); } catch { /* skip */ } } keepHistorySoon(); }
      if (!bossOn) toast(on ? 'Sultan forgets ' + k + ' every time it locks: no sign-in or history kept' : k + ' is kept like other sites again');
      return;
    } else if (action === 'unhide-site') {
      if (!(await window.sultan.adblockUnhide(host))) throw Error('Could not unhide');
      if (!bossOn) toast('The elements you hid on ' + shieldHost(host) + ' show again');
    } else return;
    await updateShield();
    if (samePage()) reloadView(t.view);
  } catch {
    if (!bossOn) toast(T('Could not save'));
    await updateShield();
  } finally { shieldBusy = false; }
}
shield.addEventListener('click', chooseShieldAction);

window.sultan.onSettings((s) => { settings = s; onSettings(); });
