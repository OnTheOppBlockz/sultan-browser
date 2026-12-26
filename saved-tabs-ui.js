/* ---------- saved tabs: the open tabs under a name, to open them again later ---------- */
// The tabs of this workspace. Pinned tabs stay where they are; empty new tabs and Sultan's own pages have nothing to keep.
const tabsToSave = () => tabs.filter((t) => inWs(t) && !t.pinned && /^https?:/i.test(tabUrl(t)) && !isEmptyStart(tabUrl(t)));
// The search engine's own page, also when it adds something to its address (Google does), but not a search on it
function isEmptyStart(url) {
  try { const at = new URL(url), start = new URL(START_PAGE); return at.origin + at.pathname === start.origin + start.pathname && !at.searchParams.get('q'); } catch { return false; }
}

function openSavedTabs() { closePanel(); openModal('Saved tabs', renderSavedTabs); modalBody.querySelector('.field').focus(); }

function renderSavedTabs(body) {
  const name = el('input', { className: 'field', type: 'text', maxLength: 60, placeholder: 'Name' });
  name.setAttribute('aria-label', 'Name');
  const save = el('button', { className: 'btn' }), saveClose = el('button', { className: 'btn ghost' });
  const list = el('div', { id: 'saved-tabs' });
  let replacing = null; // the button that found the name taken: pressing it again replaces
  const label = () => {
    save.textContent = replacing === save ? 'Replace' : 'Save';
    saveClose.textContent = replacing === saveClose ? 'Replace' : 'Save and close tabs';
    save.disabled = saveClose.disabled = !name.value.trim() || !tabsToSave().length;
  };
  const keep = async (button) => {
    if (button.disabled) return;
    const chosen = tabsToSave(), was = new Map(chosen.map((t) => [t, tabUrl(t)])), replace = replacing === button;
    save.disabled = saveClose.disabled = true;
    const answer = await window.sultan.savedTabsSave({ name: name.value, tabs: chosen.map((t) => ({ url: was.get(t), title: t.title, active: t.id === activeId, tabMuted: !!t.tabMuted, group: t.group || undefined })) }, replace).catch(() => 'failed');
    if (answer === 'saved' && button === saveClose) {
      closeModal();
      closePicked(chosen.filter((t) => tabs.includes(t) && tabUrl(t) === was.get(t))); // not one that went on to another page meanwhile
      return;
    }
    replacing = answer === 'exists' ? button : null;
    if (answer === 'saved') { name.value = ''; await draw(); }
    if (answer === 'failed') toast('Could not save');
    if (!body.isConnected) return;
    label();
    (replacing || name).focus();
  };
  save.addEventListener('click', () => keep(save));
  saveClose.addEventListener('click', () => keep(saveClose));
  name.addEventListener('input', () => { replacing = null; label(); });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) keep(save); });

  const day = new Intl.DateTimeFormat(SULTAN_LANG, { dateStyle: 'medium' });
  const draw = async () => {
    const rows = await window.sultan.savedTabsList();
    list.replaceChildren(...rows.map((s) => {
      const open = el('button', { className: 'open' }, el('span', { className: 'txt' }, el('span', { dir: 'auto', textContent: s.name }),
        el('small', { textContent: T('Tabs') + ': ' + s.count + '  \u00b7  ' + day.format(s.at) })));
      open.addEventListener('click', async () => {
        const saved = await window.sultan.savedTabsOpen(s.name);
        if (saved) { closeModal(); openSavedSet(saved); }
      });
      const del = el('button', { className: 'btn ghost small', textContent: 'Delete' });
      del.addEventListener('click', async () => {
        if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = 'Click again to delete'; setTimeout(() => { delete del.dataset.sure; del.textContent = 'Delete'; }, 3000); return; }
        if (!(await window.sultan.savedTabsRemove(s.name))) toast('Could not save');
        await draw(); name.focus();
      });
      return el('div', { className: 'fav' }, open, del);
    }));
  };
  body.append(el('div', { className: 'hint', textContent: 'Keep your open tabs under a name, to open them again later. Encrypted with your password.' }),
    el('div', { className: 'row' }, name, save, saveClose), list);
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
