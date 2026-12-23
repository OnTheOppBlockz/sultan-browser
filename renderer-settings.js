// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

async function saveSetting(patch) {
  settings = await window.sultan.setSettings(patch);
  onSettings();
}

function appearanceChoice(body, key, label, options) {
  const select = el('select', { id: 'look-' + key });
  for (const [value, name] of options) {
    select.append(el('option', { value, textContent: T(name), selected: settings[key] === value }));
  }
  select.addEventListener('change', () => saveSetting({ [key]: select.value }));
  body.append(el('div', { className: 'row appearance-choice' },
    el('label', { className: 'label', htmlFor: select.id, textContent: T(label) }), select));
}

function applyShellScale() {
  const scale = mode === 'real' ? Number(visual.shellScale) / 100 : 1;
  document.documentElement.style.setProperty('--shell-scale', String(scale));
}

function visualChoice(body, key, label) {
  const select = el('select', { id: 'look-' + key });
  const isClock = key === 'clockLayout';
  const options = isClock ? [['off', 'Off'], ...visualOptions[key]] : visualOptions[key];
  const selected = isClock && !settings.startClock ? 'off' : visual[key];
  for (const [value, name] of options) {
    select.append(el('option', { value, textContent: T(name), selected: selected === value }));
  }
  select.onchange = () => {
    if (select.value !== 'off') {
      visual[key] = select.value;
      try { localStorage.setItem('sultan-' + key, visual[key]); } catch { /* session only */ }
    }
    if (isClock && !!settings.startClock !== (select.value !== 'off')) {
      return saveSetting({ startClock: select.value !== 'off' });
    }
    if (key === 'shellScale') {
      applyShellScale();
      select.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (key === 'shellTheme') document.documentElement.dataset.shellTheme = visual.shellTheme;
    else { refreshStartPage(); refreshOpenStartPages(); }
  };
  body.append(el('div', { className: 'row appearance-choice' },
    el('label', { className: 'label', htmlFor: select.id, textContent: label }), select));
}

function addSoundVolume(body) {
  const volume = el('input', { id: 'ui-volume', type: 'range', min: 0, max: 100, value: settings.uiSoundVolume ?? 35 });
  const value = el('span', { className: 'volume-value' });
  const sync = () => {
    value.textContent = volume.value + '%';
    volume.setAttribute('aria-valuetext', value.textContent);
  };
  sync();
  volume.addEventListener('input', sync);
  volume.addEventListener('change', async () => {
    await saveSetting({ uiSoundVolume: Number(volume.value) });
    sound('toggle');
  });
  const label = el('label', { className: 'label', htmlFor: volume.id, textContent: T('Sound volume') });
  body.append(el('div', { className: 'row' }, label, volume, value));
}

function wireSwitch(box, key, label) {
  box.dataset.setting = key;
  box.setAttribute('aria-label', T(label));
  box.addEventListener('change', async () => {
    await saveSetting({ [key]: box.checked });
    if (key === 'uiSounds') sound('toggle');
  });
}

function renderSearchEngine(body, start) {
  const eng = el('select', { id: 'search-engine', ariaLabel: T('Search engine') });
  for (const [value, provider] of Object.entries(SultanSearch.engines)) {
    eng.append(el('option', { value, textContent: provider.name, selected: settings.searchEngine === value }));
  }
  const custom = SultanSearch.custom(settings.searchTemplate);
  const choice = el('option', { value: 'custom', textContent: custom?.name || T('Add') + '…',
    selected: settings.searchEngine === 'custom' && !!custom });
  eng.append(choice);
  const input = el('input', { id: 'search-template', type: 'text', className: 'field', dir: 'ltr',
    autocomplete: 'off', spellcheck: false, maxLength: 2048, value: custom ? settings.searchTemplate : '',
    ariaLabel: T('Site address (https://...)') + ' · %s' });
  const save = el('button', { type: 'button', className: 'btn', textContent: T('Save') });
  const hint = el('div', { className: 'hint', role: 'status' });
  const editor = el('div', { hidden: eng.value !== 'custom' },
    el('div', { className: 'hint', dir: 'ltr', translate: false, textContent: 'https://example.com/search?q=%s' }),
    el('div', { className: 'row' }, el('div', { className: 'label' }, input), save), hint);
  function validateTemplate() {
    const valid = !!SultanSearch.custom(input.value.trim());
    save.disabled = !valid;
    input.setAttribute('aria-invalid', String(!valid && !!input.value));
    hint.textContent = !valid && input.value ? T('That doesn’t look like a web address.') : '';
  }
  input.oninput = validateTemplate;
  validateTemplate();
  eng.onchange = async () => {
    editor.hidden = eng.value !== 'custom';
    if (!editor.hidden) { input.focus(); return; }
    await saveSetting({ searchEngine: eng.value });
    start.options[0].textContent = engine().name;
  };
  save.onclick = async () => {
    const value = input.value.trim();
    if (eng.value !== 'custom' || !SultanSearch.custom(value)) return;
    await saveSetting({ searchEngine: 'custom', searchTemplate: value });
    choice.textContent = start.options[0].textContent = engine().name;
    toast('Address saved');
  };
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save.click(); }
  };
  body.append(el('div', {}, el('div', { className: 'row' }, el('label', { className: 'label', htmlFor: eng.id, textContent: T('Search engine') }), eng), editor));
}

function renderSiteSearch(body) {
  const box = el('div', { id: 'site-search' });
  const list = el('div');
  const add = el('button', { type: 'button', className: 'btn ghost', textContent: T('Add') });
  const save = el('button', { type: 'button', className: 'btn', textContent: T('Save') });
  const status = el('div', { className: 'hint', role: 'status' });
  const entries = () => [...list.children].map(row => ({
    key: row.querySelector('.site-key').value.trim(), template: row.querySelector('.site-url').value.trim(),
  }));
  function validate() {
    add.disabled = list.children.length >= SultanSearch.limit;
    const rows = entries();
    const keys = rows.map(row => SultanSearch.keyOf(row.key));
    for (const [i, row] of [...list.children].entries()) {
      const key = keys[i];
      const unique = keys.indexOf(key) === keys.lastIndexOf(key);
      const valid = SultanSearch.validKey(key);
      row.querySelector('.site-key').setAttribute('aria-invalid', String(!valid || !unique));
      row.querySelector('.site-url').setAttribute('aria-invalid', String(!SultanSearch.custom(rows[i].template)));
    }
    save.disabled = !SultanSearch.shortcuts(rows);
    status.textContent = save.disabled ? T('Could not save') : '';
  }
  function append(item = {}) {
    const key = el('input', { className: 'field site-key', value: item.key || '', maxLength: 32, ariaLabel: T('Name'),
      placeholder: 'wiki', spellcheck: false, autocomplete: 'off', dir: 'auto' });
    const url = el('input', { className: 'field site-url', value: item.template || '', maxLength: 2048,
      ariaLabel: T('Site address (https://...)') + ' · %s', placeholder: 'https://example.com/search?q=%s',
      spellcheck: false, autocomplete: 'off', dir: 'ltr' });
    key.setAttribute('aria-label', T('Name'));
    url.setAttribute('aria-label', T('Address') + ' · %s');
    const remove = el('button', { type: 'button', className: 'btn ghost', textContent: T('Remove') });
    const row = el('div', {}, el('div', { className: 'row' }, '@', el('div', { className: 'label' }, key), remove), url);
    remove.onclick = () => { row.remove(); validate(); add.focus(); };
    list.append(row);
    return key;
  }
  for (const item of SultanSearch.editableShortcuts(settings.siteSearch) || []) append(item);
  add.onclick = () => { if (!add.disabled) { append().focus(); validate(); } };
  list.oninput = validate;
  save.onclick = async () => {
    const siteSearch = SultanSearch.shortcuts(entries());
    if (!siteSearch) return;
    await saveSetting({ siteSearch });
    status.textContent = T('Address saved');
    hideSuggest();
  };
  box.append(el('div', { className: 'row' }, el('div', { className: 'label' },
    T('Search engine') + ' · ' + T('Shortcuts'),
    el('div', { className: 'hint' }, '@wiki ' + T('Search the web'))), add),
    list, el('div', { className: 'row' }, el('div', { className: 'label' }, status), save));
  validate();
  body.append(box);
}

function renderSettings(root) {
  const layout = settingsLayout(root);
  const pages = layout.pages;
  renderLanguageRows(pages.language);
  const category = { bookmarksBar: 'bookmarks', widevine: 'video', downloadGuard: 'downloads',
    keepSignedIn: 'privacy', keepHistory: 'privacy', saveLogins: 'privacy', autoUpdate: 'about' };
  let section = 'look';
  for (const entry of TOGGLES) {
    if (typeof entry === 'string') { section = entry; continue; }
    const [key, label, hint] = entry;
    const body = pages[category[key] || section];
    const box = el('input', { type: 'checkbox', className: 'sw', checked: !!settings[key] });
    wireSwitch(box, key, label);
    body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, label, el('div', { className: 'hint', textContent: hint })), box));
    if (key === 'uiSounds') {
      addSoundVolume(body);
      if (mode === 'real') {
        visualChoice(body, 'shellScale', T('Browser') + ' · ' + T('Zoom ').trim());
        visualChoice(body, 'shellTheme', T('Colours'));
        visualChoice(body, 'clockLayout', T('Clock on the Sultan page'));
        visualChoice(body, 'tileSize', T('Start page') + ' · ' + T('UI density'));
      }
      appearanceChoice(body, 'animations', 'Animations', [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']]);
      appearanceChoice(body, 'cornerStyle', 'Corner roundness', [['sharp', 'Sharp'], ['soft', 'Soft'], ['round', 'Round']]);
      appearanceChoice(body, 'uiDensity', 'UI density', [['compact', 'Compact'], ['normal', 'Normal'], ['roomy', 'Roomy']]);
      appearanceChoice(body, 'sidebarPosition', 'Sidebar position', [['left', 'Left'], ['right', 'Right']]);
      const wall = el('div', { className: 'row appearance-wall' });
      wall.append(el('div', { className: 'label' }, T('Start page wallpaper'),
        el('div', { className: 'hint', textContent: T('The wallpaper shows on the Sultan page.') })), wallpaperPicker());
      const customise = el('button', { id: 'customise-toolbar', className: 'btn ghost', textContent: T('Customise toolbar') });
      customise.onclick = toolbarEditor.open;
      body.append(el('div', { className: 'row' }, customise), wall);
    }
  }

  const range = el('input', { ariaLabel: T('Volume limit'), type: 'range', min: 10, max: 100, step: 5, value: settings.volumeCap });
  const rangeLabel = el('span', { textContent: settings.volumeCap + '%' });
  range.addEventListener('input', () => { rangeLabel.textContent = range.value + '%'; });
  range.addEventListener('change', () => saveSetting({ volumeCap: Number(range.value) }));
  pages.video.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Volume limit', el('div', { className: 'hint', textContent: 'Videos can never play louder than this.' })), range, rangeLabel));
  const forget = el('button', { className: 'btn ghost small', textContent: 'Forget' });
  forget.addEventListener('click', async () => { await window.sultan.videoPrefClear(); forget.textContent = 'Forgotten'; forget.disabled = true; });
  pages.video.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Remembered site settings', el('div', { className: 'hint', textContent: 'Clear saved video, zoom and reader settings for all sites.' })), forget));

  const idle = el('select', { ariaLabel: T('Auto-lock after') });
  for (const [value, text] of [[0, 'Never'], [5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes'], [60, '1 hour']]) {
    idle.append(el('option', { value, textContent: text, selected: settings.idleMinutes === value }));
  }
  idle.addEventListener('change', () => saveSetting({ idleMinutes: Number(idle.value) }));
  pages.lock.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Auto-lock after', el('div', { className: 'hint', textContent: 'Counts time without mouse or keyboard use on this PC. Never locks in fullscreen or while sound is playing.' })), idle));

  const start = el('select', { ariaLabel: T('Start page') });
  for (const [value, text] of [['google', engine().name], ['sultan', 'Sultan page']]) {
    start.append(el('option', { value, textContent: text, selected: settings.startPage === value }));
  }
  start.addEventListener('change', () => saveSetting({ startPage: start.value }));
  pages.tabs.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Start page', el('div', { className: 'hint', textContent: 'What new tabs and the Home button open: your search engine\u2019s home page, or the Sultan page.' })), start));
  const vs = el('select', { ariaLabel: T('Video button saves to') });
  for (const [value, text] of [['ask', 'Ask each time'], ['private', 'Private videos'], ['file', 'A normal file']]) vs.append(el('option', { value, textContent: text, selected: (settings.videoSave || 'ask') === value }));
  vs.addEventListener('change', () => saveSetting({ videoSave: vs.value }));
  pages.downloads.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Video button saves to', el('div', { className: 'hint', textContent: 'Private videos are encrypted and only play in Sultan. A normal file goes to a folder you choose.' })), vs));
  renderSearchEngine(pages.tabs, start);
  renderSiteSearch(pages.tabs);
  const gid = el('select', { ariaLabel: T('Google sign-in shows Sultan as') });
  for (const [value, text] of [['chrome', 'Google Chrome (default)'], ['firefox', 'Firefox']]) gid.append(el('option', { value, textContent: text, selected: (settings.googleIdentity || 'chrome') === value }));
  gid.addEventListener('change', () => saveSetting({ googleIdentity: gid.value }));
  pages.privacy.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Google sign-in shows Sultan as', el('div', { className: 'hint', textContent: 'If Google says \u201cThis browser or app may not be secure\u201d, switch this, close the sign-in window and try again.' })), gid));

  renderAutofillSection(pages.privacy);
  renderPermissionSection(pages.privacy);

  // Duress password
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Decoy password' }));
  const input = el('input', { type: 'password', className: 'field', placeholder: duressSet ? 'Change decoy password' : 'Set a decoy password', autocomplete: 'off' });
  const status = el('div', { className: 'hint', textContent: duressSet ? 'A decoy password is set.' : 'Entering this on the lock screen opens a plain browser with none of your favorites or settings.' });
  const save = el('button', { className: 'btn', textContent: 'Save' });
  save.addEventListener('click', async () => {
    const res = await window.sultan.setDuress(input.value);
    if (res.ok) { duressSet = true; input.value = ''; status.textContent = 'Decoy password saved.'; }
    else status.textContent = res.error;
  });
  const clear = el('button', { className: 'btn ghost', textContent: 'Remove' });
  clear.addEventListener('click', async () => {
    const res = await window.sultan.setDuress('');
    if (res.ok) { duressSet = false; status.textContent = 'Decoy password removed.'; }
  });
  pages.lock.append(el('div', { className: 'row' }, input, save, clear), status);

  // Change the main password (favorites and logins are re-encrypted with it)
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Change password' }));
  const oldPw = el('input', { type: 'password', className: 'field', placeholder: 'Current password', autocomplete: 'off' });
  const newPw = el('input', { type: 'password', className: 'field', placeholder: 'New password (at least 6 characters)', autocomplete: 'off' });
  const newPw2 = el('input', { type: 'password', className: 'field', placeholder: 'Repeat new password', autocomplete: 'off' });
  const changeBtn = el('button', { className: 'btn', textContent: 'Change password' });
  const changeNote = el('div', { className: 'hint', textContent: 'Your recovery key keeps working after a change.' });
  changeBtn.addEventListener('click', async () => {
    if (newPw.value !== newPw2.value) { changeNote.textContent = 'The new passwords don\u2019t match.'; return; }
    changeBtn.disabled = true;
    const res = await window.sultan.changePassword(oldPw.value, newPw.value);
    changeBtn.disabled = false;
    if (res.ok) { oldPw.value = newPw.value = newPw2.value = ''; changeNote.textContent = 'Password changed. Use the new one next time you unlock.'; }
    else changeNote.textContent = res.error;
  });
  pages.lock.append(el('div', { className: 'add-login' }, oldPw, newPw, newPw2, el('div', {}, changeBtn)), changeNote);

  // Recovery key: the only way back in if you forget your password
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Recovery key' }));
  const recBox = el('div');
  const drawRecovery = (shownKey) => {
    recBox.replaceChildren();
    if (shownKey) {
      const keyEl = el('div', { className: 'recovery-key', textContent: shownKey });
      const copy = el('button', { className: 'btn ghost small', textContent: 'Copy' });
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(shownKey); toast('Recovery key copied. Paste it somewhere safe, then clear your clipboard.'); } catch { toast('Copy failed. Write the key down instead.'); }
      });
      const done = el('button', { className: 'btn small', textContent: 'I\u2019ve saved it' });
      done.addEventListener('click', () => drawRecovery());
      recBox.append(
        el('div', { className: 'hint', textContent: 'Write this down or keep it somewhere safe outside this PC. It is shown only once, and anyone who has it can reset your password.' }),
        keyEl, el('div', { className: 'row' }, el('div', { className: 'label' }), copy, done));
      return;
    }
    const status = el('div', { className: 'label' }, recoverySet ? 'Recovery key created' : 'No recovery key yet',
      el('div', { className: 'hint', textContent: recoverySet
        ? 'If you forget your password, use \u201cForgot password?\u201d on the lock screen. Making a new key stops the old one working.'
        : 'Without one, a forgotten password means your favorites and logins are lost for good.' }));
    const make = el('button', { className: 'btn' + (recoverySet ? ' ghost' : ''), textContent: recoverySet ? 'Make a new key' : 'Create recovery key' });
    make.addEventListener('click', async () => {
      const res = await window.sultan.recoveryCreate();
      if (res.ok) { recoverySet = true; document.getElementById('nagbar').hidden = true; drawRecovery(res.key); } else toast(res.error || 'Could not create a recovery key');
    });
    const row = el('div', { className: 'row' }, status, make);
    if (recoverySet) {
      const remove = el('button', { className: 'btn ghost', textContent: 'Remove' });
      remove.addEventListener('click', async () => { await window.sultan.recoveryRemove(); recoverySet = false; drawRecovery(); });
      row.append(remove);
    }
    recBox.append(row);
  };
  drawRecovery();
  pages.lock.append(recBox);

  // Encrypted backup of favorites, logins, Watch later and video settings
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Backup' }));
  const bkPw = el('input', { type: 'password', className: 'field', placeholder: 'Your Sultan password', autocomplete: 'off' });
  const bkSave = el('button', { className: 'btn', textContent: 'Export backup\u2026' });
  const bkLoad = el('button', { className: 'btn ghost', textContent: 'Restore from backup\u2026' });
  const bkNote = el('div', { className: 'hint', textContent: 'Saves your favorites, logins, Watch later list and video settings to one file, encrypted with your Sultan password. To restore, enter the password the backup was made with. Restoring adds to what you have and never overwrites it.' });
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const runBackup = async (restore) => {
    if (!bkPw.value) { bkNote.textContent = 'Enter your password first.'; bkPw.focus(); return; }
    bkSave.disabled = bkLoad.disabled = true;
    const res = restore ? await window.sultan.backupImport(bkPw.value) : await window.sultan.backupExport(bkPw.value);
    bkSave.disabled = bkLoad.disabled = false;
    if (res.cancelled) return;
    if (!res.ok) { bkNote.textContent = res.error; return; }
    bkPw.value = '';
    if (restore) {
      favorites = res.favorites; refreshStartPage();
      const a = res.added;
      bkNote.textContent = a.favorites + a.logins + a.watchLater
        ? 'Restored ' + plural(a.favorites, 'favorite') + ', ' + plural(a.logins, 'login') + ' and ' + plural(a.watchLater, 'Watch later item') + '.'
        : 'Nothing new to restore: you already have everything in that backup.';
    } else {
      const c = res.counts;
      bkNote.textContent = 'Backup saved: ' + plural(c.favorites, 'favorite') + ', ' + plural(c.logins, 'login') + ', ' + plural(c.watchLater, 'Watch later item') + '. Keep the file somewhere safe, like a USB stick.';
    }
  };
  bkSave.addEventListener('click', () => runBackup(false));
  bkLoad.addEventListener('click', () => runBackup(true));
  pages.lock.append(el('div', { className: 'add-login' }, bkPw, el('div', {}, bkSave, ' ', bkLoad)), bkNote);

  // Help: the welcome guide again
  pages.about.append(el('div', { className: 'section-title', textContent: 'Help' }));
  const tourBtn = el('button', { className: 'btn ghost', textContent: 'Show the welcome guide' });
  tourBtn.addEventListener('click', () => { closeModal(); openTour(); });
  pages.about.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Welcome guide', el('div', { className: 'hint', textContent: 'The panic and boss keys, sound, the recovery key and updates, in one page.' })), tourBtn));

  // Shortcut reference, with the two keys that work from any app made changeable
  const editableKeys = [];
  for (const [which, label, hint] of [
    ['panicKey', 'Panic key', 'Locks and wipes from any app.'],
    ['bossKey', 'Boss key', T('Swaps to a harmless-looking document and mutes sound. Press it again to come back.')],
  ]) {
    const btn = el('button', { className: 'btn ghost small keycap', textContent: prettyKey(settings[which]), title: 'Click, then press the new key combination' });
    const reset = el('button', { className: 'btn ghost small', textContent: 'Default' });
    const note = el('div', { className: 'hint', textContent: hint });
    let capturing = false;
    const stop = async () => { capturing = false; window.removeEventListener('keydown', onKey, true); await window.sultan.pauseKeys(false); };
    const onKey = async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { await stop(); btn.textContent = prettyKey(settings[which]); return; }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return; // wait for the actual key
      const named = { ' ': 'Space', ArrowUp: null, ArrowDown: null, ArrowLeft: null, ArrowRight: null };
      // Use the physical key for letters, digits and F-keys (Alt/Shift can change e.key)
      let k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit[0-9]$/.test(e.code) ? e.code.slice(5) : /^F\d{1,2}$/.test(e.code) ? e.code
        : e.key in named ? named[e.key] : (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      if (!k) return;
      const combo = [e.ctrlKey && 'CommandOrControl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
      await stop();
      const res = await window.sultan.setKey(which, combo);
      if (res.ok) { settings[which] = res.key; note.textContent = hint; toast(label + ': ' + prettyKey(res.key)); refreshKeyHints(); }
      else note.textContent = res.error;
      btn.textContent = prettyKey(settings[which]);
    };
    btn.addEventListener('click', async () => {
      if (capturing) return;
      capturing = true;
      btn.textContent = 'Press keys\u2026';
      note.textContent = 'Hold Ctrl or Alt and press a key. Esc cancels.';
      await window.sultan.pauseKeys(true);
      window.addEventListener('keydown', onKey, true);
    });
    reset.addEventListener('click', async () => {
      const res = await window.sultan.setKey(which, 'default');
      if (res.ok) { settings[which] = res.key; btn.textContent = prettyKey(res.key); note.textContent = hint; refreshKeyHints(); } else note.textContent = res.error;
    });
    const keyLabel = T(label);
    btn.id = 'key-' + which;
    const name = el('span', { id: 'key-name-' + which, textContent: keyLabel });
    btn.setAttribute('aria-labelledby', name.id + ' ' + btn.id);
    reset.setAttribute('aria-label', keyLabel + ' · ' + T('Default'));
    editableKeys.push(el('div', { className: 'row' }, el('div', { className: 'label' }, name, note), btn, reset));
  }
  pages.shortcuts.filterShortcuts = buildShortcuts(pages.shortcuts, editableKeys);

  // Erase everything now: same as the 5-wrong-passwords wipe, on purpose
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Erase Sultan' }));
  const wipePw = el('input', { type: 'password', className: 'field', placeholder: 'Your Sultan password', autocomplete: 'off' });
  const wipeBtn = el('button', { className: 'btn danger', textContent: 'Erase everything' });
  const wipeNote = el('div', { className: 'hint', textContent: 'Deletes your password, favorites, logins, Watch later list, private videos, saved tabs, settings and recovery key from this PC, then starts fresh. Make a backup first if you want to keep anything. This can\u2019t be undone.' });
  let wipeArmed = false;
  wipeBtn.addEventListener('click', async () => {
    if (!wipePw.value) { wipeNote.textContent = 'Enter your password first.'; wipePw.focus(); return; }
    if (!wipeArmed) {
      wipeArmed = true; wipeBtn.textContent = 'Click again to erase';
      setTimeout(() => { wipeArmed = false; wipeBtn.textContent = 'Erase everything'; }, 4000);
      return;
    }
    wipeBtn.disabled = true;
    const res = await window.sultan.wipeNow(wipePw.value);
    if (!res.ok) { wipeBtn.disabled = false; wipeArmed = false; wipeBtn.textContent = 'Erase everything'; wipeNote.textContent = res.error; }
  });
  pages.lock.append(el('div', { className: 'add-login' }, wipePw, el('div', {}, wipeBtn)), wipeNote);

  // About: which engine Sultan runs on (security fixes arrive with newer versions)
  const about = el('div', { className: 'hint about', textContent: 'Sultan' });
  pages.about.append(about);
  window.sultan.about().then((a) => {
    if (!a) return;
    const age = a.ageDays < 45 ? 'up to date' : 'about ' + Math.round(a.ageDays / 30) + ' months old';
    about.textContent = 'Sultan ' + a.version + '  \u00b7  Chromium ' + a.chrome + '  \u00b7  Electron ' + a.electron + ' (' + age + '). ' +
      (a.old ? 'This engine no longer gets security fixes. A Sultan update with a newer engine fixes this, and installs by itself once it is published.'
             : 'Security fixes arrive with Sultan updates, which install by themselves.');
    about.classList.toggle('warn', !!a.old);
  });
  // whether Netflix & co. can play here
  const drm = el('div', { className: 'hint about' });
  pages.about.append(drm);
  window.sultan.widevineStatus().then((w) => {
    if (!w) return;
    drm.textContent = 'Protected streaming (Widevine): ' + ({ ready: 'ready' + (w.version ? ', version ' + w.version : ''), installing: 'being set up\u2026', failed: 'could not be set up (check the internet connection, then restart Sultan)', off: 'switched off', unsupported: 'not available in this build' }[w.state] || w.state) + '.';
  }).catch(() => {});

  layout.finish();

}

function openWhatsNew(version) {
  openModal('Sultan ' + version.split('.').slice(0, 2).join('.'), (body) => {
    body.append(el('div', { className: 'hint', textContent: 'What\u2019s new in this update. Everything you had is still here.' }));
    const grid = el('div', { className: 'whatsnew' });
    for (const [title, text] of WHATS_NEW[version.split('.')[0]] || []) grid.append(el('div', { className: 'wn-card' }, el('b', { textContent: title }), el('span', { textContent: text })));
    const go = el('button', { className: 'btn', textContent: 'Let\u2019s go' });
    go.addEventListener('click', closeModal);
    body.append(grid, el('div', { className: 'wn-foot' }, go));
  });
}

function openTour() {
  saveSetting({ tourDone: true });
  openModal('Welcome to Sultan', (body) => {
    body.classList.add('tour');
    const card = (icon, title, text, extra) => {
      const c = el('div', { className: 'tour-card' },
        el('div', { className: 'tour-icon', innerHTML: icon }),
        el('div', { className: 'tour-text' }, el('div', { className: 'tour-title' }, title), el('div', { className: 'hint', textContent: text })));
      if (extra) c.querySelector('.tour-text').append(extra);
      return c;
    };
    const kbd = (k) => el('kbd', { className: 'tour-key', textContent: prettyKey(k) });
    const I = (d) => '<svg viewBox="0 0 24 24">' + d + '</svg>';
    body.append(el('div', { className: 'hint tour-intro', textContent: 'Five things worth knowing. You can open this again any time from Settings > Help.' }));
    body.append(card(I('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>'),
      el('span', {}, 'Panic key: ', kbd(settings.panicKey || 'CommandOrControl+Shift+X')),
      'Locks Sultan instantly and wipes the session, from any app, even when Sultan is in the background.'));
    body.append(card(I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
      el('span', {}, 'Boss key: ', kbd(settings.bossKey || 'CommandOrControl+Shift+B')),
      'Swaps to a harmless-looking document and mutes sound. Press it again to come back.'));
    body.append(card(I('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M8 12h8"/>'),
      'Private by default',
      'Ads, trackers, disguised trackers and fingerprinting are blocked from the start, and every connection uses HTTPS when the site offers it.'));
    const rec = el('button', { className: 'btn', textContent: recoverySet ? 'Recovery key: done' : 'Create recovery key' });
    rec.disabled = !!recoverySet;
    rec.addEventListener('click', () => {
      closeModal(); openModal('Settings', renderSettings);
      const title = [...document.querySelectorAll('#modal-body .section-title')].find((e) => e.textContent === 'Recovery key' || e.textContent === T('Recovery key'));
      revealSetting(title);
    });
    body.append(card(I('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/>'),
      'Make a recovery key',
      'It is the only way back in if you forget your password. Write it on paper and keep it away from this PC.', el('div', { className: 'tour-action' }, rec)));
    body.append(card(I('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>'),
      'Updates install themselves',
      'When a new version is ready you\u2019ll see \u201cSultan x.y.z is ready\u201d. Click Restart now, or it installs next time you close Sultan.'));
    const go = el('button', { className: 'btn', textContent: 'Got it' });
    go.addEventListener('click', closeModal);
    body.append(el('div', { className: 'row tour-end' }, el('div', { className: 'label' }), go));
  });
  modalCleanup = () => modalBody.classList.remove('tour');
}

function prettyKey(k) { return String(k || '').replace(/CommandOrControl|Control/g, 'Ctrl'); }

function refreshKeyHints() {
  document.getElementById('btn-lock').title = 'Lock now (' + prettyKey(settings.panicKey || 'CommandOrControl+Shift+X') + ' from anywhere)';
}

function refreshOpenStartPages() {
  if (mode !== 'real') return;
  const look = JSON.stringify(startAppearance());
  if (lastLook === look) return;
  lastLook = look;
  const localStart = new URL('start.html', location.href).href;
  for (const { view } of tabs) {
    // Limit live previews to the app's local start page. No titles or addresses in this event.
    if (safeUrl(view).split('#')[0] !== localStart) continue;
    try {
      view.executeJavaScript(`if (location.href.split('#')[0] === ${JSON.stringify(localStart)}) {
        dispatchEvent(new CustomEvent('sultan-appearance', { detail: ${look} }));
      }`).catch(() => {});
    } catch { /* navigating away */ }
  }
}

function onSettings() {
  const compact = mode === 'real' && settings.compactTabs === true;
  if (tabsEl.classList.contains('compact') !== compact) {
    tabsEl.classList.toggle('compact', compact);
    updateStrip();
  }
  applyShellScale();
  document.documentElement.dataset.shellTheme = mode === 'real' ? visual.shellTheme : 'dark';
  SultanTheme.appearance(mode === 'real' ? settings : { animations: settings.animations });
  refreshOpenStartPages();
  applySidebarSetup();
  toolbarEditor.apply(mode === 'real' ? settings.toolbarButtons : undefined);
  updateTranslateBtn();
  refreshStartPage();
  updateStartLists({ provider: engine().name });
  refreshKeyHints();
  urlEl.placeholder = 'Search ' + engine().name + ' or enter address';
  // An open primary row holds a URL resolved before this settings update.
  // A removed shortcut must stay local, and a fallback must be visible.
  if (suggestions[0]?.kind === 'search' && suggestions[0].url !== toUrl(urlEl.value)) {
    const primary = buildSuggestions(urlEl.value)[0];
    if (!primary) hideSuggest();
    else { suggestions[0] = primary; drawSuggest(); }
  }
  if (!quickEl.hidden) drawQuick();
  updateShield();
  applyAudio();
  for (const t of tabs) if (t.view) injectCap(t.view);
}

function applySidebarSetup() {
  const off = new Set(settings.sidebarHide || []);
  for (const [key, id] of SIDEBAR_ITEMS) { const b = document.getElementById(id); if (b) b.classList.toggle('user-hidden', off.has(key)); }
  if (!sideSetup.hidden) drawSideSetup();
}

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
