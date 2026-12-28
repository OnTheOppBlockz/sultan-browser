const commandPaletteImpl = (() => {
  let dialog;
  // Session-only command IDs; never remember a page address or a user's search.
  const recent = [];
  let recentMode;
  function remember(item) {
    if (!item.id) return;
    const at = recent.indexOf(item.id);
    if (at >= 0) recent.splice(at, 1);
    recent.unshift(item.id);
    if (recent.length > 12) recent.pop();
  }
  const recentRank = item => {
    const at = recent.indexOf(item.id);
    return at < 0 ? recent.length : at;
  };
  const aliases = {
    'New tab': 'open page website',
    'Reopen closed tab': 'undo restore accidentally closed',
    'Search in tabs': 'find open pages switch',
    'Paste and open': 'clipboard address link',
    'Page snapshot': 'screenshot snip capture picture',
    'Translate page': 'language translation',
    'Reader mode': 'read reading article distraction free',
    'Print…': 'paper printer pdf',
    'Theater': 'cinema video large player',
    'Favorites': 'bookmarks saved pages',
    'History': 'visited previous pages',
    'Downloads': 'files saved download',
    'Saved logins': 'passwords credentials accounts',
    'Sultan Control': 'task manager performance memory cpu ram',
    'Quick setup (look and colour)': 'theme appearance colors',
    'Settings': 'preferences options configuration',
    'Welcome guide': 'help tutorial getting started',
    'Lock Sultan': 'privacy lock password',
    'Close Sultan': 'quit exit',
  };
  const sectionAliases = {
    look:'appearance theme colors wallpaper dark', privacy:'cookies adblock tracking passwords history',
    lock:'password recovery backup erase', hiding:'hide blur screenshot', tabs:'tab bar sidebar',
    shortcuts:'keyboard hotkeys', language:'translate spellcheck', video:'audio sound volume',
    downloads:'files folder',bookmarks:'favorites saved links',about:'version updates help',
  };
  function close() {
    if (!dialog) return;
    dialog.close();
    dialog.remove();
    dialog = null;
  }

  // One changed, missing or extra character in a word. Avoid noisy short queries.
  function near(word, query) {
    if (Math.abs(word.length - query.length) > 1) return false;
    let i = 0;
    while (i < word.length && word[i] === query[i]) i++;
    return word.slice(i + Number(word.length >= query.length)) ===
      query.slice(i + Number(query.length >= word.length));
  }
  const fold = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  function score(text, query) {
    const start = text.indexOf(query);
    if (start >= 0) return start === 0 ? 0 : 1 + start / text.length;
    if (query.length >= 4) {
      const compact = text.replace(/\s+/g, '');
      if (compact.includes(query)) return 2;
      if (text.split(/[^\p{L}\p{N}]+/u).some(word => near(word, query))) return 2.5;
    }
    let pos = 0, first = -1;
    for (const letter of query) {
      const match = text.indexOf(letter, pos);
      if (match < 0) return Infinity;
      if (first < 0) first = match;
      pos = match + letter.length;
    }
    return 3 + pos - first + first / text.length;
  }

  function commands() {
    const real = mode === 'real';
    if (recentMode !== mode) { recent.length = 0; recentMode = mode; }
    const items = [];
    const ids = new Set(), destinations = new Set();
    function add(group, title, detail, run, checked, savedUrl, id, keywords = '') {
      if (id && ids.has(id)) return;
      if (id) ids.add(id);
      items.push({ group: T(group), title, detail, run, checked, savedUrl, id,
        label: fold(title), extra: fold(detail + ' ' + T(group) + ' ' + keywords) });
    }
    const webKey = url => {
      try { const u = new URL(url); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null; }
      catch { return null; }
    };
    menuEntries((label, keys, fn) => {
      if (!real && ['Favorites','History','Quick setup (look and colour)','Settings'].includes(label)) return;
      if (label === 'Command palette') return; // already open
      add('Browser', T(label), keys, fn, null, null, 'menu:' + label, aliases[label] || '');
    });
    if (real) {
      add('Settings', T('Customise toolbar'), '', toolbarEditor.open, null, null, 'toolbar', 'customize buttons drag reorder');
      for (const [id, label] of Object.entries(SETTINGS_PAGES)) {
        add('Settings', T(label), '', () => {
          document.getElementById('btn-settings').click();
          document.querySelector('.settings-nav [data-category="' + id + '"]')?.click();
        }, null, null, 'settings-page:' + id, sectionAliases[id] || '');
      }
      const seen = new Set();
      for (const entry of [...TOGGLES, ...QUICK_SWITCHES]) {
        if (!Array.isArray(entry)) continue;
        const [key, label, hint] = entry;
        if (seen.has(key)) continue;
        seen.add(key);
        add('Settings', T(label), '', async () => {
          const ok = await saveSetting({ [key]: !settings[key] });
          if (ok) sound('toggle');
          return ok;
        }, () => !!settings[key], null, 'toggle:' + key, key.replace(/([a-z])([A-Z])/g, '$1 $2') + ' ' + (hint || '') + (key === 'bookmarksBar' ? ' show bookmarks bar hide bookmarks bar toggle bookmarks bar favorites bar' : ''));
      }
      for (const [key, label, fallback] of [
        ['ramLimitMB', 'RAM limiter', 2048], ['cpuLimit', 'CPU limiter', 50],
        ['netLimit', 'Network limiter', 5],
      ]) {
        add('Sultan Control', T(label), '', () => {
          if (settings[key]) limiterLast[key] = settings[key];
          return saveSetting({ [key]: settings[key] ? 0 : limiterLast[key] || fallback });
        }, () => !!settings[key], null, 'limiter:' + key);
      }
      for (const [key, , label] of SIDEBAR_ITEMS) {
        const shown = () => !(settings.sidebarHide || []).includes(key);
        add('Sultan sidebar', T(label), '', () => {
          const hidden = new Set(settings.sidebarHide || []);
          if (shown()) hidden.add(key); else hidden.delete(key);
          return saveSetting({ sidebarHide: [...hidden] });
        }, shown, null, 'sidebar:' + key, 'show hide sidebar button');
      }
    }
    const visibleTabs = tabs.filter(t => inWs(t));
    for (const tab of tabs) {
      const index = visibleTabs.indexOf(tab);
      // Ctrl+9 always selects the last tab, including a short workspace.
      const keys = [];
      if (index >= 0 && index < 8) keys.push('Ctrl+' + (index + 1));
      if (index >= 0 && index === visibleTabs.length - 1) keys.push('Ctrl+9');
      const url = knownTabUrl(tab);
      add('Search in open tabs', tab.title || T('New tab'), (keys.length ? keys.join(' / ') + '  ' : '') + (/^https?:/i.test(url) ? url : ''),
        () => { if (tabs.includes(tab)) {
          activate(tab.id);
          tab.tab.querySelector('.tab-select')?.focus();
        } });
    }
    if (real) {
      for (const [group, list] of [['Favorites', favorites], ['History', [...history].sort((a,b) => (b.at || 0) - (a.at || 0)).slice(0,100)]]) {
        for (const { title, url } of list) {
          const address = webKey(url);
          if (!address || destinations.has(address)) continue;
          destinations.add(address);
          add(group, title || address, address, () => newTab(address), null, address);
        }
      }
    }
    return items;
  }

  function open() {
    if (bossOn || document.querySelector('dialog.snapshot[open]')) return;
    if (dialog) return close();
    closeTabSearch(); closePanel(); closeQuick(); closeGxMenu(); closeModal();
    const box = dialog = el('dialog', { className: 'palette' });
    box.setAttribute('translate', 'no');
    const input = el('input', { className: 'field', type: 'text', dir: 'auto', autocomplete: 'off',
      placeholder: T('Command palette'), role: 'combobox', spellcheck: false });
    const list = el('div', { id: 'command-results', role: 'listbox' });
    const status = el('div', { role: 'status' });
    for (const node of [box, input, list]) node.setAttribute('aria-label', T('Command palette'));
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-autocomplete', 'list');
    box.append(input, list, status);
    box.oncancel = close;
    box.addEventListener('click', e => {
      const r = box.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    });
    document.body.append(box);
    const entries = commands();
    let matches, selected = 0, busy = false;
    let previousRows = new Map();
    let expandedTitle;
    function select(i) {
      list.children[selected]?.setAttribute('aria-selected', 'false');
      if (expandedTitle) {
        Object.assign(expandedTitle.style, { whiteSpace: '', overflowWrap: '', gridColumn: '' });
        expandedTitle = null;
      }
      selected = i;
      const row = list.children[i];
      if (!row) return input.removeAttribute('aria-activedescendant');
      row.setAttribute('aria-selected', 'true');
      // A name that is cut off (narrow window, long language) is shown whole while it is selected
      const title = row.firstElementChild;
      if (title.scrollWidth > title.clientWidth) {
        expandedTitle = title;
        Object.assign(title.style, { whiteSpace: 'normal', overflowWrap: 'anywhere', gridColumn: '1 / -1' });
      }
      input.setAttribute('aria-activedescendant', row.id);
      row.scrollIntoView({ block: 'nearest' });
    }
    async function run(item) {
      if (!item || busy || dialog !== box || bossOn) return;
      if (!item.checked) {
        close();
        try { if (await item.run() !== false) remember(item); } catch { toast(T('Not available.')); }
        return;
      }
      status.textContent = T('Loading…');
      busy = true;
      try {
        if (await item.run() !== false) remember(item);
        if (dialog === box) {
          render(selected, item);
          input.focus();
        }
      } catch {
        if (dialog === box) status.textContent = T('Not available.');
      } finally { busy = false; }
    }
    function render(index = 0, keep = null) {
      const query = fold(input.value.trim()).replace(/^ctrl\s*\+\s*([1-9])$/, 'ctrl+$1');
      // Recent fixed commands come first for empty search and break equal-rank ties.
      // Extra text cannot beat a label rank of two or better (its minimum rank is two).
      matches = !query ? [...entries].sort((a,b) => recentRank(a)-recentRank(b)) : entries.map(item => {
        const label = score(item.label, query);
        return { item, rank: label <= 2 ? label : Math.min(label, 2 + score(item.extra, query)) };
      })
        .filter(m => Number.isFinite(m.rank)).sort((a,b) => a.rank-b.rank || recentRank(a.item)-recentRank(b.item)).map(m => m.item);
      status.textContent = matches.length ? '' : T('No matches');
      const fragment = document.createDocumentFragment(), nextRows = new Map();
      matches.forEach((item, i) => {
        let row = previousRows.get(item);
        if (!row) {
          row = el('div', { role: 'option', id: 'cmd-' + i },
            el('span', { textContent: item.title }), el('small', { textContent: item.group }),
            el(item.group === T('Browser') ? 'kbd' : 'span', { textContent: item.detail }));
          row.onmousedown = e => e.preventDefault();
          bindSavedLink(row, item.savedUrl, () => run(item), () => !busy && dialog === box);
        }
        row.id = 'cmd-' + i;
        row.setAttribute('aria-selected', 'false');
        if (item.checked) {
          const checked = item.checked();
          row.setAttribute('aria-checked', String(checked));
          row.lastChild.textContent = checked ? '✓' : T('Off');
        }
        nextRows.set(item, row);
        fragment.append(row);
      });
      previousRows = nextRows;
      list.replaceChildren(fragment);
      const at = keep ? matches.indexOf(keep) : -1;
      select(at >= 0 ? at : Math.min(index, matches.length - 1));
    }
    input.oninput = () => render();
    input.onkeydown = e => {
      if (e.isComposing) return;
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) run(matches[selected]); }
      if (matches.length && ['ArrowDown','ArrowUp'].includes(e.key)) {
        e.preventDefault();
        select((selected + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
      }
    };
    box.showModal();
    input.focus();
    render();
  }
  return { open, close };
})();
