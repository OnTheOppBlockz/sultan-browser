/* ====================== theme colour + Quick setup ====================== */

let accentIndex = SultanTheme.saved();
function setAccent(i) {
  accentIndex = SultanTheme.clamp(i);
  SultanTheme.save(accentIndex);
  if (mode !== 'decoy') SultanTheme.apply(SultanTheme.ACCENTS[accentIndex]);
  refreshStartPage();
  refreshOpenStartPages();
}
SultanTheme.apply(SultanTheme.ACCENTS[accentIndex]);

const quickEl = document.getElementById('quick');
const quickBody = document.getElementById('quick-body');
const quickBtn = document.getElementById('btn-quick');

let myWallpaperThumb = '';
// shrink a picture to at most `max` pixels wide/high, as a JPEG data address (nothing leaves the PC)
function shrinkPicture(file, max, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture')); };
    img.src = url;
  });
}
const WALLPAPERS = [['grid', 'Neon grid'], ['particles', 'Particles'], ['aurora', 'Aurora'], ['rain', 'Data rain'], ['orbit', 'Orbit'], ['weave', 'Weave'], ['dunes', 'Dunes'], ['none', 'Plain']];

function wallpaperPicker() {
  const wp = el('div', { className: 'wallpapers' });
  for (const [key, label] of WALLPAPERS) {
    const b = el('button', { className: 'wp wp-' + key, title: T(label) }, el('span', { textContent: T(label) }));
    b.addEventListener('click', async () => { await saveSetting({ wallpaper: key }); markSelection(); sound('click'); });
    wp.append(b);
  }
  // your own picture (like GX's custom wallpapers): kept encrypted with your password
  if (mode === 'real') {
    const mine = el('button', { className: 'wp wp-mine' + (settings.wallpaper === 'mine' ? ' sel' : ''), textContent: 'Your picture\u2026', title: 'Use a picture from this PC' });
    mine.replaceChildren(el('span', { textContent: mine.textContent }));
    if (myWallpaperThumb) mine.style.backgroundImage = 'url("' + myWallpaperThumb + '")';
    const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
    mine.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try {
        const pic = await shrinkPicture(f, 1920, 0.86);
        if (!(await window.sultan.wallpaperSet(pic))) throw new Error('refused');
        myWallpaperThumb = pic;
        mine.style.backgroundImage = 'url("' + pic + '")';
        await saveSetting({ wallpaper: 'mine' });
        markSelection();
        sound('click');
        toast('Your picture is the start page wallpaper now');
      } catch { toast('That picture couldn\u2019t be used'); }
    });
    wp.append(mine, file);
  }
  function markSelection() {
    for (const button of wp.querySelectorAll('button')) {
      const active = button.classList.contains('wp-' + settings.wallpaper);
      button.classList.toggle('sel', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }
  markSelection();
  return wp;
}

const QUICK_SWITCHES = [['tabPreviews', 'Tab previews when you hover'], ['dialPictures', 'Pictures of the sites on speed dials'], ['darkSites', 'Dark pages (sites that have a dark design)'], ['startClock', 'Clock on the Sultan page'], ['uiSounds', 'Interface sounds'], ['adblock', 'Block ads and trackers'], ['blurOnFocusLoss', 'Blur when Sultan loses focus']];
function drawQuick() {
  if (quickEl.hidden) return;
  const focusIndex = [...quickBody.querySelectorAll(interactive)].indexOf(document.activeElement);
  quickBody.replaceChildren();

  quickBody.append(el('div', { className: 'section-title', textContent: 'Theme colour' }));
  const sw = el('div', { className: 'swatches' });
  SultanTheme.ACCENTS.forEach((a, i) => {
    const label = a.custom ? T('Pick any colour') : a.name;
    const b = el('button', { className: 'swatch' + (i === accentIndex ? ' sel' : '') + (a.custom ? ' custom' : ''), textContent: label, title: label });
    b.setAttribute('aria-pressed', String(i === accentIndex));
    b.style.setProperty('--sw', a.color);
    b.style.setProperty('--sw-on', a.on);
    if (a.custom) {
      const pick = el('input', { type: 'color', value: a.color, className: 'swatch-pick' });
      pick.setAttribute('aria-label', 'Pick any accent colour');
      const use = () => { if (SultanTheme.setCustom(pick.value)) { setAccent(i); b.style.setProperty('--sw', SultanTheme.ACCENTS[i].color); b.style.setProperty('--sw-on', SultanTheme.ACCENTS[i].on); } };
      pick.addEventListener('input', use);
      pick.addEventListener('change', () => { use(); sound('click'); drawQuick(); });
      b.addEventListener('click', () => { setAccent(i); pick.click(); });
      pick.hidden = true;
      sw.append(pick);
    } else {
      b.addEventListener('click', () => { setAccent(i); sound('click'); drawQuick(); });
    }
    sw.append(b);
  });
  quickBody.append(sw);

  quickBody.append(el('div', { className: 'section-title', textContent: 'Start page wallpaper' }));
  quickBody.append(wallpaperPicker());

  const start = el('select', { ariaLabel: T('New tabs open') });
  for (const [value, text] of [['google', engine().name], ['sultan', 'Sultan page']]) start.append(el('option', { value, textContent: text, selected: settings.startPage === value }));
  start.addEventListener('change', () => saveSetting({ startPage: start.value }));
  quickBody.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'New tabs open', el('div', { className: 'hint', textContent: 'The wallpaper shows on the Sultan page.' })), start));

  // Shaders, like GX's: a look laid over web pages
  quickBody.append(el('div', { className: 'section-title', textContent: 'Page shader' }));
  const shaders = el('div', { className: 'shaders' });
  for (const [key, label] of [['none', 'Off'], ['night', 'Night'], ['mono', 'Mono'], ['vivid', 'Vivid'], ['retro', 'Retro']]) {
    const b = el('button', { className: 'shader sh-' + key + ((settings.pageFilter || 'none') === key ? ' sel' : ''), textContent: label, title: label });
    b.setAttribute('aria-pressed', String((settings.pageFilter || 'none') === key));
    b.addEventListener('click', async () => { await saveSetting({ pageFilter: key }); sound('click'); drawQuick(); });
    shaders.append(b);
  }
  quickBody.append(shaders);

  quickBody.append(el('div', { className: 'section-title', textContent: 'Quick switches' }));
  for (const [key, label] of QUICK_SWITCHES) {
    const box = el('input', { type: 'checkbox', className: 'sw', checked: !!settings[key] });
    wireSwitch(box, key, label);
    quickBody.append(el('div', { className: 'row' }, el('div', { className: 'label', textContent: label }), box));
  }

  const all = el('button', { className: 'btn ghost', textContent: 'All settings' });
  all.addEventListener('click', () => { closeQuick(); openModal('Settings', renderSettings); });
  quickBody.append(el('div', { className: 'row' }, el('div', { className: 'label' }), all));
  if (focusIndex >= 0) {
    const target = quickBody.querySelectorAll(interactive)[focusIndex];
    if (target?.getClientRects().length && !target.disabled) target.focus({ preventScroll: true });
    if (!quickEl.contains(document.activeElement)) document.getElementById('quick-close').focus({ preventScroll: true });
  }
}

function openQuick() { if (mode !== 'real') return; closePanel(); closeWebPanel(); quickEl.hidden = false; drawQuick(); document.getElementById('quick-close').focus(); quickBtn.classList.add('active'); sound('open'); }
function closeQuick() { if (quickEl.hidden) return; if (quickEl.contains(document.activeElement)) quickBtn.focus(); quickEl.hidden = true; quickBody.replaceChildren(); quickBtn.classList.remove('active'); sound('close'); }
quickBtn.addEventListener('click', () => (quickEl.hidden ? openQuick() : closeQuick()));
document.getElementById('quick-close').addEventListener('click', closeQuick);

/* ====================== interface sounds (synthesised, off by default) ====================== */

let interfaceReady = false;
function soundLevel() {
  return settings.uiSounds && mode === 'real' && !bossOn && !focusLost &&
    !document.body.classList.contains('covered')
    ? (settings.uiSoundVolume ?? 35) : 0;
}
function sound(kind) {
  const level = soundLevel();
  if (level > 0) SultanSounds.play(kind, level);
}
let reportOpenTabs = () => {}; // set once Sultan is open (ui-start.js)
function manualLock() {
  reportOpenTabs(); // what you opened or closed in the last second counts too
  dismissedSuggestions.clear();
  hideSuggest();
  mutedSites.clear();
  clearRecentlyClosed();
  SultanSounds.queueLock(soundLevel());
  window.sultan.lock();
}
document.querySelector('.sidebar').addEventListener('pointerover', (e) => {
  const button = e.target.closest('button');
  if (button && !button.contains(e.relatedTarget) && e.pointerType === 'mouse') sound('hover');
});
document.addEventListener('change', (e) => {
  if (e.target.matches('input.sw:not([data-setting="uiSounds"])')) sound('toggle');
});
// soft click for toolbar buttons
document.querySelectorAll('.toolbar .nav-btn:not(#btn-quick)').forEach((b) => b.addEventListener('click', () => sound('click')));
// Typing feedback is limited to the browser's own search boxes.
document.addEventListener('keydown', (e) => { if (e.target.matches?.('#url, input[type="search"], #find-input, #tabsearch-input') && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key.length === 1 || e.key === 'Backspace')) sound('key'); }, true);

/* ====================== focus-loss cover + boss key ====================== */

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

window.sultan.onCursor((point) => {
  SultanGlow.aim(point); peekBars(point);
  if (point && linkHint.classList.contains('on')) linkHint.classList.toggle('aside', point.y > innerHeight - 50 && point.x < innerWidth * .6); // steps out of the way
});
// Full screen (F11): the bars are hidden until the mouse touches the top or the sidebar's edge
function peekBars(point) {
  const { classList } = document.body;
  if (!classList.contains('full') || !point) return;
  const bars = document.querySelector('.toolbar').getBoundingClientRect(), side = document.querySelector('.sidebar').getBoundingClientRect();
  const right = document.documentElement.dataset.sidebar === 'right';
  if (point.y <= 2 || (right ? point.x >= innerWidth - 2 : point.x <= 1)) classList.add('peek');
  else if (classList.contains('peek') && point.y > bars.bottom + 24 && (right ? point.x < side.left - 24 : point.x > side.right + 24)) classList.remove('peek');
}
function setFullScreen(full) {
  document.body.classList.toggle('full', full);
  document.body.classList.remove('peek');
  applyTabPosition();
  if (full && document.activeElement === urlEl) urlEl.blur(); // or the bars would stay for typing
}
window.sultan.onFullScreen(setFullScreen);
// A question ends the full screen of a page. Only when that is over can the question have the keyboard
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && !modalEl.hidden && !modalEl.contains(document.activeElement)) initialModalFocus();
});
// A site that fills the whole screen could draw a false lock screen and ask for your password. So Sultan says which site it is
const fullNote = el('div', { id: 'full-note', popover: 'manual', role: 'status', translate: false }); // (a popover: only those lie above a page that fills the screen)
document.body.append(fullNote);
let fullNoteTimer = null;
document.addEventListener('fullscreenchange', () => { // (the tab's own event comes earlier: the page would then cover the note)
  clearTimeout(fullNoteTimer);
  fullNote.hidePopover();
  const view = document.fullscreenElement;
  if (!view || !view.getURL) return;
  fullNote.replaceChildren(el('b', { textContent: hostOf(safeUrl(view)) }), el('span', { textContent: T('Full screen') }), el('kbd', { textContent: 'Esc' }));
  fullNote.showPopover();
  fullNoteTimer = setTimeout(() => fullNote.hidePopover(), 5000);
});
function syncStartMotion() {
  const visible = !focusLost && !bossOn;
  if (visible) SultanGlow.wake(); else SultanGlow.calm();
  for (const t of tabs) {
    if (/\/start\.html(#|$)/.test(safeUrl(t.view))) {
      try { t.view.executeJavaScript(`dispatchEvent(new CustomEvent('sultan-start-visibility', { detail: ${visible} }))`).catch(() => {}); } catch { /* not ready */ }
    }
  }
}
window.sultan.onWinFocus((focused) => {
  focusLost = !focused;
  syncStartMotion();
  applyAudio();
  if (focusLost && settings.blurOnFocusLoss) showCover();
  else document.body.classList.remove('covered');
});

window.sultan.onBoss((on) => {
  bossOn = on;
  if (on) { pageFind.close(false); pageSnapshot.cancel(); commandPalette.close(); closeTabSearch(); }
  document.body.classList.toggle('boss', on);
  syncStartMotion();
  document.title = on ? 'Q3 Budget Review' : mode === 'decoy' ? 'Browser' : 'Sultan';
  if (on) { closeModal(); closePanel(); closeQuick(); hideSuggest(); closePictureInPicture(); }
  applyAudio();
});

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
  lastBlockedPopup = ''; closeNotice(); // a stopped page belongs to what is cleared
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

/* ====================== hotkeys (sent from the main process) ====================== */

const HOTKEYS = {
  palette: () => commandPalette.open(),
  snapshot: () => pageSnapshot.open(),
  downloads: () => { closeModal(); openPanel('downloads', T('Downloads'), renderDownloads); },
  'new-tab': () => newTab(),
  'close-tab': () => { if (activeId) { closeTab(activeId); if (document.activeElement !== urlEl) focusPage(); } },
  'focus-url': () => { urlEl.focus(); urlEl.select(); },
  'next-tab': () => cycleTab(1),
  'prev-tab': () => cycleTab(-1),
  theater: toggleTheater,
  reload: () => { const t = current(); if (t) { if (t.sleeping) wakeTab(t); else move(t, () => reloadView(t.view)); } },
  'hard-reload': () => { const t = current(); if (!t) return; if (t.sleeping || failedPage(safeUrl(t.view))) HOTKEYS.reload(); else move(t, async () => { if (!(await window.sultan.formReload(guestId(t)))) t.view.reloadIgnoringCache(); }); },
  home: () => document.getElementById('btn-home').click(),
  'find-next': () => pageFind.next(1),
  'find-prev': () => pageFind.next(-1),
  'save-page': () => savePage(),
  'view-source': () => { const u = current() && safeUrl(current().view); if (/^https?:/.test(u)) newTab('view-source:' + u); },
  devtools: () => { const t = current(); if (t && !t.sleeping) window.sultan.devtools(t.view.getWebContentsId()); },
  history: () => { closeModal(); openPanel('history', T('History'), renderHistory); },
  find: pageFind.open,
  bookmark: bookmarkPage,
  'tab-search': openTabSearch,
  'zoom-in': () => zoom(1),
  'zoom-out': () => zoom(-1),
  'zoom-reset': () => zoom(0),
  'watch-later': saveToLater,
  'skip-back': () => skip(-10),
  'skip-forward': () => skip(10),
  'play-pause': playPause,
  'fresh-start': freshStart,
  back: () => { const t = current(); if (t && t.view.canGoBack()) move(t, () => t.view.goBack()); },
  forward: () => { const t = current(); if (t && t.view.canGoForward()) move(t, () => t.view.goForward()); },
  'reopen-tab': () => { const c = closedTabs.at(-1); if (c) reopenClosed(c.id); else toast('No closed tab to reopen'); },
  print: () => printPage(),
  translate: () => toggleTranslate(),
  reader: () => toggleReader(),
  'open-blocked': () => { if (lastBlockedPopup) { window.sultan.guardOpened(lastBlockedPopup); newTab(lastBlockedPopup); lastBlockedPopup = ''; closeNotice(); } },
};
for (let n = 1; n <= 9; n++) {
  HOTKEYS['tab-' + n] = () => { const list = tabs.filter((x) => inWs(x)); const t = n === 9 ? list[list.length - 1] : list[n - 1]; if (t) { activate(t.id); focusPage(); } };
}
// The same pinch, when the engine gives it to the window instead of the page (see guest-preload.js)
let pinched = 0;
window.addEventListener('wheel', (e) => {
  if (!e.ctrlKey || e.target.localName !== 'webview' || e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50) return;
  pinched += e.deltaY;
  if (Math.abs(pinched) < 25) return;
  const t = tabs.find((x) => x.view === e.target);
  if (t && !bossOn) zoom(pinched < 0 ? 1 : -1, t);
  pinched = 0;
}, { passive: true });
window.sultan.onWheelZoom((id, way) => { const t = tabs.find((x) => { try { return x.view.getWebContentsId() === id; } catch { return false; } }); if (t && !bossOn) zoom(way, t); });
window.sultan.onHotkey(name => {
  if (bossOn || !HOTKEYS[name]) return;
  pageFind.discard();
  pageSnapshot.discard();
  if (name !== 'palette') commandPalette.close();
  HOTKEYS[name]();
});
