// Each control lives in one place. Filtering only hides rows, preserving
// input values, live status messages and the original change handlers.
const SETTINGS_PAGES = {
  look: 'Look and feel', privacy: 'Privacy and blocking', lock: 'Lock and wipe',
  hiding: 'Hiding', tabs: 'Tabs and interface', shortcuts: 'Shortcuts', language: 'Language and writing',
  video: 'Video and sound', downloads: 'Downloads', bookmarks: 'Bookmarks', about: 'About',
};

const composingSettingsInputs = new WeakSet();

// Match translated words in any order. Fold Latin accents (e.g. café / cafe)
// without stripping marks from other scripts.
function normalizeSettingsSearch(value, locale = SULTAN_LANG) {
  return String(value).normalize('NFKC').toLocaleLowerCase(locale)
    .normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC')
    .replace(/−/g, '-').replace(/\s*\+\s*/g, '+').trim();
}

function settingsSearchWords(value) {
  return normalizeSettingsSearch(value).split(/\s+/).filter(Boolean);
}

function settingsMatches(text, words) {
  const searchable = normalizeSettingsSearch(text).replace(/\s+/g, ' ');
  return words.every(word => searchable.includes(word));
}

// Index labels, descriptions, option labels and the names of controls, never
// input/textarea values. English aliases remain useful when users know a
// feature's older name or the terminology used by another application.
const SETTINGS_SEARCH_ALIASES = {
  'look-shellScale': 'zoom text size magnification scale',
  'look-shellTheme': 'theme appearance dark light mode',
  'look-lightLevel': 'glow brightness intensity',
  'look-shellFont': 'typeface typography change font font family text typeface',
  'look-uiDensity': 'density spacing padding',
  'look-tileSize': 'speed dial shortcut tile size',
  'look-clockLayout': 'clock time date',
  'ui-volume': 'interface sound volume',
  'customise-toolbar': 'toolbar customize buttons',
};

// What people type when they don't know Sultan's own word for it
const EVERYDAY_WORDS = [
  [/^Colours|dark design/, 'color night mode'], [/^Size of buttons/, 'bigger larger'], [/^Animations/, 'motion movement moving effects'],
  [/^Wallpaper|wallpaper/, 'background picture image'], [/^Address lookups/, 'dns'], [/Defender|virus/i, 'antivirus malware scanner'],
  [/^Change password|^New password/, 'master password main password'], [/^Lock .*(minutes|idle|away)|^Lock after|^Lock when idle/i, 'timeout inactivity automatic'],
  [/^Decoy password/, 'fake second password'], [/^Tab position/, 'vertical tabs side'], [/^Shortcuts|shortcut/i, 'hotkey keyboard'],
  [/extension/i, 'plugins add-ons addons chrome store'], [/address(es)? and cards|\bcards?\b/i, 'credit card payment autofill'],
  [/Restore from backup|from another browser|^Import/i, 'import transfer move'], [/clipboard/i, 'copy paste'], [/Stay signed in/, 'logged in login remember me'],
  [/ads and trackers|own rules|ad lists/i, 'block website custom filter'], [/Sleep|limit/, 'performance speed cpu ram memory'],
  [/^Colours/, 'dark mode light mode night theme black white'],
  [/^Size of buttons and menus/, 'font bigger make text bigger enlarge controls smaller text'],
  [/^Corner shape/, 'round corners square buttons sharp edges'],
  [/^Spacing between controls/, 'more space smaller rows compact interface'],
  [/^Sidebar position/, 'move sidebar right sidebar left sidebar'],
  [/^Clock on the Sultan page/, 'show time start clock hide clock'],
  [/^Size of site shortcuts/, 'bigger tiles smaller speed dial'],
  [/^Interface sounds/, 'mute clicks turn off sounds silent interface'],
  [/^Sound volume/, 'quieter clicks louder sounds volume'],
  [/^Startup animation/, 'stop startup swords turn off animation'],
  [/^Erase everything after/, 'wrong password attempts erase limit wipe after mistakes'],
  [/^Lock when the PC sleeps/, 'lock laptop lid sleep lock'],
  [/^Lock when minimised/, 'lock when minimized minimize lock'],
  [/^Clear the clipboard/, 'delete copied text forget clipboard'],
  [/^Blur when Sultan loses focus/, 'hide when switching apps blur screen'],
  [/^Block screenshots/, 'prevent screen recording block screen capture'],
  [/^Show as .*Documents/, 'change taskbar icon hide browser name'],
  [/^Always use secure connections/, 'https only secure website'],
  [/^Strict mode/, 'maximum security hardening exploit attacks jit safest'],
  [/^Block fingerprinting/, 'device tracking browser fingerprint'],
  [/^Block ads and trackers/, 'too many ads remove adverts ad blocker'],
  [/^Block scam sites/, 'phishing protection adult ads'],
  [/^Unmask disguised trackers/, 'cname tracker protection'],
  [/^Netflix, Disney/, 'drm protected video widevine'],
  [/^Stop redirects/, 'stop popups stop pages opening'],
  [/^Ask before risky downloads/, 'ask before downloading programs executable download'],
  [/^Check downloads for viruses/, 'scan downloads virus protection'],
  [/^Block third-party cookies/, 'tracking cookies third party cookies'],
  [/^Check spelling/, 'spell checker autocorrect spelling suggestions'],
  [/^Offer to translate/, 'translate website change page language'],
  [/^Fill in addresses and cards/, 'fill forms card details'],
  [/^Compact tabs/, 'smaller tabs less tab space'],
  [/^Reopen my tabs/, 'restore session keep tabs after restart'],
  [/^Stay signed in/, 'stay logged in remember sign in'],
  [/^Keep history/, 'forget browsing history clear history on lock'],
  [/^Offer to save and fill logins/, 'save site password password manager'],
  [/^Update Sultan automatically/, 'automatic updates new version'],
  [/^Pause when headphones disconnect/, 'stop videos when unplugged headphones'],
  [/^Remember video, zoom/, 'remember playback speed'],
  [/^Volume limit/, 'stop loud videos maximum volume'],
  [/^Saved site settings/, 'reset per site settings forget video preferences'],
  [/^Auto-lock after/, 'lock timeout lock when inactive'],
  [/^Start page(?! wallpaper)/, 'change homepage new tab page'],
  [/^Search engine/, 'change default search provider'],
  [/^My search shortcuts/, 'site search keyword search engine shortcuts'],
  [/^Google sign-in shows Sultan as/, 'google sign in browser identity'],
  [/^Address lookups/, 'change dns dns provider'],
  [/^Default browser/, 'make default browser open links in Sultan'],
  [/^Change password/, 'change master password'],
  [/^Recovery key/, 'forgot password recovery code'],
  [/^Sync between your PCs/, 'sync between computers'],
  [/^Backup/, 'export encrypted backup restore data'],
  [/^Erase Sultan/, 'factory reset delete browser data'],
  [/^Welcome guide/, 'first time help tutorial'],
  [/^Folder/, 'where are my downloads download folder save files location'],

];


// Search-only vocabulary, indexed by existing control IDs and data-setting keys.
// It is not shown as interface copy, and does not depend on translating a label.
const LOCAL_SEARCH_WORDS = {
  // The strictScripts key survives translations and future copy changes.
  strictScripts: {
    en: 'safer safest safe slow slower game games gaming hacker hackers hacking security hardening exploit attacks jit',
    zh: '更安全 安全 慢 变慢 遊戲 游戏 黑客 駭客 黑客攻击 駭客攻擊',
    es: 'más seguro segura seguridad lento lenta lentos juegos juego hacker hackers pirata informático',
    hi: 'ज़्यादा सुरक्षित ज्यादा सुरक्षित अधिक सुरक्षित सुरक्षा धीमा धीमी गेम खेल हैकर हैकिंग',
    ar: 'أكثر أمانا أكثر أمانًا امن أمان بطيء بطء ألعاب لعبة العاب هاكر مخترق اختراق',
    bn: 'বেশি নিরাপদ নিরাপত্তা ধীর ধীরে গেম খেলা হ্যাকার হ্যাকিং',
    pt: 'mais seguro segura segurança lento lenta jogos jogo hacker hackers pirata informático',
    ru: 'безопаснее безопасный безопасность медленно медленный игры игра хакер хакеры взлом',
    fr: 'plus sûr plus sécurisé sécurité lent lente jeux jeu hacker pirate piratage',
    ur: 'زیادہ محفوظ حفاظت سست آہستہ گیم کھیل ہیکر ہیکنگ',
    id: 'lebih aman keamanan lambat pelan gim game permainan peretas hacker',
    de: 'sicherer sicher sicherheit langsam langsamer spiel spiele hacker hacken',
    ja: 'より安全 安全 遅い 遅く ゲーム ハッカー ハッキング',
  },
  'look-shellScale': { de: 'schrift größer text vergrößern zoom', ar: 'تكبير الخط حجم النص', ja: '文字を大きく 拡大 文字サイズ', fi: 'suurempi teksti suurenna fonttikoko' },
  'look-shellTheme': { de: 'nachtmodus dunkelmodus hellmodus', ar: 'الوضع الليلي الوضع الداكن المظهر', ja: 'ダークモード 夜間モード ライトモード', fi: 'yötila tumma tila vaalea tila' },
  'look-shellFont': { de: 'schriftart schrift ändern', ar: 'نوع الخط تغيير الخط', ja: 'フォント変更 書体', fi: 'vaihda fontti kirjasinlaji' },
  'look-uiDensity': { de: 'abstand kompakt zeilen', ar: 'تباعد كثافة الصفوف', ja: '行間 余白 コンパクト', fi: 'riviväli tiivis välit' },
  'look-sidebarPosition': { de: 'seitenleiste rechts links', ar: 'الشريط الجانبي يمين يسار', ja: 'サイドバー 右 左', fi: 'sivupalkki oikealle vasemmalle' },
  'look-tabPosition': { de: 'vertikale tabs seitliche tabs', ar: 'علامات تبويب عمودية جانبية', ja: '縦型タブ 垂直タブ', fi: 'pystysuuntaiset välilehdet sivuvälilehdet' },
  'ui-volume': { de: 'klickgeräusche leiser lautstärke', ar: 'خفض صوت النقر مستوى الصوت', ja: 'クリック音 音量 小さく', fi: 'napsautusäänet hiljennä äänenvoimakkuus' },
  'customise-toolbar': { de: 'werkzeugleiste anpassen schaltflächen', ar: 'تخصيص شريط الأدوات الأزرار', ja: 'ツールバー カスタマイズ ボタン', fi: 'muokkaa työkalurivi painikkeet' },
  'search-engine': { de: 'standardsuche suchanbieter wechseln', ar: 'تغيير محرك البحث الافتراضي', ja: '既定の検索 検索エンジン変更', fi: 'vaihda oletushakukone hakupalvelu' },
  'site-search': { de: 'suchkürzel suchschlüsselwort', ar: 'اختصارات البحث كلمات البحث', ja: '検索ショートカット 検索キーワード', fi: 'haun pikavalinnat hakusanat' },
  'settings-new-password': { de: 'hauptpasswort ändern', ar: 'تغيير كلمة المرور الرئيسية', ja: 'マスターパスワード変更', fi: 'vaihda pääsalasana' },
  adblock: { de: 'werbung blockieren werbeblocker', ar: 'حظر الإعلانات مانع الإعلانات', ja: '広告ブロック 広告を消す', fi: 'mainosten esto mainosesto' },
  wipeOnFailures: { de: 'falsche passwortversuche löschgrenze', ar: 'محاولات كلمة المرور الخاطئة حد المسح', ja: 'パスワード失敗回数 消去制限', fi: 'väärät salasanayritykset poistamisraja' },
  saveLogins: { de: 'passwortmanager passwörter speichern', ar: 'مدير كلمات المرور حفظ تسجيل الدخول', ja: 'パスワード管理 保存したログイン', fi: 'salasananhallinta tallenna kirjautumiset' },
  restoreTabs: { de: 'sitzung wiederherstellen alte tabs', ar: 'استعادة الجلسة علامات التبويب السابقة', ja: 'セッション復元 前のタブ', fi: 'palauta istunto vanhat välilehdet' },
  translateOffer: { de: 'webseite übersetzen seitenübersetzung', ar: 'ترجمة الموقع ترجمة الصفحات', ja: 'ウェブページ翻訳 サイト翻訳', fi: 'käännä verkkosivu sivun käännös' },
  virusCheck: { de: 'virenscanner downloads prüfen', ar: 'فحص التنزيلات مكافحة الفيروسات', ja: 'ウイルススキャン ダウンロード検査', fi: 'virustarkistus tarkista lataukset' },
};

function settingsSearchText(node) {
  const parts = [node.textContent];
  const locale = SULTAN_LANG.toLowerCase().split('-')[0];
  for (const [about, words] of EVERYDAY_WORDS) if (about.test(node.textContent.trim())) parts.push(words);
  for (const child of [node, ...node.querySelectorAll('[aria-label],[placeholder],[title],[data-setting],[id]')]) {
    for (const attribute of ['aria-label', 'placeholder', 'title']) {
      const value = child.getAttribute(attribute);
      if (value) parts.push(value);
    }
    const key = child.dataset.setting || (child.id.startsWith('look-') ? child.id.slice(5) : '');
    if (key) parts.push(key.replace(/([a-z0-9])([A-Z])/g, '$1 $2'));
    // Autofill used to live in Language and writing. Keep that search path in every language.
    if (child.dataset.setting === 'autofill') parts.push(SETTINGS_PAGES.language, T(SETTINGS_PAGES.language));
    if (Object.hasOwn(SETTINGS_SEARCH_ALIASES, child.id)) parts.push(SETTINGS_SEARCH_ALIASES[child.id]);
    for (const stable of [child.id, child.dataset.setting]) {
      if (stable && Object.hasOwn(LOCAL_SEARCH_WORDS, stable) && Object.hasOwn(LOCAL_SEARCH_WORDS[stable], locale))
        parts.push(LOCAL_SEARCH_WORDS[stable][locale]);
    }
  }
  return parts.join(' ');
}

// Read-only key combinations are valid results too. Focus them on demand
// without adding every shortcut to the normal Tab sequence.
function focusSettingsResult(root, event) {
  if (event.key !== 'Enter' || event.isComposing || composingSettingsInputs.has(event.target)) return;
  event.preventDefault();
  const candidates = root.querySelectorAll(interactive + ', .keys .row[tabindex="-1"]');
  for (const node of candidates) {
    if (!node.getClientRects().length || node === event.target || node.disabled || node.getAttribute('aria-disabled') === 'true') continue;
    node.focus();
    if (document.activeElement === node) break;
  }
}

// IME pre-edit text must leave the visible results and scroll position alone.
function bindSettingsSearch(input, update) {
  input.addEventListener('compositionstart', () => composingSettingsInputs.add(input));
  input.addEventListener('input', event => {
    if (!event.isComposing && !composingSettingsInputs.has(input)) update();
  });
  input.addEventListener('compositionend', () => {
    composingSettingsInputs.delete(input);
    update();
  });
}

// Move the existing switch, not a copy: its state and change handler stay intact.
function placeAutofillSetting(pages) {
  const section = pages.privacy.querySelector('#af-section');
  const row = pages.language.querySelector('[data-setting="autofill"]')?.closest('.row');
  if (section && row && section.parentElement === pages.privacy && row.parentElement === pages.language)
    pages.privacy.insertBefore(row, section);
}

function settingsLayout(root) {
  const filter = el('input', { className: 'field settings-filter', type: 'search',
    placeholder: T('Search settings'), ariaLabel: T('Search settings'), autocomplete: 'off' });
  const nav = el('nav', { className: 'settings-nav', ariaLabel: T('Settings') });
  const results = el('div', { className: 'settings-results' });
  const status = el('div', { className: 'settings-status' });
  status.setAttribute('role', 'status');
  root.append(filter, nav, results);
  root.classList.add('settings-layout');
  let active = Object.hasOwn(SETTINGS_PAGES, settings.settingsCategory) ? settings.settingsCategory : 'look';
  const pages = {};
  const buttons = [];
  // Remember each unfiltered category only for this open Settings dialog.
  const offsets = new Map();
  const number = new Intl.NumberFormat(SULTAN_LANG);
  let displayed = '';
  let lastQuery = '';
  for (const [id, label] of Object.entries(SETTINGS_PAGES)) {
    const title = el('h3', { textContent: T(label), id: 'category-' + id, dir: 'auto' });
    const panel = el('section', { id: 'settings-' + id }, title);
    panel.setAttribute('aria-labelledby', title.id);
    pages[id] = panel;
    const button = el('button', { type: 'button', textContent: T(label), dir: 'auto' });
    button.append(el('span', { className: 'match-count', translate: false }));
    button.dataset.category = id;
    button.setAttribute('aria-controls', panel.id);
    button.onclick = () => {
      active = id;
      filter.value = '';
      draw();
      if (settings.settingsCategory !== id) saveSetting({ settingsCategory: id });
    };
    buttons.push(button);
    nav.append(button);
    results.append(panel);
  }
  results.append(status);
  nav.onkeydown = e => {
    const i = buttons.indexOf(e.target);
    if (i < 0 || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const n = buttons.length;
    const row = getComputedStyle(nav).flexDirection === 'row';
    const rtl = getComputedStyle(nav).direction === 'rtl';
    const prev = (i+n-1)%n, next = (i+1)%n;
    const dest = { ArrowUp: prev, ArrowDown: next, Home: 0, End: n-1,
      ...(row ? { ArrowLeft: rtl ? next : prev, ArrowRight: rtl ? prev : next } : {}) }[e.key];
    if (dest === undefined) return;
    e.preventDefault();
    buttons[dest].focus();
    buttons[dest].click();
  };
  function draw(passive = false) {
    const query = normalizeSettingsSearch(filter.value);
    // The exact phrase wins where it exists; loose words in any order are the fallback
    const phrase = query.replace(/\s+/g, ' ');
    const exact = Object.values(pages).some(page => normalizeSettingsSearch(settingsSearchText(page)).replace(/\s+/g, ' ').includes(phrase));
    const words = exact && phrase ? [phrase] : settingsSearchWords(query);
    const previous = displayed;
    const scrollTop = results.scrollTop;
    const previousSelection = nav.querySelector('[aria-current]');
    if (displayed) offsets.set(displayed, scrollTop);
    displayed = query ? '' : active;
    const unchanged = query === lastQuery && displayed === previous;
    lastQuery = query;
    const counts = {};
    let first = '';
    for (const [key, page] of Object.entries(pages)) {
      const title = page.firstElementChild.textContent;
      const matchPage = settingsMatches(title, words);
      if (key === 'shortcuts') {
        const found = page.filterShortcuts(matchPage ? '' : query, passive);
        counts[key] = found;
        page.hidden = query ? !found : active !== key;
        if (!page.hidden && !first) first = key;
        continue;
      }
      // A section heading and the fields, buttons and status below it form
      // one search result. Never leave just one field of a password form.
      const units = [];
      let section;
      for (const row of Array.from(page.children).slice(1)) {
        if (row.classList.contains('section-title')) {
          section = [];
          units.push(section);
        }
        if (section) section.push(row);
        else units.push([row]);
      }
      counts[key] = 0;
      for (const unit of units) {
        const show = matchPage || settingsMatches([title, ...unit.map(settingsSearchText)].join(' '), words);
        for (const row of unit) row.hidden = !show;
        if (show) counts[key]++;
      }
      page.hidden = query ? !(counts[key] || matchPage) : active !== key;
      if (!page.hidden && !first) first = key;
    }
    for (const button of buttons) {
      const current = button.dataset.category === first;
      const count = counts[button.dataset.category];
      button.querySelector('.match-count').textContent = query ? ' (' + number.format(count) + ')' : '';
      button.tabIndex = current || (!first && button.dataset.category === active) ? 0 : -1;
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    const announcement = first ? '' : T('No matches');
    if (status.textContent !== announcement) status.textContent = announcement;
    results.scrollTop = unchanged ? scrollTop : (offsets.get(displayed) || 0);
    const selected = nav.querySelector('[aria-current]');
    if (!passive && selected && selected !== previousSelection && root.offsetHeight)
      selected.scrollIntoView({ block: 'nearest' });
  }
  bindSettingsSearch(filter, draw);
  filter.onkeydown = e => focusSettingsResult(results, e);
  // Filters, sync status and other settings arrive asynchronously. Reapply
  // an existing search when their controls arrive, not on every status text
  // change (which would redraw repeatedly and reset the user's scroll).
  const observer = new MutationObserver(records => {
    if (!lastQuery || composingSettingsInputs.has(filter) || !root.isConnected) return;
    if (records.some(record => [...record.addedNodes, ...record.removedNodes]
      .some(node => node.nodeType === 1))) draw(true);
  });
  modalCleanup = () => {
    observer.disconnect();
    root.classList.remove('settings-layout');
  };
  return { pages, finish() {
    placeAutofillSetting(pages);
    for (const heading of results.querySelectorAll('.section-title')) {
      heading.tabIndex = -1;
      heading.setAttribute('role', 'heading');
      heading.setAttribute('aria-level', '4');
    }
    draw();
    observer.observe(results, { childList: true, subtree: true });
    requestAnimationFrame(() => { if (nav.isConnected) nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); });
  } };
}

function revealSetting(heading) {
  if (!heading) return;
  const panel = heading.closest('section');
  if (panel) modalBody.querySelector('[aria-controls="' + panel.id + '"]')?.click();
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'start' });
  playEntrance(heading, 'visited-section');
}

// This is a reference. Only the two existing global shortcuts have editable controls.
function buildShortcuts(page, editable) {
  const filter = el('input', { type: 'search', className: 'field shortcut-filter',
    placeholder: T('Search shortcuts'), ariaLabel: T('Search shortcuts'), autocomplete: 'off' });
  const status = el('div', { className: 'settings-status' });
  status.setAttribute('role', 'status');
  page.append(filter);
  const groups = [];
  function group(title, rows) {
    const heading = el('h4', { textContent: T(title) });
    const section = el('div', { className: 'keys' }, heading);
    for (const row of rows) {
      if (row instanceof HTMLElement) { section.append(row); continue; }
      const [what, ...keys] = row;
      const badges = el('div', { className: 'key-list', translate: false, dir: 'ltr' });
      for (const key of keys) badges.append(el('kbd', { textContent: key }));
      const result = el('div', { className: 'row', tabIndex: -1, role: 'group',
        ariaLabel: [T(what), ...keys].join(', ') }, el('div', { className: 'label', textContent: T(what) }), badges);
      section.append(result);
    }
    groups.push(section);
    page.append(section);
  }
  group('Tabs and interface', [
    ['New tab', 'Ctrl+T'], ['Close tab', 'Ctrl+W', 'Ctrl+F4'], ['Reopen the last closed tab', 'Ctrl+Shift+T'],
    ['Next tab, jump to a tab', 'Ctrl+Tab', 'Ctrl+PageDown', 'Ctrl+1–9'],
    ['Previous tab', 'Ctrl+Shift+Tab', 'Ctrl+PageUp'], ['Search in your open tabs', 'Ctrl+Space'],
    ['Move tab', 'Ctrl+Shift+←', 'Ctrl+Shift+→'], ['Tab previews when you hover', '↓'],
    ['Move speed dial tile', 'Ctrl+Shift+←', 'Ctrl+Shift+→'],
    ['Move list item', 'Ctrl+Shift+↑', 'Ctrl+Shift+↓'],
  ]);
  const browser = [
    ['Address bar', 'Ctrl+L', 'F6'], ['Open link in new tab', 'Alt+Enter'], ['Back', 'Alt+←'], ['Forward', 'Alt+→'], ['Reload', 'F5', 'Ctrl+R', 'Ctrl+F5', 'Ctrl+Shift+R'],
    ['Full screen', 'F11'], ['Find in page', 'Ctrl+F'], ['Print…', 'Ctrl+P'],
    ['Add page to favorites', 'Ctrl+D'], ['Zoom in / out / reset', 'Ctrl++', 'Ctrl+=', 'Ctrl+−', 'Ctrl+0'],
    ['Open the last blocked popup or redirect', 'Alt+O'], ['Close Sultan', 'Alt+F4'],
  ];
  // These handlers arrive with the companion PRs. Don't advertise unavailable commands.
  if (HOTKEYS.palette) browser.push(['Command palette', 'Ctrl+K']);
  if (HOTKEYS.history) browser.push(['History', 'Ctrl+H']);
  if (HOTKEYS.downloads) browser.push(['Downloads', 'Ctrl+J']);
  if (HOTKEYS.snapshot) browser.push(['Page snapshot', 'Ctrl+Shift+S']);
  group('Browser', browser);
  group('Find in page', [['Next (Enter)', 'Enter', 'F3', 'Ctrl+G'], ['Previous (Shift+Enter)', 'Shift+Enter', 'Shift+F3'], ['Close (Esc)', 'Esc']]);
  group('Video and sound', [
    ['Theater mode', 'Alt+T'],
    ['Save the page to Watch later', 'Alt+W'], ['Video: back / forward 10 seconds', 'Alt+J', 'Alt+L'],
    ['Video: play / pause', 'Alt+K'],
  ]);
  group('Lock and wipe', [...editable, ['Fresh start: close all tabs, clear cookies and history (stays unlocked)', 'Ctrl+Shift+Delete']]);
  page.append(status);
  // Keep the compact range on screen while indexing each working combination.
  const tabKeys = Array.from({ length: 9 }, (_, i) => 'Ctrl+' + (i + 1)).join(' ');
  function search(value, global = false) {
    const words = settingsSearchWords(value);
    let count = 0;
    for (const section of groups) {
      const title = section.firstElementChild.textContent;
      let any = false;
      for (const row of section.querySelectorAll('.row')) {
        const text = (global ? page.firstElementChild.textContent + ' ' : '') + title + ' ' + settingsSearchText(row).replace('Ctrl+1–9', 'Ctrl+1–9 ' + tabKeys);
        row.hidden = !settingsMatches(text, words);
        if (!row.hidden) { any = true; count++; }
      }
      section.hidden = !any;
    }
    const announcement = count ? '' : T('No matches');
    if (status.textContent !== announcement) status.textContent = announcement;
    return count;
  }
  bindSettingsSearch(filter, () => search(filter.value));
  filter.onkeydown = e => focusSettingsResult(page, e);
  return (query, passive) => {
    if (!passive || query) filter.value = '';
    filter.hidden = !!query;
    return search(query || filter.value, !!query);
  };
}
