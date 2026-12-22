// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

function setAccent(i) {
  accentIndex = SultanTheme.clamp(i);
  SultanTheme.save(accentIndex);
  if (mode !== 'decoy') SultanTheme.apply(SultanTheme.ACCENTS[accentIndex]);
  refreshStartPage();
  refreshOpenStartPages();
}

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
  if (focusIndex >= 0) quickBody.querySelectorAll(interactive)[focusIndex]?.focus({ preventScroll: true });
}

function openQuick() { closePanel(); closeWebPanel(); quickEl.hidden = false; drawQuick(); document.getElementById('quick-close').focus(); quickBtn.classList.add('active'); sound('open'); }

function closeQuick() { if (quickEl.hidden) return; if (quickEl.contains(document.activeElement)) quickBtn.focus(); quickEl.hidden = true; quickBody.replaceChildren(); quickBtn.classList.remove('active'); sound('close'); }

function soundLevel() {
  return settings.uiSounds && mode === 'real' && !muted && !bossOn && !focusLost &&
    !document.body.classList.contains('covered')
    ? (settings.uiSoundVolume ?? 35) : 0;
}

function sound(kind) {
  const level = soundLevel();
  if (level > 0) SultanSounds.play(kind, level);
}

function manualLock() {
  dismissedSuggestions.clear();
  hideSuggest();
  mutedSites.clear();
  clearRecentlyClosed();
  SultanSounds.queueLock(soundLevel());
  window.sultan.lock();
}
