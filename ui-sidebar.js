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

