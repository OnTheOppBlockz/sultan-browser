/* ====================== settings ====================== */

const TOGGLES = [
  'look',
  ['bookmarksBar', T('Bookmarks bar'), T('Encrypted with your password. Your first 12 also appear as speed dials on the Sultan start page.')],
  ['startupSwords', 'Startup animation', 'Two swords clash, with sound, when Sultan starts.'],
  ['uiSounds', 'Interface sounds', 'Soft clicks and blips when you use Sultan\u2019s buttons, panels and tabs.'],
  'lock',
  ['wipeOnFailures', 'Erase everything after 5 wrong passwords', 'Wrong recovery keys count too. Your decoy password never counts as wrong.'],
  ['lockOnSleep', 'Lock when the PC sleeps or Windows locks', 'Closing the lid, sleep, or Win+L locks Sultan straight away.'],
  ['lockOnMinimize', 'Lock when minimised', 'Minimising the window locks Sultan.'],
  ['clearClipboard', 'Clear the clipboard when locking', 'Removes a copied link or text so it can\u2019t be pasted somewhere else later.'],
  'hiding',
  ['blurOnFocusLoss', 'Blur when Sultan loses focus', 'Hides the page behind a blurred cover as soon as you switch away.'],
  ['captureProtection', 'Block screenshots and screen sharing', 'Sultan shows up black in screen captures and recordings.'],
  ['disguise', 'Show as \u201cDocuments\u201d in the taskbar', 'Changes the window title and icon.'],
  'privacy',
  ['httpsOnly', 'Always use secure connections', 'Opens every site over https. If a site has no secure version, Sultan asks before opening it unprotected. Your router and other devices at home are left as they are.'],
  ['strictScripts', 'Strict mode for websites', 'Switches off the part of the browser engine that most attacks use. Safer, but games and very heavy websites run slower. Takes effect after a restart.'],
  ['fingerprintGuard', 'Block fingerprinting', 'Sites can recognise a PC without cookies by reading how it draws pictures and plays sound. Sultan changes these readouts slightly for every site, as Brave does.'],
  ['adblock', 'Block ads and trackers', 'Uses EasyList, EasyPrivacy and uBlock lists, refreshed daily.'],
  ['blockHarmful', 'Block scam sites and adult ads', 'Stops scam, phishing and malware sites with a warning, and always stops ads, pop-ups and redirects to adult sites, even where ad blocking is paused. The lists are checked on this PC, so nobody learns which sites you visit.'],
  ['cnameUncloak', 'Unmask disguised trackers', 'Some sites hide a tracker behind an address of their own. Sultan looks up where it really goes (over encrypted DNS) and blocks it, like Brave.'],
  ['widevine', 'Netflix, Disney+ and other protected streaming', 'Uses Google\u2019s Widevine module, which Sultan fetches once and keeps up to date. Takes effect after a restart.'],
  ['redirectGuard', 'Stop redirects to other sites', 'Pages can only send you to another site when you clicked a link there. Stops ads hijacking the tab. Alt+O opens a stopped address.'],
  ['downloadGuard', 'Ask before risky downloads', 'Asks before .exe, .msi, .bat, .scr and other program files are saved.'],
  ['virusCheck', 'Check downloads for viruses', 'Microsoft Defender on this PC checks every finished file. Sultan won’t open one with a threat.'],
  ['blockThirdPartyCookies', 'Block third-party cookies', 'Some players need these; turn off if a video won\u2019t load.'],
  'language',
  ['spellcheck', 'Check spelling while I type', 'Red underlines and suggestions (right-click the word) in your language and English. The dictionaries are downloaded once from Google; what you type never leaves your PC.'],
  ['translateOffer', 'Offer to translate pages', 'A translate button appears in the address bar on pages in another language. Only when you click it, the page\u2019s text is sent to Google Translate.'],
  ['autofill', 'Fill in addresses and cards', 'Offers your saved addresses and cards on order forms. They are encrypted with your password; card security codes are never saved.'],
  'tabs',
  ['compactTabs', T('Compact tabs'), ''],
  ['restoreTabs', 'Reopen my tabs after unlocking', 'Remembers your open tabs, encrypted with your password, and reopens them next time. The panic key never saves them.'],
  ['keepSignedIn', 'Stay signed in to sites', 'Your sites\u2019 sign-ins are kept encrypted with your password, so you don\u2019t have to sign in again after locking. Off: every lock signs you out everywhere.'],
  ['keepHistory', 'Keep history', 'History is kept encrypted with your password. Off: it\u2019s forgotten every time you lock.'],
  ['saveLogins', 'Offer to save and fill logins', 'Saved logins are encrypted and unavailable in Sultan while locked.'],
  ['autoUpdate', 'Update Sultan automatically', 'Sultan looks for new versions on its own website and on GitHub every few hours and installs them when you restart. Your password, favorites and logins are kept.'],
  'video',
  ['pauseOnUnplug', 'Pause when headphones disconnect', 'Pauses videos when your headphones are unplugged or Bluetooth headphones disconnect, so nothing plays through the speakers. Works when Windows lists the headphones as their own device.'],
  ['rememberVideo', 'Remember video, zoom and reader settings per site', 'Each site opens at the zoom, and its videos at the speed and volume, you last used there. Stored encrypted.'],
];

async function saveSetting(patch) {
  let accepted;
  try {
    accepted = await window.sultan.setSettings(patch);
    if (!accepted || typeof accepted !== 'object' || Array.isArray(accepted)) throw new Error('No settings returned');
  } catch {
    toast('Could not save');
    return false;
  }
  settings = accepted;
  onSettings();
  return true;
}

function appearanceChoice(body, key, label, options) {
  const select = el('select', { id: 'look-' + key });
  for (const [value, name] of options) {
    select.append(el('option', { value, textContent: T(name), selected: settings[key] === value }));
  }
  select.addEventListener('change', async () => {
    const wanted = select.value;
    const saved = await saveSetting({ [key]: wanted });
    if (select.value !== wanted) return;
    select.value = settings[key];
    if (saved && settings[key] !== wanted) toast('Could not save');
  });
  body.append(el('div', { className: 'row appearance-choice' },
    el('label', { className: 'label', htmlFor: select.id, textContent: T(label) }), select));
}

// The Trace look comes with an all-black start page. Only the old default pattern is replaced, and only once.
function blackStartPageOnce() {
  try {
    if (localStorage.getItem('sultan-trace') !== 'new') return;
    localStorage.setItem('sultan-trace', 'done');
  } catch { return; }
  if (shellLook() === 'trace' && settings.wallpaper === 'grid') saveSetting({ wallpaper: 'none' });
}
// The window buttons and the light that follows the mouse need to know the look
function reportLook() {
  if (!SultanGlow.lively()) SultanGlow.aim(null);
  window.sultan.shellLook(document.documentElement.dataset.shellTheme, SultanGlow.lively());
  try { localStorage.setItem('sultan-motion', document.documentElement.dataset.motion); } catch { /* the lock screen follows Windows */ }
}
function applyShellScale() {
  const own = mode === 'real';
  const root = document.documentElement;
  root.style.setProperty('--shell-scale', String(own ? Number(visual.shellScale) / 100 : 1));
  root.dataset.light = own ? visual.lightLevel : '100';
  root.style.setProperty('--light', String(own ? Number(visual.lightLevel) / 100 : 1));
  for (const name of ['--ui', '--hud']) {
    if (own && visual.shellFont) root.style.setProperty(name, JSON.stringify(visual.shellFont) + ', "Segoe UI", system-ui, sans-serif');
    else root.style.removeProperty(name);
  }
}
windowsLight.addEventListener('change', () => { if (mode === 'real' && visual.shellTheme === 'auto') onSettings(); });
function visualChoice(body, key, label) {
  const select = el('select', { id: 'look-' + key });
  const isClock = key === 'clockLayout';
  const options = isClock ? [['off', 'Off'], ...visualOptions[key]] : visualOptions[key];
  const selected = isClock && !settings.startClock ? 'off' : visual[key];
  for (const [value, name] of options) {
    select.append(el('option', { value, textContent: name.split(' \u00b7 ').map((part) => T(part)).join(' \u00b7 '), selected: selected === value }));
  }
  select.onchange = () => {
    if (select.value !== 'off') {
      visual[key] = select.value;
      try { localStorage.setItem('sultan-' + key, visual[key]); } catch { /* session only */ }
    }
    if (isClock && !!settings.startClock !== (select.value !== 'off')) {
      return saveSetting({ startClock: select.value !== 'off' });
    }
    if (['shellScale', 'lightLevel', 'shellFont'].includes(key)) {
      applyShellScale();
      if (key === 'lightLevel') { reportLook(); SultanGlow.sweep(); }
      select.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (key === 'shellTheme') { document.documentElement.dataset.shellTheme = shellLook(); reportLook(); SultanGlow.sweep(); }
    refreshStartPage();
    refreshOpenStartPages();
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
  let request = 0;
  box.addEventListener('change', async () => {
    const id = ++request, wanted = box.checked;
    const saved = await saveSetting({ [key]: wanted });
    if (id !== request) return;
    box.checked = !!settings[key];
    if (saved && box.checked !== wanted) toast('Could not save');
    if (saved && box.checked === wanted && key === 'uiSounds') sound('toggle');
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
    if (!(await saveSetting({ searchEngine: 'custom', searchTemplate: value }))) return;
    if (settings.searchEngine !== 'custom' || settings.searchTemplate !== value) {
      toast('Could not save');
      return;
    }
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
  for (const item of SultanSearch.shortcuts(settings.siteSearch) || []) append(item);
  add.onclick = () => { if (!add.disabled) { append().focus(); validate(); } };
  list.oninput = validate;
  save.onclick = async () => {
    const siteSearch = SultanSearch.shortcuts(entries());
    if (!siteSearch) return;
    const saved = await saveSetting({ siteSearch });
    if (!saved || JSON.stringify(settings.siteSearch) !== JSON.stringify(siteSearch)) {
      status.textContent = T('Could not save');
      return;
    }
    status.textContent = T('Address saved');
    hideSuggest();
  };
  box.append(el('div', { className: 'row' }, el('div', { className: 'label' },
    T('My search shortcuts'),
    el('div', { className: 'hint' }, '@wiki ' + T('Search the web'))), add),
    list, el('div', { className: 'row' }, el('div', { className: 'label' }, status), save));
  validate();
  body.append(box);
}

// Your own ad-block lists and rules
async function renderFilters(body) {
  const box = el('div', { id: 'my-filters' });
  body.append(box); // its place is taken before anything is waited for
  const have = await window.sultan.filters();
  if (!have) return;
  const area = (id, title, hint, lines, placeholder) => {
    const field = el('textarea', { id, className: 'field', rows: 3, dir: 'ltr', spellcheck: false, value: lines.join('\n'), placeholder });
    box.append(el('div', { className: 'filter-field' }, el('label', { htmlFor: id, textContent: T(title) }), el('div', { className: 'hint', textContent: T(hint) }), field));
    return field;
  };
  const lists = area('filter-lists', 'My filter lists', 'Addresses of extra ad-block lists, one per line. Lists for your languages load by themselves.', have.lists, 'https://example.com/list.txt');
  const rules = area('filter-rules', 'My filter rules', 'One per line, written as for uBlock Origin. They are kept encrypted.', have.rules, '||ads.example.com^\nexample.com##.banner');
  const status = el('div', { className: 'hint', role: 'status' });
  const save = el('button', { type: 'button', className: 'btn', textContent: T('Save') });
  save.onclick = async () => {
    save.disabled = true;
    const res = await window.sultan.saveFilters({ lists: lists.value, rules: rules.value }).catch(() => { status.textContent = T('Could not save'); return null; });
    save.disabled = false;
    if (!res) return;
    rules.value = res.rules.join('\n');
    // what didn't work stays in the box, so a typing mistake can be put right
    lists.value = [...res.lists, ...res.bad].join('\n');
    status.textContent = res.bad.length ? T('These addresses don\u2019t lead to a list:') + ' ' + res.bad.join(', ') : T('Filters saved');
  };
  box.append(el('div', { className: 'row' }, el('div', { className: 'label' }, status), save));
}

function renderSettings(root) {
  const layout = settingsLayout(root);
  const pages = layout.pages;
  renderLanguageRows(pages.language);
  const category = { bookmarksBar: 'bookmarks', widevine: 'video', downloadGuard: 'downloads', virusCheck: 'downloads',
    keepSignedIn: 'privacy', keepHistory: 'privacy', saveLogins: 'privacy', autoUpdate: 'about' };
  if (mode === 'real') pages.downloads.append(downloadLocationControls());
  let section = 'look';
  for (const entry of TOGGLES) {
    if (typeof entry === 'string') { section = entry; continue; }
    const [key, label, hint] = entry;
    const body = pages[category[key] || section];
    const box = el('input', { type: 'checkbox', className: 'sw', checked: !!settings[key] });
    wireSwitch(box, key, label);
    body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, label, el('div', { className: 'hint', textContent: hint })), box));
    if (key === 'adblock' && mode === 'real') renderFilters(body);
    if (key === 'uiSounds') {
      addSoundVolume(body);
      if (mode === 'real') {
        visualChoice(body, 'shellScale', T('Size of buttons and menus'));
        visualChoice(body, 'shellTheme', T('Colours'));
        visualChoice(body, 'lightLevel', T('Glow brightness'));
        visualChoice(body, 'shellFont', T('Font'));
        visualChoice(body, 'clockLayout', T('Clock on the Sultan page'));
        visualChoice(body, 'tileSize', T('Size of site shortcuts on the start page'));
      }
      appearanceChoice(body, 'animations', 'Animations', [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']]);
      appearanceChoice(body, 'cornerStyle', 'Corner shape', [['sharp', 'Sharp'], ['soft', 'Soft'], ['round', 'Round']]);
      appearanceChoice(body, 'uiDensity', 'Spacing between controls', [['compact', 'Compact'], ['normal', 'Normal'], ['roomy', 'Roomy']]);
      appearanceChoice(body, 'sidebarPosition', 'Sidebar position', [['left', 'Left'], ['right', 'Right']]);
      if (mode === 'real') appearanceChoice(body, 'tabPosition', 'Tab position', [['top', 'At the top'], ['side', 'On the side']]);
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
  pages.video.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Saved site settings', el('div', { className: 'hint', textContent: 'Clear saved video, zoom and reader settings for all sites.' })), forget));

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
  renderSearchEngine(pages.tabs, start);
  renderSiteSearch(pages.tabs);
  const gid = el('select', { ariaLabel: T('Google sign-in shows Sultan as') });
  for (const [value, text] of [['chrome', 'Google Chrome (default)'], ['firefox', 'Firefox']]) gid.append(el('option', { value, textContent: text, selected: (settings.googleIdentity || 'chrome') === value }));
  gid.addEventListener('change', () => saveSetting({ googleIdentity: gid.value }));
  pages.privacy.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Google sign-in shows Sultan as', el('div', { className: 'hint', textContent: 'If Google says \u201cThis browser or app may not be secure\u201d, switch this, close the sign-in window and try again.' })), gid));

  const dns = el('select', { ariaLabel: T('Address lookups (DNS)') });
  for (const [value, text] of [['cloudflare', 'Cloudflare'], ['quad9', 'Quad9'], ['system', 'Windows']]) dns.append(el('option', { value, textContent: text, translate: false, selected: settings.dnsProvider === value }));
  dns.addEventListener('change', () => saveSetting({ dnsProvider: dns.value }));
  pages.privacy.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Address lookups (DNS)', el('div', { className: 'hint', textContent: 'Turns site names into addresses. The provider you choose can see which sites you visit, but not which pages. Cloudflare and Quad9 are encrypted. Windows uses the setting of this PC.' })), dns));

  if (mode === 'real') {
    const make = el('button', { className: 'btn ghost', textContent: 'Choose in Windows\u2026' });
    make.addEventListener('click', async () => { if (!(await window.sultan.defaultSet())) toast('This works in the installed Sultan on Windows.'); });
    pages.tabs.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Default browser', el('div', { className: 'hint', textContent: 'Opens links from email and other programs in Sultan. Windows shows its settings: pick Sultan there. If Sultan is locked, the link opens after you unlock.' })), make));
  }
  if (mode === 'real') renderExtensions(pages.tabs);
  renderAutofillSection(pages.privacy);
  renderPermissionSection(pages.privacy);

  // Duress password
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Decoy password' }));
  const input = el('input', { type: 'password', className: 'field', placeholder: duressSet ? 'Change decoy password' : 'Set a decoy password', autocomplete: 'off' });
  const status = el('div', { className: 'hint', role: 'status', textContent: duressSet ? 'A decoy password is set.' : 'Entering this on the lock screen opens a plain browser with none of your favorites or settings.' });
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
  const newPw = el('input', { id: 'settings-new-password', type: 'password', className: 'field', autocomplete: 'off' });
  const newPwLabel = el('label', { className: 'hint password-requirement', htmlFor: newPw.id, textContent: 'New password (at least 10 characters)' });
  const newPw2 = el('input', { type: 'password', className: 'field', placeholder: 'Repeat new password', autocomplete: 'off' });
  const changeBtn = el('button', { className: 'btn', textContent: 'Change password' });
  const changeNote = el('div', { className: 'hint', role: 'status', textContent: 'Your recovery key keeps working after a change.' });
  changeBtn.addEventListener('click', async () => {
    if (newPw.value !== newPw2.value) { changeNote.textContent = 'The new passwords don\u2019t match.'; return; }
    changeBtn.disabled = true;
    const res = await window.sultan.changePassword(oldPw.value, newPw.value);
    changeBtn.disabled = false;
    if (res.ok) { oldPw.value = newPw.value = newPw2.value = ''; changeNote.textContent = 'Password changed. Use the new one next time you unlock.'; }
    else changeNote.textContent = res.error;
  });
  pages.lock.append(el('div', { className: 'add-login' }, oldPw, newPwLabel, newPw, newPw2, el('div', {}, changeBtn)), changeNote);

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

  // Sync between PCs through the user's own cloud folder
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Sync between your PCs' }));
  const syncBox = el('div');
  let syncDraw = 0, syncRefresh = null, syncClosed = false;
  const drawSync = async (code = '') => {
    const generation = ++syncDraw;
    syncRefresh = null;
    const st = await window.sultan.syncStatus();
    if (syncClosed || generation !== syncDraw) return;
    const note = el('div', { className: 'hint', role: 'status', translate: false });
    if (!st.on) {
      const field = el('input', { className: 'field', placeholder: 'Sync code from your other PC', autocomplete: 'off', spellcheck: false });
      const first = el('button', { className: 'btn', textContent: 'Set up on the first PC\u2026' });
      const join = el('button', { className: 'btn ghost', textContent: 'Join with a code\u2026' });
      const start = async (typed) => {
        const previous = note.textContent;
        first.disabled = join.disabled = true;
        note.textContent = T('Loading…');
        try {
          const res = await window.sultan.syncStart(typed);
          if (res?.cancelled) { note.textContent = previous; return; }
          if (!res?.ok) { note.textContent = T(res?.error || 'Try again'); return; }
          await drawSync(typed === undefined ? await window.sultan.syncCode() : '');
        } catch { note.textContent = T('Try again'); }
        finally { first.disabled = join.disabled = false; }
      };
      first.addEventListener('click', () => start());
      join.addEventListener('click', () => start(field.value));
      syncBox.replaceChildren(el('div', { className: 'hint', textContent: 'Keeps favorites, logins and Watch later the same on your PCs. Choose a folder that your own cloud app copies, such as OneDrive or Google Drive. The files are encrypted on this PC before they are saved there. Sultan has no server.' }),
        el('div', { className: 'add-login' }, field, el('div', {}, first, ' ', join)), note);
      return;
    }
    const progress = el('div', { className: 'hint', role: 'status', translate: false });
    const display = (status) => {
      const time = Number.isFinite(status.at) && status.at > 0
        ? new Date(status.at).toLocaleString(SULTAN_LANG) : T('Not available.');
      const waiting = Number.isInteger(status.deferred) && status.deferred >= 0
        ? status.deferred.toLocaleString(SULTAN_LANG) : T('Not available.');
      const text = T('Last successful sync: {time}').replace('{time}', () => time) + ' · ' +
        T('Waiting for space: {count}').replace('{count}', () => waiting);
      const error = status.error ? T(status.error) : '';
      // Keep focus and the live region quiet when nothing has changed.
      if (progress.textContent !== text) progress.textContent = text;
      if (note.textContent !== error) note.textContent = error;
    };
    display(st);
    let refreshing = false;
    syncRefresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const status = await window.sultan.syncStatus();
        if (!syncClosed && generation === syncDraw && status.on) display(status);
      } catch { /* a later refresh can retry */ }
      finally { refreshing = false; }
    };
    const show = el('button', { className: 'btn ghost', textContent: 'Show sync code' });
    show.addEventListener('click', async () => drawSync(await window.sultan.syncCode()));
    const stop = el('button', { className: 'btn ghost', textContent: 'Turn off sync' });
    stop.addEventListener('click', async () => { await window.sultan.syncStop(); drawSync(); });
    syncBox.replaceChildren(el('div', { className: 'row sync-actions' }, el('div', { className: 'label' }, 'Sync is on', el('div', { className: 'hint', translate: false, textContent: st.folder })), show, stop), progress, note);
    if (code) syncBox.append(el('div', { className: 'recovery-key', translate: false, textContent: code }),
      el('div', { className: 'hint', textContent: 'Type this code into Sultan on your other PC. Anyone who has the code and the files can read your logins, so don\u2019t keep the code in the sync folder.' }));
  };
  drawSync();
  pages.lock.append(syncBox);
  const syncPoll = setInterval(() => {
    if (syncBox.isConnected && !pages.lock.hidden && !syncBox.hidden) syncRefresh?.();
  }, 15000);
  const previousCleanup = modalCleanup;
  modalCleanup = () => {
    syncClosed = true;
    clearInterval(syncPoll);
    previousCleanup?.();
  };

  // The exclusions remain visible even after an export/restore result replaces its status note.
  const excludedBackup = el('div', { className: 'hint', translate: false });
  const excludedWipe = el('div', { className: 'hint', translate: false });
  const showBackupExclusions = (count) => {
    const videos = T('Private videos') + ' (' + (Number.isInteger(count) ? count : T('Not available.')) + ')';
    const excluded = T('Not included in a backup:') + ' ' + [videos, T('Extensions'), T('History'),
      T('Cookies and sign-ins (signs you out)').replace(/\s*[(（][^()（）]*[)）]$/, ''), T('Downloads'), T('General settings')].join(' · ');
    excludedBackup.textContent = excludedWipe.textContent = excluded;
  };
  let exclusionRequest = 0;
  const refreshBackupExclusions = async () => {
    const request = ++exclusionRequest;
    try {
      const list = await window.sultan.videosList();
      if (request === exclusionRequest) showBackupExclusions(Array.isArray(list) ? list.length : undefined);
    } catch { if (request === exclusionRequest) showBackupExclusions(); } // never claim zero when the count is unknown
  };
  showBackupExclusions();
  refreshBackupExclusions();
  const backupAdvice = 'Use the password you made the backup with. A recovery key cannot open a backup or restore erased data. Sync is not a backup.';

  // Encrypted backup of favorites, logins, Watch later and video settings
  pages.lock.append(el('div', { className: 'section-title', textContent: 'Backup' }));
  const bkPw = el('input', { type: 'password', className: 'field', placeholder: 'Your Sultan password', autocomplete: 'off' });
  const bkSave = el('button', { className: 'btn', textContent: 'Export backup\u2026' });
  const bkLoad = el('button', { className: 'btn ghost', textContent: 'Restore from backup\u2026' });
  const bkNote = el('div', { className: 'hint', role: 'status' });
  const bkHabit = el('div', { className: 'hint', translate: false, hidden: true });
  let habitRequest = 0;
  const refreshBackupHabit = async () => {
    const request = ++habitRequest;
    bkHabit.hidden = true;
    bkHabit.textContent = '';
    if (mode !== 'real' || !window.sultan.backupStatus) return;
    let status;
    try { status = await window.sultan.backupStatus(); } catch { return; }
    if (request !== habitRequest || mode !== 'real' || !bkHabit.isConnected || !status?.ok) return;
    const at = status.at;
    if (at === null) bkHabit.textContent = T('No backup saved yet on this PC');
    else if (Number.isSafeInteger(at) && at > 0) {
      const date = new Intl.DateTimeFormat(SULTAN_LANG, { dateStyle: 'medium' }).format(new Date(at));
      bkHabit.textContent = T('Last backup: {date}').replace('{date}', date);
      if (Date.now() - at >= 30 * 24 * 60 * 60 * 1000) bkHabit.textContent += ' · ' + T('Save a fresh backup.');
    } else return;
    bkHabit.hidden = false;
  };
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const runBackup = async (restore) => {
    if (!bkPw.value) { bkNote.textContent = 'Enter your password first.'; bkPw.focus(); return; }
    const previous = bkNote.textContent;
    bkSave.disabled = bkLoad.disabled = true;
    bkNote.textContent = T('Loading…');
    let res;
    try {
      res = restore ? await window.sultan.backupImport(bkPw.value) : await window.sultan.backupExport(bkPw.value);
    } catch { bkNote.textContent = T('Try again'); return; }
    finally { bkSave.disabled = bkLoad.disabled = false; }
    if (res?.cancelled) { bkNote.textContent = previous; return; }
    if (!res?.ok) { bkNote.textContent = res?.error || T('Try again'); return; }
    bkPw.value = '';
    if (restore) {
      favorites = res.favorites; refreshStartPage();
      panelSites = res.panels; drawPanelButtons();
      workspaces = res.workspaces; drawWorkspaces();
      // they load when you open them
      for (const p of res.pinned) if (!tabs.some((t) => t.pinned && (t.space || 0) === (p.ws || 0) && tabUrl(t) === p.url)) setPinned(newTab(p.url, { quiet: true, ws: p.ws || 0, restored: { title: p.title } }), true);
      const summary = res.summary;
      bkNote.textContent = summary
        ? T('Restored: {new}. Already there: {same}. Kept your version: {different}. Did not fit: {full}. Invalid items: {invalid}.')
          .replace(/\{(new|same|different|full|invalid)\}/g, (_, key) => summary[key] ?? 0)
        : T('Your backup was restored.') + (res.skippedCount ? ' ' + T('Could not save') + ': ' + res.skippedCount : '');
    } else {
      const c = res.counts;
      refreshBackupHabit();
      bkNote.textContent = 'Backup saved: ' + plural(c.favorites, 'favorite') + ', ' + plural(c.logins, 'login') + ', ' + plural(c.watchLater, 'Watch later item') + '. Keep the file somewhere safe, like a USB stick.';
      if (res.statusSaved === false) bkNote.textContent += ' ' + T('Could not save the backup date on this PC.');
    }
  };
  bkSave.addEventListener('click', () => runBackup(false));
  bkLoad.addEventListener('click', () => runBackup(true));
  // What is in it, what isn't, then the buttons; the result stands below them
  for (const text of ['Saves your favorites, logins, Watch later list and video settings to one file, encrypted with your Sultan password. To restore, enter the password the backup was made with. Restoring adds to what you have and never overwrites it.',
    'Backups and sync include your filter lists and rules too.', 'Backups also include your addresses, cards, workspaces, pinned tabs and sidebar sites.']) pages.lock.append(el('div', { className: 'hint', textContent: text }));
  pages.lock.append(excludedBackup, el('div', { className: 'hint', textContent: backupAdvice }));
  pages.lock.append(bkHabit, el('div', { className: 'add-login' }, bkPw, el('div', {}, bkSave, bkLoad)), bkNote);
  refreshBackupHabit();
  const backupCleanup = modalCleanup;
  modalCleanup = () => {
    habitRequest++;
    bkHabit.textContent = '';
    bkHabit.hidden = true;
    backupCleanup?.();
  };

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
      if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph'].includes(e.key) || e.getModifierState('AltGraph')) return; // wait for the actual key; AltGr types @ or \u20ac and is no shortcut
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
  const wipeNote = el('div', { className: 'hint', role: 'status', textContent: 'Erasing Sultan deletes your password and local browser data. It cannot be undone.' });
  let wipeArmed = false;
  wipeBtn.addEventListener('click', async () => {
    if (!wipePw.value) { wipeNote.textContent = 'Enter your password first.'; wipePw.focus(); return; }
    if (!wipeArmed) {
      // Refresh the count at the confirmation step; the second click cannot
      // run while the count request is pending.
      wipeBtn.disabled = true;
      await refreshBackupExclusions();
      wipeBtn.disabled = false;
      if (!wipePw.value || !root.isConnected) return;
      wipeArmed = true; wipeBtn.textContent = 'Click again to erase';
      setTimeout(() => { wipeArmed = false; wipeBtn.textContent = 'Erase everything'; }, 4000);
      return;
    }
    wipeBtn.disabled = true;
    const res = await window.sultan.wipeNow(wipePw.value);
    if (!res.ok) { wipeBtn.disabled = false; wipeArmed = false; wipeBtn.textContent = 'Erase everything'; wipeNote.textContent = res.error; }
  });
  pages.lock.append(wipeNote, excludedWipe);
  pages.lock.append(el('div', { className: 'add-login' }, wipePw, el('div', {}, wipeBtn)));

  // About: which engine Sultan runs on (security fixes arrive with newer versions)
  const about = el('div', { className: 'hint about', textContent: 'Sultan' });
  pages.about.append(about);
  window.sultan.about().then((a) => {
    if (!a) return;
    const age = a.ageDays < 45 ? 'up to date' : Math.round(a.ageDays / 30) + ' months old';
    about.textContent = 'Sultan ' + a.version + '  \u00b7  Chromium ' + a.chrome + '  \u00b7  Electron ' + a.electron + ' (' + age + '). ' +
      (a.old ? 'This engine no longer gets security fixes. A Sultan update with a newer engine fixes this, and installs by itself once it is published.'
             : 'Security fixes arrive with Sultan updates, which install by themselves.');
    about.classList.toggle('warn', !!a.old);
  });
  appendWhatsNewAbout(pages.about);
  const checked = el('div', { className: 'label', role: 'status' });
  const lastChecked = el('div', { className: 'hint' });
  const check = el('button', { className: 'btn ghost', textContent: 'Check for updates' });
  const updateWords = {
    checking: 'Checking for updates…', found: 'A new version is downloading.',
    newest: 'No newer version was reported.', ready: 'An update is ready to install.',
    refused: 'Sultan refused an update it could not verify.', partial: 'Some update sources could not be checked.',
    failed: 'Couldn’t check for updates. Try again later.',
  };
  let updateRead = 0;
  function displayUpdate(snapshot) {
    const state = typeof snapshot === 'string' ? snapshot : snapshot?.state;
    checked.textContent = Object.hasOwn(updateWords, state) ? T(updateWords[state]) : '';
    const time = snapshot?.checkedAt;
    lastChecked.textContent = Number.isFinite(time) && time > 0 && time <= Date.now() ? T('Last checked:') + ' ' + new Date(time).toLocaleString() : '';
  }
  async function readUpdate(generation, fallback) {
    try {
      const status = await window.sultan.updateStatus();
      if (generation !== updateRead || !checked.isConnected) return;
      displayUpdate(status || fallback);
      if (status?.state === 'checking' || status?.state === 'found') {
        const final = await window.sultan.updateStatus(true);
        if (generation === updateRead && checked.isConnected) displayUpdate(final || fallback);
      }
    } catch { if (generation === updateRead && checked.isConnected) displayUpdate(fallback); }
  }
  check.addEventListener('click', async () => {
    if (check.disabled) return;
    const generation = ++updateRead;
    check.disabled = true;
    checked.textContent = T(updateWords.checking);
    let state;
    try { state = await window.sultan.updateCheck(); } catch { state = 'failed'; }
    if (generation !== updateRead || !checked.isConnected) return;
    check.disabled = false;
    await readUpdate(generation, state === 'ready' || state === 'found' ? state : 'failed');
  });
  pages.about.append(el('div', { className: 'row' }, el('div', {}, checked, lastChecked), check));
  // The Settings window is attached once layout.finish() has run; no check is started on open.
  Promise.resolve().then(() => readUpdate(++updateRead));
  // The licenses of the parts Sultan is made of have to come with it (notices.html, made by tools/notices.js)
  const parts = el('button', { className: 'btn ghost', textContent: 'Open-source licenses' });
  parts.addEventListener('click', () => openModal('Open-source licenses', (body) => body.append(el('iframe', { className: 'notices', src: 'notices.html', title: 'Open-source licenses' }))));
  pages.about.append(el('div', { className: 'row' }, el('div', { className: 'label' }), parts));
  // whether Netflix & co. can play here
  const drm = el('div', { className: 'hint about' });
  pages.about.append(drm);
  window.sultan.widevineStatus().then((w) => {
    if (!w) return;
    drm.textContent = 'Protected streaming (Widevine): ' + ({ ready: 'ready' + (w.version ? ', version ' + w.version : ''), installing: 'being set up\u2026', failed: 'could not be set up (check the internet connection, then restart Sultan)', off: 'switched off', unsupported: 'not available in this build' }[w.state] || w.state) + '.';
  }).catch(() => {});

  layout.finish();

}

document.getElementById('btn-settings').addEventListener('click', () => { if (mode !== 'real') return; closePanel(); closeQuick(); openModal('Settings', renderSettings); });

// "CommandOrControl+Shift+X" -> "Ctrl+Shift+X"
/* ====================== welcome guide ====================== */
// Shown once after the first unlock, and again from Settings > Help. The essentials, nothing else.
// Exact, bundled release notes. Do not fetch a changelog from the network.
const WHATS_NEW = {
  '3.3.1': [
    'Updates can use another source when the first one fails.',
    'Use the shield to try one site without blocking.',
    'Sultan can recover an earlier data copy and tells you when it does.',
    'Incomplete downloads are no longer shown as finished.',
  ],
  '3.4.0': [
    'The start page responds to your pointer.',
    'Controls fit better in narrow windows.',
  ],
};
let releaseNotesVersion = '';
function hasWhatsNew(version) {
  return typeof version === 'string' && Object.hasOwn(WHATS_NEW, version);
}
function openWhatsNew(version) {
  if (mode !== 'real' || bossOn || document.body.matches('.boss, .plain, .covered') || !hasWhatsNew(version)) return false;
  openModal(T('What’s new in Sultan {version}').replace('{version}', version), (body) => {
    const grid = el('div', { className: 'whatsnew' });
    for (const text of WHATS_NEW[version]) grid.append(el('div', { className: 'wn-card' },
      el('span', { textContent: T(text) })));
    const go = el('button', { className: 'btn', textContent: T('Close') });
    go.addEventListener('click', closeModal);
    body.append(grid, el('div', { className: 'wn-foot' }, go));
  });
  return true;
}
function appendWhatsNewAbout(body) {
  if (mode !== 'real' || !hasWhatsNew(releaseNotesVersion)) return;
  const go = el('button', { className: 'btn ghost', textContent: T('What’s new') });
  go.addEventListener('click', () => openWhatsNew(releaseNotesVersion));
  body.append(el('div', { className: 'row' }, el('div', { className: 'label',
    textContent: T('What’s new in Sultan {version}').replace('{version}', releaseNotesVersion) }), go));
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
    body.append(el('div', { className: 'hint tour-intro', textContent: mode === 'real'
      ? 'Things worth knowing. You can open this again any time from Settings > Help.'
      : 'Five things worth knowing. You can open this again any time from Settings > Help.' }));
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
    body.append(card(I('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>'),
      el('span', {}, 'Panic key: ', kbd(settings.panicKey || 'CommandOrControl+Shift+X')),
      'Locks Sultan instantly and wipes the session, from any app, even when Sultan is in the background.'));
    body.append(card(I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
      el('span', {}, 'Boss key: ', kbd(settings.bossKey || 'CommandOrControl+Shift+B')),
      'Swaps to a harmless-looking document and mutes sound. Press it again to come back.'));
    body.append(card(I('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M8 12h8"/>'),
      'Private by default',
      'Ads, trackers, disguised trackers and fingerprinting are blocked from the start, and every connection uses HTTPS when the site offers it.'));
    body.append(card(I('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>'),
      'Updates install themselves',
      'When a new version is ready you\u2019ll see \u201cSultan x.y.z is ready\u201d. Click Restart now, or it installs next time you close Sultan.'));
    if (mode === 'real') {
      // The guide uses the same native import entry points as Bookmarks and Saved logins.
      // No new file parser, permission or persistent state.
      const actions = el('div', { className: 'tour-import-actions' });
      const bookmarks = el('button', { type: 'button', className: 'btn ghost', textContent: T('Import bookmarks') });
      const logins = el('button', { type: 'button', className: 'btn ghost', textContent: T('Import logins (CSV)') });
      const bookmarkStatus = el('div', { className: 'hint tour-import-status', role: 'status', translate: false });
      const loginStatus = el('div', { className: 'hint tour-import-status', role: 'status', translate: false });
      let importing = false;
      const run = async (kind) => {
        if (importing || !actions.isConnected || mode !== 'real') return;
        importing = true;
        const status = kind === 'bookmarks' ? bookmarkStatus : loginStatus;
        const button = kind === 'bookmarks' ? bookmarks : logins;
        const previous = status.textContent;
        const focused = document.activeElement === button;
        bookmarks.disabled = logins.disabled = true;
        status.textContent = T('Loading…');
        try {
          const result = kind === 'bookmarks' ? await window.sultan.importBookmarks('file') : await window.sultan.loginsImport();
          if (result?.cancelled) { status.textContent = previous; return; }
          if (!result?.ok) { status.textContent = result?.error ? T(result.error) : T('Could not save'); return; }
          if (kind === 'bookmarks' && result.added > 0) {
            favorites = result.favorites;
            refreshStartPage();
          }
          status.textContent = result.added > 0 ? '✓ ' + T('Imported') + ' · ' + result.added : T('Nothing new to import');
          if (kind === 'logins' && result.left) status.textContent = importLeft(result);
          else if (kind === 'logins') status.append(document.createTextNode(' ' + T('That file still has your passwords in plain text: ') + T('Delete the file') + '.'));
        } catch { status.textContent = T('Could not save'); }
        finally {
          importing = false;
          bookmarks.disabled = logins.disabled = false;
          if (focused && actions.isConnected && document.activeElement === document.body) button.focus();
        }
      };
      bookmarks.addEventListener('click', () => run('bookmarks'));
      logins.addEventListener('click', () => run('logins'));
      actions.append(bookmarks, bookmarkStatus, logins, loginStatus);
      body.append(card(I('<path d="M3 5h18v14H3zM7 12h10M13 8l4 4-4 4"/>'),
        'Bring your things along', 'Import your bookmarks and saved logins from another browser.', actions));
    }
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

let lastLook = '';
function refreshOpenStartPages() {
  if (mode !== 'real') return;
  const look = JSON.stringify(startAppearance());
  if (lastLook === look) return;
  lastLook = look;
  const localStart = new URL('start.html', location.href).href, localError = new URL('error.html', location.href).href;
  for (const { view } of tabs) {
    // Limit live previews to the app's own start and error pages. No titles or addresses in this event.
    const at = safeUrl(view).split(/[?#]/)[0];
    if (at !== localStart && at !== localError) continue;
    try {
      view.executeJavaScript(`if (location.href.split(/[?#]/)[0] === ${JSON.stringify(at)}) {
        dispatchEvent(new CustomEvent('sultan-appearance', { detail: ${look} }));
      }`).catch(() => {});
    } catch { /* navigating away */ }
  }
}

function onSettings() {
  applyTabPosition();
  applyShellScale();
  document.documentElement.dataset.shellTheme = mode === 'real' ? shellLook() : 'dark';
  SultanTheme.appearance(mode === 'real' ? settings : { animations: settings.animations });
  reportLook();
  refreshOpenStartPages();
  applySidebarSetup();
  toolbarEditor.apply(mode === 'real' ? settings.toolbarButtons : undefined);
  updateTranslateBtn();
  refreshStartPage();
  updateStartLists({ provider: engine().name });
  refreshKeyHints();
  urlEl.placeholder = 'Search ' + engine().name + ' or enter address';
  if (!quickEl.hidden) drawQuick();
  updateShield();
  applyAudio();
  for (const t of tabs) if (t.view) injectCap(t.view);
}

