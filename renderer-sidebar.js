// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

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
    window.sultan.favicon(new URL('/favicon.ico', p.url).href).then((data) => { if (data) { const img = el('img', { alt: '' }); img.src = data; ph.replaceWith(img); } }).catch(() => {});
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
    v.setAttribute('partition', 'sultan-private'); // same private session as your tabs: signed in once, signed in here too
    v.setAttribute('preload', new URL('guest-preload.js', location.href).href);
    v.setAttribute('allowpopups', '');
    v.src = url;
    v.addEventListener('dom-ready', () => { try { v.setAudioMuted(shouldMute()); } catch { /* gone */ } });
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

function updateShieldCount() {
  const t = current();
  let n = 0;
  try { n = t && !t.sleeping ? blockedCounts[t.view.getWebContentsId()] || 0 : 0; } catch { /* not ready */ }
  let badge = shield.querySelector('.count');
  if (!badge) { badge = el('span', { className: 'count' }); shield.append(badge); }
  badge.textContent = n > 999 ? '999+' : String(n);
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
