// Each control lives in one place. Filtering only hides rows, preserving
// input values, live status messages and the original change handlers.
const SETTINGS_PAGES = {
  look: 'Look and feel', privacy: 'Privacy and blocking', lock: 'Lock and wipe',
  hiding: 'Hiding', tabs: 'Tabs and interface', language: 'Language and writing',
  video: 'Video and sound', downloads: 'Downloads', bookmarks: 'Bookmarks', about: 'About',
};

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
  filter.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      [...results.querySelectorAll(interactive)].find(node => node.getClientRects().length)?.focus();
    }
  };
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
