const commandPaletteImpl = (() => {
  let dialog;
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
    const items = [];
    function add(group, title, detail, run, checked, savedUrl) {
      items.push({ group: T(group), title, detail, run, checked, savedUrl,
        label: fold(title), extra: fold(detail + ' ' + T(group)) });
    }
    menuEntries((label, keys, fn) => {
      if (!real && ['Favorites','History','Quick setup (look and colour)','Settings'].includes(label)) return;
      add('Browser', T(label), keys, fn);
    });
    if (real) {
      add('Settings', T('Customise toolbar'), '', toolbarEditor.open);
      const seen = new Set();
      for (const entry of [...TOGGLES, ...QUICK_SWITCHES]) {
        if (!Array.isArray(entry)) continue;
        const [key, label] = entry;
        if (seen.has(key)) continue;
        seen.add(key);
        add('Settings', T(label), '', async () => {
          await saveSetting({ [key]: !settings[key] });
          sound('toggle');
        }, () => !!settings[key]);
      }
      for (const [key, label, fallback] of [
        ['ramLimitMB', 'RAM limiter', 2048], ['cpuLimit', 'CPU limiter', 50],
        ['netLimit', 'Network limiter', 5], ['autoSleepMinutes', 'Tab sleep', 10],
      ]) {
        add('Sultan Control', T(label), '', () => {
          if (settings[key]) limiterLast[key] = settings[key];
          return saveSetting({ [key]: settings[key] ? 0 : limiterLast[key] || fallback });
        }, () => !!settings[key]);
      }
      for (const [key, , label] of SIDEBAR_ITEMS) {
        const shown = () => !(settings.sidebarHide || []).includes(key);
        add('Sultan sidebar', T(label), '', () => {
          const hidden = new Set(settings.sidebarHide || []);
          if (shown()) hidden.add(key); else hidden.delete(key);
          return saveSetting({ sidebarHide: [...hidden] });
        }, shown);
      }
    }
    const visibleTabs = tabs.filter(t => inWs(t));
    for (const tab of tabs) {
      const index = visibleTabs.indexOf(tab);
      // Ctrl+9 always selects the last tab, including a short workspace.
      const keys = [];
      if (index >= 0 && index < 8) keys.push('Ctrl+' + (index + 1));
      if (index >= 0 && index === visibleTabs.length - 1) keys.push('Ctrl+9');
      const url = tabUrl(tab);
      add('Search in open tabs', tab.title || T('New tab'), (keys.length ? keys.join(' / ') + '  ' : '') + (/^https?:/i.test(url) ? url : ''),
        () => { if (tabs.includes(tab)) {
          activate(tab.id);
          tab.tab.querySelector('.tab-select')?.focus();
        } });
    }
    if (real) {
      for (const [group, list] of [['Favorites', favorites], ['History', [...history].sort((a,b) => (b.at || 0) - (a.at || 0)).slice(0,100)]]) {
        for (const { title, url } of list) {
          if (!/^https?:\/\//i.test(url)) continue;
          add(group, title || url, url, () => newTab(url), null, url);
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
    function select(i) {
      list.children[selected]?.setAttribute('aria-selected', 'false');
      selected = i;
      const row = list.children[i];
      if (!row) return input.removeAttribute('aria-activedescendant');
      row.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', row.id);
      row.scrollIntoView({ block: 'nearest' });
    }
    async function run(item) {
      if (!item || busy || dialog !== box || bossOn) return;
      if (!item.checked) {
        close();
        try { await item.run(); } catch { toast(T('Not available.')); }
        return;
      }
      status.textContent = T('Loading…');
      busy = true;
      try {
        await item.run();
        if (dialog === box) {
          render(selected);
          input.focus();
        }
      } catch {
        if (dialog === box) status.textContent = T('Not available.');
      } finally { busy = false; }
    }
    function render(index = 0) {
      const query = fold(input.value.trim()).replace(/^ctrl\s*\+\s*([1-9])$/, 'ctrl+$1');
      // An empty query is already in insertion order. Extra text cannot beat a
      // label rank of two or better (its minimum rank is two).
      matches = !query ? entries : entries.map(item => {
        const label = score(item.label, query);
        return { item, rank: label <= 2 ? label : Math.min(label, 2 + score(item.extra, query)) };
      })
        .filter(m => Number.isFinite(m.rank)).sort((a,b) => a.rank-b.rank).map(m => m.item);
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
      select(Math.min(index, matches.length - 1));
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
