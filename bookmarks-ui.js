// The existing Favorites drawer doubles as the bookmark manager. All edits
// are operations on the main process's current list, never a renderer snapshot.
const SultanBookmarks = (() => {
  const bar = document.getElementById('bookmark-bar');
  let activeFolder = '', query = '', lastItems;
  let stopWatchingPage = () => {}, syncCurrentPage = () => {};
  const isFolder = item => item.type === 'folder';
  const key = item => isFolder(item) ? item.id : item.url;
  const parent = item => item.folderId || '';
  // Match the model's HTTP(S) identity, including for older saved links.
  function normalizeUrl(value) {
    if (!value) return '';
    try {
      const url = new URL(value);
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
    } catch { /* Invalid addresses are handled by the editor. */ }
    return '';
  }
  const button = (text, run, cls = 'btn ghost small') => {
    const b = el('button', { type: 'button', textContent: T(text), className: cls });
    b.addEventListener('click', run);
    return b;
  };
  const icon = path => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const shape = document.createElementNS(svg.namespaceURI, 'path');
    shape.setAttribute('d', path);
    svg.append(shape);
    return svg;
  };
  const folderIcon = () => icon('M3 6a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v10H3z');
  function visit(item) {
    if (isFolder(item)) {
      activeFolder = item.id;
      query = '';
      openPanel('favs', T('Bookmarks'), manager);
    } else {
      const t = current();
      if (t && /^https?:\/\//i.test(item.url)) go(t.view, item.url);
      closePanel();
    }
  }

  function updateBar() {
    syncCurrentPage();
    const visible = mode === 'real' && !!settings.bookmarksBar;
    if (visible === !bar.hidden && lastItems === favorites) return;
    const focused = document.activeElement;
    const focusedIndex = [...bar.querySelectorAll('button')].indexOf(focused);
    bar.hidden = !visible;
    bar.replaceChildren();
    lastItems = favorites;
    if (!visible) return;
    bar.setAttribute('aria-label', T('Bookmarks bar'));
    const home = button('', () => visit({ type: 'folder', id: '' }), 'bm-home');
    home.dataset.bookmarkKey = 'home';
    home.append(icon('M6 4h12v17l-6-4-6 4z'), el('span', { textContent: T('Bookmarks') }));
    bar.append(home);
    const strip = el('div', { className: 'bm-strip' });
    strip.addEventListener('wheel', event => {
      if (!event.deltaY || event.ctrlKey) return;
      strip.scrollLeft += event.deltaY;
    });
    for (const item of favorites) {
      if (parent(item)) continue;
      const b = el('button', { translate: false, title: item.url || item.title },
        isFolder(item) ? folderIcon() : letterTile(item.title, item.url), el('span', { textContent: item.title }));
      b.dataset.bookmarkKey = (isFolder(item) ? 'folder:' : 'url:') + key(item);
      bindSavedLink(b, !isFolder(item) && item.url, () => visit(item));
      strip.append(b);
    }
    bar.append(strip);
    // Adding or renaming a saved item rebuilds the bar. Restore keyboard
    // focus by identity, not title or position, with a nearby fallback.
    if (focusedIndex >= 0) {
      const buttons = [...bar.querySelectorAll('button')];
      const next = buttons.find(button => button.dataset.bookmarkKey === focused.dataset.bookmarkKey) ||
        buttons[Math.min(focusedIndex, buttons.length - 1)];
      next.focus();
    }
  }

  function manager(body) {
    // A sync notification can rebuild this drawer during typing. Restore only
    // the focused search, not an unrelated editor or a button outside it.
    const previousSearch = body.querySelector('.bm-manager input[type=search]');
    const typing = previousSearch && document.activeElement === previousSearch && previousSearch.value === query;
    const selection = typing ? [previousSearch.selectionStart, previousSearch.selectionEnd, previousSearch.selectionDirection] : null;
    const scrollBefore = body.scrollTop;
    stopWatchingPage();
    const folders = new Map(favorites.filter(isFolder).map(f => [f.id, f]));
    if (!folders.has(activeFolder)) activeFolder = '';
    const root = el('div', { className: 'bm-manager' });
    body.replaceChildren(root);
    function path(id, exclude) {
      const titles = [], seen = new Set();
      while (folders.has(id)) {
        if (id === exclude || seen.has(id)) return null;
        seen.add(id);
        const folder = folders.get(id);
        titles.unshift(folder.title);
        id = parent(folder);
      }
      return titles.join(' / ');
    }
    function picker(selected, exclude) {
      const select = el('select', { ariaLabel: T('Folder'), translate: false });
      select.add(new Option(T('Bookmarks'), ''));
      for (const f of folders.values()) {
        const name = path(f.id, exclude);
        if (name) select.add(new Option(name, f.id));
      }
      select.value = selected;
      return select;
    }
    function show(id, focusKey, index = -1) {
      if (!root.isConnected || panelName !== 'favs') return;
      const scroll = body.scrollTop, preserve = !!query.trim() || id === activeFolder;
      activeFolder = id;
      manager(body);
      if (preserve) body.scrollTop = scroll;
      const rows = [...body.querySelectorAll('.bm-items .fav')];
      const row = rows.find(r => r.dataset.url === focusKey) || rows[Math.min(index, rows.length - 1)];
      const fallback = query.trim() ? '.bm-manager input[type=search]' : index < 0 ? '.bm-location select' : '.bm-manager > .bm-actions button:last-child';
      (row?.querySelector('.open') || body.querySelector(fallback))?.focus({ preventScroll: preserve });
    }
    async function apply(request, after, focusKey, index) {
      const result = await window.sultan.changeBookmark(request).catch(() => null);
      if (!result?.ok) {
        if (request.op === 'order') show(activeFolder);
        toast(result?.error || T('Could not save'));
        return;
      }
      favorites = result.favorites;
      refreshStartPage();
      if (request.op === 'folder') {
        focusKey = favorites.find(f => isFolder(f) && !folders.has(f.id) && parent(f) === after)?.id;
      }
      // Keep a global search and its scroll position when an existing item is
      // edited or moved. A newly created folder still opens its destination.
      if (root.isConnected && request.op === 'folder') query = '';
      const linkChange = (request.op === 'edit' || request.op === 'move' || request.op === 'delete') && !folders.has(request.target);
      if (linkChange && root.isConnected && panelName === 'favs' && (after === activeFolder || query.trim())) {
        const scroll = body.scrollTop;
        editor.hidden = true;
        editor.replaceChildren();
        draw();
        body.scrollTop = scroll;
        const rows = [...list.querySelectorAll('.fav')];
        const row = rows.find(r => r.dataset.url === focusKey) || rows[Math.min(index, rows.length - 1)];
        (row?.querySelector('.open') || search).focus({ preventScroll: true });
        syncAdd();
      } else if (after !== undefined) show(request.op === 'edit' && query.trim() ? activeFolder : after, focusKey, index);
    }
    const pickerNav = picker(activeFolder);
    pickerNav.addEventListener('change', () => { query = ''; show(pickerNav.value); });
    const up = button('Back', () => {
      const id = activeFolder;
      query = '';
      show(parent(folders.get(id)), id);
    });
    up.disabled = !activeFolder;
    const search = el('input', { className: 'field', type: 'search', placeholder: T('Search favorites'), autocomplete: 'off' });
    const actions = el('div', { className: 'bm-actions' });
    const editor = el('div', { className: 'bm-editor', hidden: true });
    const list = el('div', { className: 'bm-items' });
    root.append(el('div', { className: 'bm-location' }, up, pickerNav), search, actions, editor, list);

    function edit(item, opener) {
      const folder = !item || isFolder(item);
      const title = el('input', { className: 'field', value: item?.title || '', maxLength: 200, placeholder: T('Name') });
      const address = el('input', { className: 'field', value: item?.url || '', placeholder: T('Address'), dir: 'ltr' });
      const dest = picker(item ? parent(item) : activeFolder, item?.id);
      const error = el('div', { role: 'alert', className: 'hint' });
      const cancel = () => { editor.hidden = true; editor.replaceChildren(); opener.focus(); };
      const save = button('Save', async () => {
        if (!title.value.trim()) { title.focus(); return; }
        let url;
        if (!folder) {
          const raw = address.value.trim();
          url = normalizeUrl(/^[a-z][\w+.-]*:/i.test(raw) ? raw : 'https://' + raw);
          if (!url) { error.textContent = T('That doesn’t look like a web address.'); address.focus(); return; }
          if (favorites.some(f => key(f) !== key(item) && normalizeUrl(f.url) === url)) {
            error.textContent = T('This address is already saved.');
            address.focus();
            return;
          }
        }
        save.disabled = true;
        await apply({ op: item ? 'edit' : 'folder', target: item && key(item), title: title.value,
          folderId: dest.value, url }, dest.value, folder ? item?.id : url);
        save.disabled = false;
      }, 'btn small');
      editor.replaceChildren(el('strong', { textContent: item ? T('Edit') : T('New folder') }), title);
      if (!folder) editor.append(address);
      editor.append(el('label', {}, T('Folder'), dest), error, el('div', { className: 'bm-actions' }, button('Cancel', cancel), save));
      editor.onkeydown = e => {
        // Escape during IME composition cancels the composition, not the editor.
        if (e.isComposing) return;
        if (e.key === 'Escape') { e.stopPropagation(); cancel(); }
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); save.click(); }
      };
      editor.hidden = false;
      title.focus();
      title.select();
    }

    function move(item, opener) {
      const currentItem = favorites.find(f => !isFolder(f) && key(f) === key(item));
      if (!currentItem) return;
      const dest = picker(parent(currentItem));
      const cancel = () => { editor.hidden = true; editor.replaceChildren(); opener.focus(); };
      const save = button('Save', async () => {
        save.disabled = true;
        await apply({ op: 'move', target: key(currentItem), folderId: dest.value }, dest.value, key(currentItem),
          [...list.querySelectorAll('.fav')].findIndex(r => r.dataset.url === key(currentItem)));
        save.disabled = false;
      });
      editor.replaceChildren(el('strong', { textContent: currentItem.title, translate: false }),
        el('label', {}, T('Folder'), dest),
        el('div', { className: 'bm-actions' }, button('Cancel', cancel), save));
      editor.onkeydown = e => {
        if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); cancel(); }
      };
      editor.hidden = false;
      dest.focus();
    }

    // One browser-owned, light-dismiss context menu in the drawer.
    const moveMenu = el('div', { className: 'bm-editor', role: 'menu' });
    moveMenu.setAttribute('popover', 'auto');
    Object.assign(moveMenu.style, { position: 'fixed', inset: 'auto', margin: '0' });
    root.append(moveMenu);
    function folderMenu(e, item, opener) {
      e.preventDefault();
      if (moveMenu.matches(':popover-open')) moveMenu.hidePopover();
      const entry = button('Folder', () => { moveMenu.hidePopover(); move(item, opener); });
      entry.setAttribute('role', 'menuitem');
      entry.textContent = T('Move list item') + ' · ' + T('Folder');
      entry.translate = false;
      moveMenu.replaceChildren(entry);
      moveMenu.showPopover();
      const bounds = opener.getBoundingClientRect();
      const x = e.clientX || bounds.left, y = e.clientY || bounds.bottom;
      const size = moveMenu.getBoundingClientRect();
      moveMenu.style.left = Math.max(0, Math.min(x, innerWidth - size.width)) + 'px';
      moveMenu.style.top = Math.max(0, Math.min(y, innerHeight - size.height)) + 'px';
      moveMenu.onkeydown = event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); moveMenu.hidePopover(); opener.focus(); }
      };
      entry.focus();
    }

    // The drawer can remain open while the active guest changes or navigates.
    // Read the active page at click time and keep eligibility in sync without
    // rebuilding the editor or stealing focus from its fields.
    function currentPage() {
      const tab = current();
      const url = tab ? normalizeUrl(tabUrl(tab)) : '';
      return { tab, url };
    }
    const alreadySaved = url => favorites.some(f => normalizeUrl(f.url) === url);
    let adding = false, watchedView = null;
    const navigationEvents = ['did-navigate', 'did-navigate-in-page', 'did-stop-loading'];
    function watchView(view) {
      if (watchedView === view) return;
      for (const event of navigationEvents) watchedView?.removeEventListener(event, syncAdd);
      watchedView = view;
      for (const event of navigationEvents) watchedView?.addEventListener(event, syncAdd);
    }
    function syncAdd() {
      const { tab, url } = currentPage();
      watchView(tab?.view || null);
      add.disabled = adding || !url || alreadySaved(url);
    }
    const add = button('Add this page', async () => {
      const { tab, url } = currentPage();
      if (adding || !url || alreadySaved(url)) { syncAdd(); return; }
      adding = true;
      syncAdd();
      const result = await window.sultan.vaultAdd({ title: tab.title, url, folderId: activeFolder }).catch(() => null);
      adding = false;
      if (root.isConnected) syncAdd();
      if (!result?.some(f => normalizeUrl(f.url) === url)) { toast(T('Could not save')); return; }
      favorites = result;
      refreshStartPage();
      if (root.isConnected) query = '';
      show(activeFolder, url);
    }, 'btn small');
    const pageObserver = new MutationObserver(syncAdd);
    pageObserver.observe(document.getElementById('tabs'), { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
    pageObserver.observe(document.getElementById('views'), { childList: true });
    syncCurrentPage = syncAdd;
    stopWatchingPage = panelCleanup = () => {
      pageObserver.disconnect();
      watchView(null);
      syncCurrentPage = stopWatchingPage = () => {};
    };
    syncAdd();
    actions.append(add, button('New folder', e => edit(null, e.currentTarget)));

    // Keep only currently displayed rows: no off-screen DOM cache survives searches.
    let previousRows = new Map();
    function draw() {
      const q = query.trim().toLowerCase(), matches = favorites.filter(item =>
        q ? (item.title + ' ' + (item.url || '')).toLowerCase().includes(q) : parent(item) === activeFolder);
      const paths = new Map();
      const infoFor = item => {
        if (!q || !parent(item)) return '';
        const id = parent(item);
        if (!paths.has(id)) paths.set(id, path(id));
        return paths.get(id);
      };
      // Typing a longer query often leaves the same results. Don't detach and
      // reattach thousands of already identical rows, or lose their focus.
      const prior = [...previousRows.values()];
      if (matches.length && matches.length === prior.length && matches.every((item, i) => {
        const old = previousRows.get(key(item)), folder = isFolder(item);
        const sub = [folder ? T('Folder') : item.url, infoFor(item)].filter(Boolean).join(' · ');
        return old === prior[i] && old.title === item.title && old.url === item.url &&
          old.sub === sub && old.parent === parent(item) && old.searching === !!q && old.folder === folder;
      })) return;
      const fragment = document.createDocumentFragment(), nextRows = new Map();
      for (const item of matches) {
        const folder = isFolder(item);
        const info = infoFor(item);
        const sub = [folder ? T('Folder') : item.url, info].filter(Boolean).join(' · ');
        const identity = key(item), old = previousRows.get(identity);
        previousRows.delete(identity);
        if (old && old.title === item.title && old.url === item.url &&
            old.sub === sub && old.parent === parent(item) && old.searching === !!q && old.folder === folder) {
          nextRows.set(identity, old);
          fragment.append(old.row);
          continue;
        }
        const open = el('button', { className: 'open', title: item.url || item.title, translate: false },
          folder ? folderIcon() : letterTile(item.title, item.url),
          el('span', { className: 'txt' }, el('span', { textContent: item.title }), el('small', { textContent: sub })));
        bindSavedLink(open, !folder && item.url, () => visit(item));
        const control = (label, d, click) => {
          const b = button('', click, 'nav-btn');
          b.title = T(label);
          b.translate = false;
          b.setAttribute('aria-label', T(label) + ' · ' + item.title);
          b.append(icon(d));
          return b;
        };
        const rename = control('Edit', 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4', e => edit(item, e.currentTarget));
        const del = control('Delete', 'M5 6h14M9 6V3h6v3M7 6l1 15h8l1-15M10 10v7m4-7v7', () => {
          const cancel = () => { editor.hidden = true; editor.replaceChildren(); del.focus(); };
          const keep = button('Cancel', cancel);
          const index = [...list.children].indexOf(row);
          const confirm = button('Delete', () => apply({ op: 'delete', target: key(item) }, activeFolder, null, index));
          editor.replaceChildren(el('strong', { textContent: item.title, translate: false }),
            el('div', { className: 'hint', textContent: folder ? T('Delete the folder and keep its contents?') : item.url, translate: false }),
            el('div', { className: 'bm-actions' }, keep, confirm));
          editor.hidden = false;
          editor.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } };
          keep.focus();
        });
        const row = el('div', { className: 'fav', draggable: !q }, open, rename, del);
        rename.dataset.action = 'edit';
        del.dataset.action = 'remove';
        row.dataset.url = key(item);
        if (!folder) {
          row.addEventListener('contextmenu', e => folderMenu(e, item, open));
          open.addEventListener('keydown', e => {
            if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) folderMenu(e, item, open);
          });
        }
        if (!q) open.setAttribute('aria-keyshortcuts', 'Control+Shift+ArrowUp Control+Shift+ArrowDown');
        nextRows.set(identity, { row, title: item.title, url: item.url, sub, parent: parent(item), searching: !!q, folder });
        fragment.append(row);
      }
      if (!fragment.childElementCount) fragment.append(!q && !favorites.length
        ? panelEmpty('favorites', T('No favorites yet. Press Ctrl+D on any page to add it.'))
        : el('div', { className: q ? 'empty quiet-empty quiet-empty--search' : 'empty', textContent: q ? T('No matches.') : T('No favorites yet. Press Ctrl+D on any page to add it.') }));
      previousRows = nextRows;
      list.replaceChildren(fragment);
    }
    search.value = query;
    search.addEventListener('input', () => { query = search.value; editor.hidden = true; draw(); });
    draw();
    enableListDrag(list, order => {
      if (!query.trim()) apply({ op: 'order', folderId: activeFolder, order });
    });

    const transfer = el('div', { className: 'bm-transfer' });
    const formats = 'HTML / JSON ≤ ' + new Intl.NumberFormat(SULTAN_LANG).format(64) + ' MiB';
    async function run(source, b) {
      b.disabled = true;
      const result = await window.sultan.importBookmarks(source).catch(() => null);
      b.disabled = false;
      if (result?.cancelled) return;
      if (!result?.ok) {
        const message = result?.error || T('That file couldn’t be read.');
        toast(message === T('That file couldn’t be read.') ? message + ' · ' + formats : message);
        return;
      }
      const summary = result.summary;
      toast(T('Imported {new}, already there {same}, could not be read {invalid}.')
        .replace(/\{(new|same|invalid)\}/g, (_, key) => ({
          new: summary.added + summary.foldersAdded,
          same: summary.same + summary.different,
          invalid: summary.invalid
        })[key]));
      if (!result.added && !summary.foldersAdded) return;
      favorites = result.favorites;
      refreshStartPage();
      query = '';
      show(result.root);
    }
    const file = button('Import bookmarks', e => run('file', e.currentTarget));
    file.title = formats;
    const exportBtn = button('Export bookmarks', async () => {
      exportBtn.disabled = true;
      const result = await window.sultan.exportBookmarks().catch(() => null);
      exportBtn.disabled = false;
      if (!result?.cancelled) toast(result?.ok ? T('Exported: ') + 'HTML' : result?.error || T('Could not save'));
    });
    exportBtn.disabled = !favorites.length;
    const sources = el('div', { className: 'bm-actions' });
    window.sultan.bookmarkSources().then(names => {
      if (!root.isConnected) return;
      for (const name of names) {
        const label = name === 'Opera' ? T('Browser') + ' (O)' : name === 'Opera GX' ? T('Browser') + ' (OG)' : name;
        sources.append(button(label, e => run(name, e.currentTarget)));
      }
    });
    transfer.append(el('div', { className: 'bm-actions' }, file, exportBtn),
      el('small', { className: 'hint', textContent: 'HTML' + T(' (this copy is a normal, unencrypted file)') }), sources);
    root.insertBefore(transfer, list);
    if (typing) {
      body.scrollTop = scrollBefore;
      search.focus({ preventScroll: true });
      if (selection[0] !== null && selection[1] !== null) search.setSelectionRange(...selection);
    }
  }
  // The start page uses the same editor and delete confirmation, even for nested links.
  function dialAction(item, action) {
    visit({ type: 'folder', id: parent(item) });
    const row = [...drawerBody.querySelectorAll('.fav')].find(r => r.dataset.url === item.url);
    row?.querySelector('[data-action="' + action + '"]')?.click();
  }
  return { manager, updateBar, dialAction };
})();
