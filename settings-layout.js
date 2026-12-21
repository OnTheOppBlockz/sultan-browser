// Each control lives in one place. Filtering only hides rows, preserving
// input values, live status messages and the original change handlers.
const SETTINGS_PAGES = {
  look: 'Look and feel', privacy: 'Privacy and blocking', lock: 'Lock and wipe',
  hiding: 'Hiding', tabs: 'Tabs and interface', shortcuts: 'Shortcuts', language: 'Language and writing',
  video: 'Video and sound', downloads: 'Downloads', bookmarks: 'Bookmarks', about: 'About',
};

// Read-only key combinations are valid results too. Focus them on demand
// without adding every shortcut to the normal Tab sequence.
function focusSettingsResult(root, event) {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  const candidates = root.querySelectorAll(interactive + ', .keys .row[tabindex="-1"]');
  for (const node of candidates) {
    if (!node.getClientRects().length || node === event.target) continue;
    node.focus();
    break;
  }
}

function settingsLayout(root) {
  const filter = el('input', { className: 'field settings-filter', type: 'search',
    placeholder: T('Search settings'), autocomplete: 'off' });
  const nav = el('nav', { className: 'settings-nav', ariaLabel: T('Settings') });
  const results = el('div', { className: 'settings-results' });
  const status = el('div', { className: 'settings-status' });
  status.setAttribute('role', 'status');
  root.append(filter, nav, results);
  root.classList.add('settings-layout');
  let active = Object.hasOwn(SETTINGS_PAGES, settings.settingsCategory) ? settings.settingsCategory : 'look';
  const pages = {};
  const buttons = [];
  for (const [id, label] of Object.entries(SETTINGS_PAGES)) {
    const title = el('h3', { textContent: T(label), id: 'category-' + id });
    const panel = el('section', { id: 'settings-' + id }, title);
    panel.setAttribute('aria-labelledby', title.id);
    pages[id] = panel;
    const button = el('button', { type: 'button', textContent: T(label) });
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
    if (i < 0) return;
    const n = buttons.length;
    const dest = { ArrowUp: (i+n-1)%n, ArrowDown: (i+1)%n, Home: 0, End: n-1 }[e.key];
    if (dest === undefined) return;
    e.preventDefault();
    buttons[dest].focus();
    buttons[dest].click();
  };
  const lower = text => text.normalize('NFKC').toLocaleLowerCase();
  const matches = (node, query) => lower(node.textContent).includes(query) ||
    [...node.querySelectorAll('input[placeholder]')].some(input => lower(input.placeholder).includes(query));

  function draw() {
    const query = lower(filter.value.trim());
    let first = '';
    for (const [key, page] of Object.entries(pages)) {
      const matchPage = !query || matches(page.firstElementChild, query);
      if (key === 'shortcuts') {
        const found = page.filterShortcuts(matchPage ? '' : query);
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
      let any = false;
      for (const unit of units) {
        const show = matchPage || unit.some(row => matches(row, query));
        for (const row of unit) row.hidden = !show;
        any ||= show;
      }
      page.hidden = query ? !(any || matchPage) : active !== key;
      if (!page.hidden && !first) first = key;
    }
    for (const button of buttons) {
      const current = button.dataset.category === first;
      button.tabIndex = current || (!first && button.dataset.category === active) ? 0 : -1;
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    status.textContent = first ? '' : T('No matches');
    results.scrollTop = 0;
    const selected = nav.querySelector('[aria-current]');
    if (selected && root.offsetHeight) selected.scrollIntoView({ block: 'nearest' });
  }
  filter.oninput = draw;
  filter.onkeydown = e => focusSettingsResult(results, e);
  modalCleanup = () => root.classList.remove('settings-layout');
  return { pages, finish() {
    for (const heading of results.querySelectorAll('.section-title')) {
      heading.tabIndex = -1;
      heading.setAttribute('role', 'heading');
      heading.setAttribute('aria-level', '4');
    }
    draw();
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
    ['New tab', 'Ctrl+T'], ['Close tab', 'Ctrl+W'], ['Reopen the last closed tab', 'Ctrl+Shift+T'],
    ['Next tab, jump to a tab', 'Ctrl+Tab', 'Ctrl+PageDown', 'Ctrl+1–9'],
    ['Previous tab', 'Ctrl+Shift+Tab', 'Ctrl+PageUp'], ['Search in your open tabs', 'Ctrl+Space'],
    ['Move tab', 'Ctrl+Shift+←', 'Ctrl+Shift+→'], ['Tab previews when you hover', '↓'],
    ['Move speed dial tile', 'Ctrl+Shift+←', 'Ctrl+Shift+→'],
    ['Move list item', 'Ctrl+Shift+↑', 'Ctrl+Shift+↓'],
  ]);
  const browser = [
    ['Address bar', 'Ctrl+L'], ['Back', 'Alt+←'], ['Forward', 'Alt+→'], ['Reload', 'F5', 'Ctrl+R'],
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
  group('Find in page', [['Next (Enter)', 'Enter'], ['Previous (Shift+Enter)', 'Shift+Enter'], ['Close (Esc)', 'Esc']]);
  group('Video and sound', [
    ['Picture-in-picture / theater mode', 'Alt+P', 'Alt+T'], ['Video slower / faster', 'Alt+[', 'Alt+]'],
    ['Sound on / off', 'Alt+M'], ['Save the video on the page', 'Alt+D'],
    ['Save the page to Watch later', 'Alt+W'], ['Video: back / forward 10 seconds', 'Alt+J', 'Alt+L'],
    ['Video: play / pause', 'Alt+K'], ['Video: loop a section (start, end, stop)', 'Alt+R'],
  ]);
  group('Lock and wipe', [...editable, ['Fresh start: close all tabs, clear cookies and history (stays unlocked)', 'Ctrl+Shift+Delete']]);
  page.append(status);
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/−/g, '-').replace(/\s*\+\s*/g, '+');
  // Keep the compact range on screen while indexing each working combination.
  const tabKeys = Array.from({ length: 9 }, (_, i) => 'Ctrl+' + (i + 1)).join(' ');
  function search(value) {
    const words = normalize(value).trim().split(/\s+/);
    let count = 0;
    for (const section of groups) {
      const title = section.firstElementChild.textContent;
      let any = false;
      for (const row of section.querySelectorAll('.row')) {
        const text = normalize(title + ' ' + row.textContent.replace('Ctrl+1–9', 'Ctrl+1–9 ' + tabKeys));
        row.hidden = !words.every(word => text.includes(word));
        if (!row.hidden) { any = true; count++; }
      }
      section.hidden = !any;
    }
    status.textContent = count ? '' : T('No matches');
    return count > 0;
  }
  filter.oninput = () => search(filter.value);
  filter.onkeydown = e => focusSettingsResult(page, e);
  return query => {
    filter.value = '';
    filter.hidden = !!query;
    return search(query);
  };
}
