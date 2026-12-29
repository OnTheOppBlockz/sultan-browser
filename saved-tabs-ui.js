/* ---------- saved tabs: the open tabs under a name, to open them again later ---------- */
// The tabs of this workspace. Pinned tabs stay where they are; empty new tabs and Sultan's own pages have nothing to keep.
const tabsToSave = () => tabs.filter((t) => inWs(t) && !t.pinned && /^https?:/i.test(tabUrl(t)) && !isEmptyStart(tabUrl(t)));
// The search engine's own page, also when it adds something to its address (Google does), but not a search on it
function isEmptyStart(url) {
  try { const at = new URL(url), start = new URL(START_PAGE); return at.origin + at.pathname === start.origin + start.pathname && !at.searchParams.get('q'); } catch { return false; }
}

function openSavedTabs() { closePanel(); openModal('Saved tabs', renderSavedTabs); modalBody.querySelector('.field').focus(); }

function renderSavedTabs(body) {
  const name = el('input', { className: 'field', type: 'text', maxLength: 60, placeholder: 'Name', dir: 'auto' });
  name.setAttribute('aria-label', 'Name');
  const save = el('button', { className: 'btn' }), saveClose = el('button', { className: 'btn ghost' });
  const list = el('div', { id: 'saved-tabs' });
  list.setAttribute('role', 'list');
  list.setAttribute('aria-label', T('Saved tabs'));
  const searchHost = el('div', { className: 'saved-tabs-search' });
  const status = el('div', { className: 'empty' });
  status.setAttribute('role', 'status');
  status.hidden = true;
  const queryKey = 'saved-tabs';
  const number = new Intl.NumberFormat(SULTAN_LANG);
  let rows = [], search = null, saving = false;
  let replacing = null; // the button that found the name taken: pressing it again replaces
  const label = () => {
    save.textContent = replacing === save ? 'Replace' : 'Save';
    saveClose.textContent = replacing === saveClose ? 'Replace' : 'Save and close tabs';
    save.disabled = saveClose.disabled = saving || !name.value.trim() || !tabsToSave().length;
  };
  const keep = async (button) => {
    if (saving || button.disabled) return;
    const chosen = tabsToSave(), was = new Map(chosen.map((t) => [t, tabUrl(t)])), replace = replacing === button;
    saving = true;
    label();
    const answer = await window.sultan.savedTabsSave({ name: name.value, tabs: chosen.map((t) => ({ url: was.get(t), title: t.title, active: t.id === activeId, tabMuted: !!t.tabMuted, group: t.group || undefined })) }, replace).catch(() => 'failed');
    if (answer === 'saved' && button === saveClose) {
      if (list.isConnected) closeModal();
      closePicked(chosen.filter((t) => tabs.includes(t) && tabUrl(t) === was.get(t))); // not one that went on to another page meanwhile
      return;
    }
    saving = false;
    if (!list.isConnected) return;
    replacing = answer === 'exists' ? button : null;
    if (answer === 'saved') { name.value = ''; await draw(); }
    if (answer === 'failed') toast('Could not save');
    if (!list.isConnected) return;
    label();
    (replacing || name).focus();
  };
  save.addEventListener('click', () => keep(save));
  saveClose.addEventListener('click', () => keep(saveClose));
  name.addEventListener('input', () => { replacing = null; label(); });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) keep(save); });

  const day = new Intl.DateTimeFormat(SULTAN_LANG, { dateStyle: 'medium' });
  const drawRows = () => {
    const shown = rows.filter((s) => listMatch(queryKey, { title: s.name, url: '' }));
    status.hidden = !rows.length || !!shown.length;
    for (const c of ['quiet-empty', 'quiet-empty--search']) status.classList.toggle(c, mode === 'real' && !status.hidden);
    const message = status.hidden ? '' : T('No matches.');
    if (status.textContent !== message) status.textContent = message;
    list.replaceChildren(...shown.map((s, i) => {
      const title = el('span', { id: 'saved-tabs-name-' + i, dir: 'auto', textContent: s.name });
      title.setAttribute('translate', 'no');
      const open = el('button', { className: 'open' }, el('span', { className: 'txt' }, title,
        el('small', { textContent: T('Tabs') + ': ' + number.format(s.count) + '  \u00b7  ' + day.format(s.at) })));
      open.addEventListener('click', async () => {
        open.disabled = true;
        const saved = await window.sultan.savedTabsOpen(s.name).catch(() => null);
        if (!list.isConnected) return;
        if (saved) { closeModal(); openSavedSet(saved); }
        else { open.disabled = false; open.focus(); }
      });
      const renameLabel = el('span', { id: 'saved-tabs-rename-' + i, textContent: T('Rename') });
      const rename = el('button', { className: 'btn ghost small' }, renameLabel);
      rename.setAttribute('aria-labelledby', renameLabel.id + ' ' + title.id);
      const action = el('span', { id: 'saved-tabs-delete-' + i, textContent: 'Delete' });
      const del = el('button', { className: 'btn ghost small' }, action);
      del.setAttribute('aria-labelledby', action.id + ' ' + title.id);
      del.addEventListener('click', async () => {
        if (!del.dataset.sure) {
          del.dataset.sure = '1';
          action.textContent = 'Click again to delete';
          setTimeout(() => { delete del.dataset.sure; action.textContent = 'Delete'; }, 3000);
          return;
        }
        del.disabled = true;
        if (!(await window.sultan.savedTabsRemove(s.name).catch(() => false))) toast('Could not save');
        if (!list.isConnected) return;
        await draw();
        if (list.isConnected) (list.querySelectorAll('.open')[Math.min(i, list.children.length - 1)] || search || name).focus();
      });
      const row = el('div', { className: 'fav' }, open, rename, del);
      row.dataset.name = s.name;
      rename.addEventListener('click', () => {
        const input = el('input', { className: 'field', type: 'text', maxLength: 60, value: s.name, dir: 'auto' });
        input.setAttribute('aria-label', T('Rename') + ': ' + s.name);
        const confirm = el('button', { className: 'btn small', textContent: T('Save') });
        const cancel = el('button', { className: 'btn ghost small', textContent: T('Cancel') });
        let replace = false, busy = false;
        const label = () => {
          confirm.textContent = T(replace ? 'Replace' : 'Save');
          confirm.disabled = busy || !input.value.trim();
          input.disabled = cancel.disabled = busy;
        };
        const restore = () => {
          if (busy || !row.isConnected) return;
          row.replaceChildren(open, rename, del);
          rename.focus();
        };
        const submit = async () => {
          if (busy || confirm.disabled) return;
          const wanted = input.value;
          busy = true; label();
          const answer = await window.sultan.savedTabsSave({ name: wanted, renameFrom: s.name, renameAt: s.at }, replace).catch(() => 'failed');
          busy = false;
          if (!row.isConnected) return;
          if (answer === 'saved') {
            await draw();
            if (!list.isConnected) return;
            const key = wanted.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 60).trim().toLowerCase();
            const updated = [...list.children].find(r => r.dataset.name?.toLowerCase() === key);
            (updated?.querySelector('.open') || search || name).focus();
            return;
          }
          replace = answer === 'exists';
          label();
          if (answer === 'failed') { toast('Could not save'); input.focus(); }
          else confirm.focus();
        };
        input.addEventListener('input', () => { replace = false; label(); });
        input.addEventListener('keydown', e => {
          if (e.isComposing || e.repeat) return;
          if (e.key === 'Enter') { e.preventDefault(); submit(); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); restore(); }
        });
        for (const control of [confirm, cancel]) control.addEventListener('keydown', e => {
          if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); e.preventDefault(); restore(); }
        });
        confirm.addEventListener('click', submit);
        cancel.addEventListener('click', restore);
        row.replaceChildren(input, confirm, cancel);
        label();
        input.focus();
        input.select();
      });
      row.setAttribute('role', 'listitem');
      return row;
    }));
  };
  const emptyHelp = el('div', { className: 'hint', textContent: 'Keep your open tabs under a name, to open them again later. Encrypted with your password.' });
  const draw = async () => {
    const saved = await window.sultan.savedTabsList().catch(() => null);
    if (!list.isConnected || !saved) return;
    rows = saved;
    for (const c of ['quiet-empty', 'quiet-empty--saved']) emptyHelp.classList.toggle(c, mode === 'real' && !rows.length);
    if (rows.length <= 6 || !search) {
      search = listSearch(queryKey, rows.length, 'Search ', drawRows);
      searchHost.replaceChildren(...(search ? [search] : []));
    }
    drawRows();
  };
  body.append(emptyHelp,
    el('div', { className: 'row saved-tabs-actions' }, name, save, saveClose), searchHost, status, list);
  label(); draw();
}

// Beside the tabs that are open. Only the one you were on loads now, the others when you go to them.
function openSavedSet(saved) {
  const groups = new Map();
  let next = 1 + Math.max(0, ...tabs.map((t) => t.group?.id || 0)), front;
  for (const entry of saved) {
    const t = newTab(entry.url, { ws: currentWs, restored: entry, quiet: true, tabMuted: entry.tabMuted === true });
    if (entry.group) {
      if (!groups.has(entry.group.id)) groups.set(entry.group.id, { ...entry.group, id: next++ });
      t.group = groups.get(entry.group.id);
    }
    if (entry.active || !front) front = t;
  }
  activate(front.id);
  refreshIslands();
}
