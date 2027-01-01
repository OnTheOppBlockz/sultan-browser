/* ---------- background media sources ---------- */
const miniEl = document.getElementById('miniplayer');
const miniPlay = document.getElementById('mp-play');
const miniNext = el('button', { id:'mp-next', className:'nav-btn', hidden:true, textContent:'⇥' });
const miniPaused = new WeakMap();
const miniObserved = new WeakSet();
const miniDocuments = new WeakMap();
function miniDocument(view) {
  if (!miniObserved.has(view)) {
    miniObserved.add(view);
    miniDocuments.set(view, {});
    view.addEventListener('did-navigate', () => {
      miniPaused.delete(view);
      miniDocuments.set(view, {});
    });
  }
  return miniDocuments.get(view);
}
let miniSrc = null;
let miniSources = [];
let miniBusy = false;
const MINI_MEDIA = `const media = [];
  const walk = (root, depth) => {
    media.push(...root.querySelectorAll('video, audio'));
    if (depth >= 4) return;
    for (const e of root.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot, depth + 1);
  };
  walk(document, 0);
  const playing = media.filter(x => !x.paused && !x.ended);
  const back = media.filter(x => x.paused && !x.ended && window.__sultanMiniPaused?.some(entry => entry.node === x && entry.src === x.currentSrc));
  const manual = media.filter(x => x.paused && x.currentTime > 0 && !x.ended && !window.__sultanMiniPaused?.some(entry => entry.node === x));`;
const MEDIA_SCORE = (resume) => `(() => {
  ${MINI_MEDIA}
  return ${resume} ? (back.length ? 1e6 + back.length : manual.length ? 1 : -1) :
    (playing.length || -1);
})()`;
const MEDIA_TOGGLE = (resume) => `(async () => {
  ${MINI_MEDIA}
  if (!${resume}) {
    if (!playing.length) return 'none';
    playing.forEach(x => x.pause());
    window.__sultanMiniPaused = playing.map(node => ({ node, src: node.currentSrc }));
    return playing.every(x => x.paused) ? 'paused' : 'playing';
  }
  const pick = back.length ? back : manual.slice(0, 1);
  await Promise.allSettled(pick.map(x => x.play()));
  return pick.some(x => !x.paused && !x.ended) ? 'playing' : 'none';
})()`;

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
// The engine says when a tab starts or stops being heard, so silent tabs needn't be asked again and again
window.sultan.onTabAudible((wcId, on) => { const t = tabs.find((x) => guestId(x) === wcId); if (t) t.heard = on; });
function scanMini() {
  const sources = [];
  function add(view, source, tab) {
    try {
      if (shouldMute() || (tab ? tab.tabMuted || mutedSites.has(audioHost(tab)) : view.isAudioMuted())) return;
      const url = view.getURL();
      const saved = miniPaused.get(view);
      const paused = saved && saved.url === url && Date.now() - saved.at < 1800000;
      if (saved && !paused) miniPaused.delete(view);
      const audible = tab?.playing || view.isCurrentlyAudible();
      if (!audible && !paused) return;
      // Chromium can report residual audio briefly after pause.
      if (audible && paused && Date.now() - saved.at > 1500) miniPaused.delete(view);
      sources.push({ ...source, document: miniDocument(view), title: source.title || view.getTitle() || panelHost(source.panel), view, url, paused: !!paused && miniPaused.has(view) });
    } catch { /* detached or loading */ }
  }
  for (const [panel, view] of panelViews) {
    if (panelOpen !== panel) add(view, { panel });
  }
  for (const t of tabs) {
    if (!t.sleeping && t.id !== activeId && (t.playing || t.heard || miniPaused.has(t.view))) add(t.view, { id:t.id, title:t.title || T('Playing') }, t);
  }
  miniSources = sources;
  miniSrc = sources.find(s => s.view === miniSrc?.view) || sources[0] || null;
  drawMini();
}
setInterval(scanMini, 1200);
miniNext.onclick = () => {
  scanMini();
  if (miniNext.hidden) return;
  miniSrc = miniSources[(miniSources.indexOf(miniSrc) + 1) % miniSources.length];
  drawMini();
};
miniPlay.addEventListener('click', async () => {
  const src = miniSrc;
  if (!src || miniBusy || bossOn) return;
  scanMini();
  if (miniSrc?.view !== src.view || miniSrc.url !== src.url || miniSrc.document !== src.document) return;
  miniBusy = true;
  drawMini();
  try {
    const result = await window.sultan.videoRun(src.view.getWebContentsId(), MEDIA_SCORE(src.paused), MEDIA_TOGGLE(src.paused));
    const state = result?.found ? result.result : 'none';
    if (!src.view.isConnected || miniDocument(src.view) !== src.document || src.view.getURL() !== src.url || bossOn) return;
    const tab = tabs.find(t => t.view === src.view);
    if (tab && (state === 'paused' || state === 'playing')) {
      tab.playing = state === 'playing';
      updateTabAudio(tab);
    }
    if (state === 'paused') miniPaused.set(src.view, { url:src.url, at:Date.now() });
    else if (state === 'playing') miniPaused.delete(src.view);
    else { toast(T('Not available.')); return; }
    sound('click');
  } catch { if (!bossOn) toast(T('Not available.')); }
  finally { miniBusy = false; scanMini(); }
});
document.getElementById('mp-title').addEventListener('click', () => {
  if (!miniSrc || bossOn) return;
  if (miniSrc.panel) openWebPanel(miniSrc.panel); else activate(miniSrc.id);
  scanMini();
});

/* ---------- the Sultan menu (like the GX menu behind its logo) ---------- */
const gxMenu = document.getElementById('gxmenu');
const crestEl = document.getElementById('crest');
function closeGxMenu() {
  if (gxMenu.hidden) return;
  if (gxMenu.contains(document.activeElement)) crestEl.focus();
  gxMenu.hidden = true;
  crestEl.classList.remove('open');
  crestEl.setAttribute('aria-expanded', 'false');
}
gxMenu.addEventListener('keydown', e => {
  if (e.key === 'Tab') { closeGxMenu(); return; }
  const options = [...gxMenu.querySelectorAll('button')].filter(b => b.offsetWidth);
  const i = options.indexOf(document.activeElement);
  const dest = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: options.length - 1 }[e.key];
  if (!Number.isInteger(dest)) return;
  e.preventDefault();
  options[(dest + options.length) % options.length].focus();
});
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
    const b = el('button', { className: 'gm-item' + (opts.danger ? ' danger' : ''), type: 'button' }, el('span', { textContent: label, dir: 'auto' }), el('kbd', { textContent: keys || '', dir: 'ltr' }));
    b.addEventListener('click', () => { closeGxMenu(); fn(); });
    return b;
  };
  const sep = () => el('div', { className: 'gm-sep' });
  const vbtn = (label, keys, fn) => {
    if (collect) collect(label, keys, fn);
    const b = el('button', { className: 'gm-vbtn', type: 'button', textContent: label, dir: 'auto', title: label + ' (' + keys + ')' }); b.addEventListener('click', () => { closeGxMenu(); fn(); }); return b; };
  return [
    el('div', { className: 'gm-head' }, el('b', { textContent: 'SULTAN' }), el('span', { textContent: real ? T('Private by default') : T('Browser') })),
    item('New tab', 'Ctrl+T', () => newTab()),
    item('Reopen closed tab', 'Ctrl+Shift+T', () => HOTKEYS['reopen-tab']()),
    item('Search in tabs', 'Ctrl+Space', openTabSearch),
    ...(real ? [item('Saved tabs', '', openSavedTabs)] : []),
    ...(real ? [item(T('Paste and open'), '', pasteAndGo)] : []),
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
        vbtn('Theater', 'Alt+T', () => toggleTheater())),
      sep()),
    item('Favorites', '', () => document.getElementById('btn-favs').click()),
    item('History', 'Ctrl+H', () => document.getElementById('btn-history').click()),
    item('Downloads', 'Ctrl+J', () => document.getElementById('btn-downloads').click()),
    ...(real ? [item('Private videos', '', () => document.getElementById('btn-videos').click()), item('Saved logins', '', () => document.getElementById('btn-logins').click())] : []),
    sep(),
    // the decoy browser has none of these: they would show what this browser really is
    ...(real ? [
      item('Sultan Control', '', () => document.getElementById('btn-control').click()),
      item('Quick setup (look and colour)', '', () => openQuick()),
      item('Settings', '', () => document.getElementById('btn-settings').click()),
      item('Welcome guide', '', () => openTour()),
      sep()] : []),
    item('Lock Sultan', prettyKey(settings.panicKey || 'CommandOrControl+Shift+X'), manualLock),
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
  const source = current(), box = document.getElementById('gm-video');
  runInVideoFrame('true', undefined, source).then((r) => { if (box?.isConnected && current() === source && r?.found && !gxMenu.hidden) box.hidden = false; });
  sound('open');
}
crestEl.addEventListener('click', (e) => { e.stopPropagation(); if (gxMenu.hidden) openGxMenu(); else closeGxMenu(); });
document.addEventListener('mousedown', (e) => { if (!gxMenu.hidden && !gxMenu.contains(e.target) && !crestEl.contains(e.target)) closeGxMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !gxMenu.hidden) { e.preventDefault(); closeGxMenu(); } });
window.addEventListener('blur', closeGxMenu);
// Called by the extension host, not by a page's link handler. A separate
// workspace never supplies the opener or the sign-ins for an extension tab.
async function openExtensionTab(url, focus) {
  const ws = spaceOf(currentWs) ? 0 : currentWs;
  const t = newTab(url || START_PAGE, { ws, background: !focus });
  const view = t.view;
  // Wait only for this exact guest, even if other tabs open in the meantime.
  for (let n = 0; n < 100; n++) {
    if (!tabs.includes(t) || t.space || t.view !== view) return null;
    const id = guestId(t);
    if (id) return id;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return null;
}
window.sultan.onOpenTab((url) => newTab(url || START_PAGE, { opener: current() }));
// `from` is the page the link was on: you may have switched tabs since the click
window.sultan.onTabWasDownload((id) => { const t = tabs.find((x) => guestId(x) === id); if (t && tabs.length > 1) closeTab(t.id, []); });
window.sultan.onOpenTabBehind((url, from, extra) => {
  let opener = tabs.find((x) => { try { return x.view.getWebContentsId() === from; } catch { return false; } }) || current();
  const space = extra?.space; // the page may have closed meanwhile: its link still only opens with its own sign-ins
  if (Number.isInteger(space) && (opener?.space || 0) !== space) { if (space < 0 || spaceOf(space) !== space) return; opener = null; }
  newTab(url || START_PAGE, { extra, background: true, ...(opener ? { opener } : { ws: space }) });
});
window.sultan.onToast(toast);

// Popups to other sites are blocked; Alt+O opens the most recent one if it was something you wanted
let lastBlockedPopup = '';
const recentStoppedNotices = new Map();
function showStoppedNotice(url, words, meta, withSound = false) {
  lastBlockedPopup = url; // even a suppressed repeat is the most recent stopped address
  let key = null;
  if (meta?.repeatable === true && typeof meta.source === 'string') {
    try {
      const from = new URL(meta.source), to = new URL(url);
      if (/^https?:$/.test(from.protocol) && /^https?:$/.test(to.protocol)) key = JSON.stringify([from.origin, to.href]);
    } catch { /* no trustworthy source; keep showing the notice */ }
  }
  const now = Date.now();
  for (const [k, at] of recentStoppedNotices) if (now - at >= 60000) recentStoppedNotices.delete(k);
  if (key && recentStoppedNotices.has(key)) {
    if (notice && notice.url !== url) closeNotice(); // never leave an action labelled for a different destination
    return;
  }
  if (key) {
    if (recentStoppedNotices.size >= 128) recentStoppedNotices.delete(recentStoppedNotices.keys().next().value);
    recentStoppedNotices.set(key, now);
  }
  if (withSound) sound('blocked');
  let host = url;
  try { host = new URL(url).hostname; } catch { /* keep raw */ }
  stoppedNotice(url, host, words);
}
/* ---------- frozen pages: offer to wait or reload ---------- */
const hangBar = document.getElementById('hangbar');
function updateHangBar() {
  const t = current();
  hangBar.hidden = !(t && t.hung && !t.hangWaiting);
}
window.sultan.onTabHung((wcId, hung) => {
  const t = tabs.find((x) => { try { return x.view.getWebContentsId() === wcId; } catch { return false; } });
  if (!t) return;
  t.hung = hung;
  if (!hung) t.hangWaiting = false;
  updateHangBar();
});
// Electron doesn't report frozen embedded pages reliably, so Sultan checks the tab you're looking at
// itself: a tiny question every 3 seconds; no answer within 5 seconds means the page is stuck.
function pingActiveTab() {
  const t = current();
  if (!t || t.sleeping || t.pingPending || document.hidden) return;
  try { if (t.view.isLoading() || !/^https?:/.test(t.view.getURL())) return; } catch { return; }
  t.pingPending = true;
  let answered = false;
  const watchdog = setTimeout(() => { if (!answered && tabs.includes(t)) { t.hung = true; updateHangBar(); } }, 5000);
  Promise.resolve().then(() => t.view.executeJavaScript('1')).catch(() => {}).then(() => {
    answered = true; clearTimeout(watchdog); t.pingPending = false;
    if (t.hung) { t.hung = false; t.hangWaiting = false; updateHangBar(); }
  });
}
setInterval(pingActiveTab, 3000);
document.getElementById('hangbar-wait').addEventListener('click', () => { const t = current(); if (t) t.hangWaiting = true; updateHangBar(); });
document.getElementById('hangbar-reload').addEventListener('click', async () => {
  const t = current();
  if (!t) return;
  t.reloadAfterEnd = safeUrl(t.view) || t.sleepUrl;
  hangBar.hidden = true;
  let ended = false;
  try { ended = await window.sultan.endHungTab(t.view.getWebContentsId()); } catch { /* gone */ }
  if (!ended) { const u = t.reloadAfterEnd; t.reloadAfterEnd = null; try { t.view.reloadIgnoringCache(); } catch { if (u) go(t.view, u); } }
});

// A whole ad page was stopped: show "Sultan stopped an ad page" in that tab
window.sultan.onAdPageBlocked((wcId, url, code) => {
  const t = tabs.find((x) => { try { return x.view.getWebContentsId() === wcId; } catch { return false; } });
  if (!t) return;
  const page = new URL('error.html', location.href);
  page.search = new URLSearchParams({ c: code, d: '', u: url, ...errorTheme() }).toString();
  go(t.view, page.href);
});

window.sultan.onPopupBlocked((url, wcId, meta) => {
  // A pop-up that turned into another site on the way: its empty tab goes too
  const empty = wcId && tabs.find((t) => guestId(t) === wcId);
  if (empty && tabs.length > 1) closeTab(empty.id);
  showStoppedNotice(url, 'Blocked a popup to ', meta, true);
});
window.sultan.onRedirectBlocked((url, _wcId, meta) => {
  showStoppedNotice(url, 'Stopped this page sending you to ', meta);
});


// Ctrl+A selects text in fields, not the whole window
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'a' && !e.target.closest?.('input, textarea, [contenteditable]')) e.preventDefault();
});
