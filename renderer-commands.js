// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

async function showCover() {
  const t = current();
  let shot = null;
  if (t) {
    try {
      shot = await Promise.race([
        window.sultan.capture(t.view.getWebContentsId()),
        new Promise((resolve) => setTimeout(() => resolve(null), 250)),
      ]);
    } catch { /* cover without a snapshot */ }
  }
  if (!focusLost || !settings.blurOnFocusLoss) return; // came back while capturing
  const r = viewsEl.getBoundingClientRect();
  Object.assign(coverImg.style, {
    left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px',
    backgroundImage: shot ? 'url("' + shot + '")' : 'none',
  });
  document.body.classList.add('covered');
}

// A picture-in-picture video floats above every app, so the boss key closes it too
function closePictureInPicture() {
  for (const t of tabs) {
    try { t.view.executeJavaScript('document.pictureInPictureElement && document.exitPictureInPicture()').catch(() => {}); } catch { /* not ready */ }
  }
}

// Fresh start (Ctrl+Shift+Delete): closes every tab and forgets cookies, cache and this session's
// history, without locking. Favorites, logins and Watch later stay.
async function freshStart() {
  dismissedSuggestions.clear();
  hideSuggest();
  pageFind.close(false); pageSnapshot.cancel(); commandPalette.close();
  const old = tabs.slice();
  mutedSites.clear();
  history.length = 0;
  keepHistorySoon();
  clearRecentlyClosed();
  for (const t of old) { try { t.view?.remove(); t.tab.remove(); } catch { /* gone */ } }
  tabs = [];
  activeId = null;
  closePanel();
  await window.sultan.freshStart();
  newTab();
  toast('Fresh start: tabs closed, cookies and history cleared');
}

function drawMini() {
  const focused = document.activeElement;
  const title = document.getElementById('mp-title');
  const hidePlayer = !miniSrc || bossOn;
  const hideNext = hidePlayer || miniSources.length < 2;
  const canMoveFocus = !bossOn && document.hasFocus() &&
    !document.body.matches('.boss, .covered, .modal, .plain');
  function moveFocus(targets) {
    for (const target of targets) {
      if (!target || target.disabled || target.hidden || !target.getClientRects().length) continue;
      target.focus({ preventScroll:true });
      if (document.activeElement === target) break;
    }
  }
  // Focus the surviving control before a visibility change can defer blur.
  // Never bring the ordinary shell address into focus during boss/lock.
  if (canMoveFocus) {
    if (hidePlayer && [miniPlay, title, miniNext].includes(focused)) moveFocus([urlEl]);
    else if (hideNext && focused === miniNext) {
      if (!miniBusy) miniPlay.disabled = false;
      moveFocus(miniBusy ? [title, urlEl] : [miniPlay, title, urlEl]);
    }
  }
  miniEl.hidden = hidePlayer;
  miniNext.hidden = hideNext;
  if (miniEl.hidden) return;
  miniEl.classList.toggle('paused', miniSrc.paused);
  // Move focus before disabling Play. Native blur/focusout from a disabled
  // button can be deferred until a later rendering update; do not make
  // keyboard continuity depend on that event or its recovery microtask.
  if (miniBusy && document.activeElement === miniPlay && canMoveFocus) {
    moveFocus([title, miniNext, urlEl]);
  }
  miniPlay.disabled = miniBusy;
  miniPlay.title = T(miniSrc.paused ? 'Play' : 'Pause');
  miniPlay.setAttribute('aria-label', miniPlay.title + ' · ' + miniSrc.title);
  title.title = T('Go to it');
  title.setAttribute('aria-label', title.title + ' · ' + miniSrc.title);
  document.querySelector('#mp-title span').textContent = miniSrc.title;
  if (!miniNext.hidden) {
    const next = miniSources[(miniSources.indexOf(miniSrc) + 1) % miniSources.length];
    // The title contains site text; translate only the action fragments.
    miniNext.translate = false;
    miniNext.title = T('Mini player') + ' · ' + T('Next (Enter)') + ' · ' + next.title;
    miniNext.setAttribute('aria-label', miniNext.title);
    if (miniPlay.nextSibling !== miniNext) miniPlay.after(miniNext);
  }
}

function scanMini() {
  const sources = [];
  function add(view, source, tab) {
    try {
      // Hidden tabs are muted by the shell even while their media keeps playing.
      if (shouldMute() || (tab ? tab.tabMuted || mutedSites.has(audioHost(tab)) : view.isAudioMuted())) return;
      const url = view.getURL();
      const saved = miniPaused.get(view);
      const paused = saved && saved.url === url && Date.now() - saved.at < 1800000;
      const audible = tab?.playing || view.isCurrentlyAudible();
      if (!audible && !paused) return;
      // Chromium can report residual audio briefly after pause.
      if (audible && paused && Date.now() - saved.at > 1500) miniPaused.delete(view);
      sources.push({ ...source, view, url, paused: !!paused && miniPaused.has(view) });
    } catch { /* detached or loading */ }
  }
  for (const [panel, view] of panelViews) {
    if (panelOpen !== panel) add(view, { panel, title: panelHost(panel) });
  }
  for (const t of tabs) {
    if (!t.sleeping && t.id !== activeId) add(t.view, { id:t.id, title:t.title || T('Playing') }, t);
  }
  miniSources = sources;
  miniSrc = sources.find(s => s.view === miniSrc?.view) || sources[0] || null;
  drawMini();
}

function closeGxMenu() {
  if (gxMenu.hidden) return;
  if (gxMenu.contains(document.activeElement)) crestEl.focus();
  gxMenu.hidden = true;
  crestEl.classList.remove('open');
  crestEl.setAttribute('aria-expanded', 'false');
}

// Take the committed guest URL at invocation time. The address field may contain
// an unfinished search and the cached tab title may belong to a previous page.
function pageToCopy() {
  const view = current()?.view;
  if (!view || mode !== 'real' || bossOn) return null;
  try {
    const url = new URL(safeUrl(view));
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

async function copyPage(markdown) {
  const url = pageToCopy();
  if (!url) return toast('Not available.');
  let title = '';
  try { title = current().view.getTitle().replace(/\s+/gu, ' ').trim(); } catch { /* use the URL */ }
  let text = title && title !== url ? title + '\n' + url : url;
  if (markdown) {
    // Escape Markdown punctuation in the label and preserve literal URL parentheses.
    const label = (title || url).replace(/[\\[\]()*_<>~&\x60]/g, '\\$&');
    const href = url.replace(/[()&]/g, '\\$&');
    text = '[' + label + '](' + href + ')';
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied');
  } catch { toast('Copy failed'); }
}

// Only an explicit menu or palette command creates a QR image of the committed URL.
function showPageQR() {
  const url = pageToCopy();
  if (!url) return toast('Not available.');
  const view = current().view;
  const modules = LocalQR.encode(url);
  if (!modules) return toast('Not available.');
  const size = modules.length + 8; // four-module quiet zone on every side
  const scale = Math.max(2, Math.floor(400 / size));
  const canvas = el('canvas', { id: 'page-qr', width: size * scale, height: size * scale });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', T('QR code'));
  Object.assign(canvas.style, {
    display: 'block', margin: '0 auto', maxWidth: '100%', height: 'auto',
    backgroundColor: '#fff', imageRendering: 'pixelated', forcedColorAdjust: 'none',
  });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  modules.forEach((row, y) => row.forEach((value, x) => {
    if (value) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
  }));
  const shownUrl = el('p', { textContent: url, dir: 'ltr' });
  Object.assign(shownUrl.style, { overflowWrap: 'anywhere', userSelect: 'text', textAlign: 'start' });
  openModal(T('QR code'), body => {
    body.append(canvas, shownUrl);
    const navigate = e => { if (e.isMainFrame) closeModal(); };
    view.addEventListener('did-start-navigation', navigate);
    view.addEventListener('did-navigate-in-page', navigate);
    modalCleanup = () => {
      view.removeEventListener('did-start-navigation', navigate);
      view.removeEventListener('did-navigate-in-page', navigate);
      canvas.width = canvas.height = 0;
      shownUrl.textContent = '';
    };
  });
}

function menuEntries(collect) {
  const real = mode === 'real';
  const item = (label, keys, fn, opts = {}) => {
    if (collect) collect(label, keys, fn);
    const b = el('button', { className: 'gm-item' + (opts.danger ? ' danger' : ''), type: 'button' }, el('span', { textContent: label }), el('kbd', { textContent: keys || '' }));
    b.addEventListener('click', () => { closeGxMenu(); fn(); });
    return b;
  };
  const sep = () => el('div', { className: 'gm-sep' });
  const vbtn = (label, keys, fn) => {
    if (collect) collect(label, keys, fn);
    const b = el('button', { className: 'gm-vbtn', type: 'button', textContent: label, title: label + ' (' + keys + ')' }); b.addEventListener('click', () => { closeGxMenu(); fn(); }); return b; };
  return [
    el('div', { className: 'gm-head' }, el('b', { textContent: 'SULTAN' }), el('span', { textContent: real ? T('Private by default') : T('Browser') })),
    item('New tab', 'Ctrl+T', () => newTab()),
    item('Reopen closed tab', 'Ctrl+Shift+T', () => HOTKEYS['reopen-tab']()),
    item('Search in tabs', 'Ctrl+Space', openTabSearch),
    ...(real ? [item(T('Paste') + ' → ' + T('Open') + ' / ' + T('Search the web'), '', pasteAndGo)] : []),
    item('Command palette', 'Ctrl+K', () => commandPalette.open()),
    ...(real ? [item('Page snapshot', 'Ctrl+Shift+S', () => pageSnapshot.open())] : []),
    sep(),
    ...(pageToCopy() ? [
      item(T('Copy title and URL'), '', () => copyPage(false)),
      item(T('Copy title and URL') + ' (Markdown)', '', () => copyPage(true)),
      item(T('QR code'), '', showPageQR),
    ] : []),
    item('Translate page', '', () => toggleTranslate(true)),
    item('Reader mode', '', () => toggleReader()),
    item('Print\u2026', 'Ctrl+P', () => printPage()),
    sep(),
    // video tools for the video on this page, wherever it sits (also inside embedded players)
    el('div', { className: 'gm-video', id: 'gm-video', hidden: true },
      el('div', { className: 'gm-label', textContent: 'Video on this page' }),
      el('div', { className: 'gm-vrow' },
        vbtn('Theater', 'Alt+T', () => toggleTheater()), vbtn('Pop-out', 'Alt+P', () => togglePip()), vbtn('Loop', 'Alt+R', () => abLoop())),
      el('div', { className: 'gm-vrow' },
        vbtn('\u2212 Speed', 'Alt+[', () => changeSpeed(-0.25)), vbtn('Speed +', 'Alt+]', () => changeSpeed(0.25)), vbtn('Save', 'Alt+D', () => saveVideo())),
      sep()),
    item('Favorites', '', () => document.getElementById('btn-favs').click()),
    item('History', 'Ctrl+H', () => document.getElementById('btn-history').click()),
    item('Downloads', 'Ctrl+J', () => document.getElementById('btn-downloads').click()),
    ...(real ? [item('Private videos', '', () => document.getElementById('btn-videos').click()), item('Saved logins', '', () => document.getElementById('btn-logins').click())] : []),
    sep(),
    item('Sultan Control', '', () => document.getElementById('btn-control').click()),
    item('Quick setup (look and colour)', '', () => openQuick()),
    item('Settings', '', () => document.getElementById('btn-settings').click()),
    ...(real ? [item('Welcome guide', '', () => openTour())] : []),
    sep(),
    item('Lock Sultan', 'Ctrl+Shift+X', manualLock),
    item('Close Sultan', 'Alt+F4', () => window.sultan.quit(), { danger: true }),
  ];
}

function openGxMenu() {
  closeQuick(); closePanel();
  gxMenu.replaceChildren(...menuEntries());
  for (const button of gxMenu.querySelectorAll('button')) button.setAttribute('role', 'menuitem');
  gxMenu.hidden = false;
  crestEl.setAttribute('aria-expanded', 'true');
  gxMenu.querySelector('button').focus();
  crestEl.classList.add('open');
  // show the video tools only when this page (or a player embedded in it) has a video
  runInVideoFrame('true').then((r) => { const box = document.getElementById('gm-video'); if (box && r && r.found && !gxMenu.hidden) box.hidden = false; });
  sound('open');
}

function updateHangBar() {
  const t = current();
  hangBar.hidden = !(t && t.hung && !t.hangWaiting);
}

// Electron doesn't report frozen embedded pages reliably, so Sultan checks the tab you're looking at
// itself: a tiny question every 3 seconds; no answer within 5 seconds means the page is stuck.
function pingActiveTab() {
  const t = current();
  if (!t || t.sleeping || t.pingPending || document.hidden) return;
  try { if (t.view.isLoading() || !/^https?:/.test(t.view.getURL())) return; } catch { return; }
  t.pingPending = true;
  let answered = false;
  Promise.resolve().then(() => t.view.executeJavaScript('1')).catch(() => {}).then(() => {
    answered = true; t.pingPending = false;
    if (t.hung) { t.hung = false; t.hangWaiting = false; updateHangBar(); }
  });
  setTimeout(() => { if (!answered && tabs.includes(t)) { t.hung = true; updateHangBar(); } }, 5000);
}
