// Named groups belong to a single workspace. Moving a tab moves only its strip
// element. Never reparent the guest, which would reload it and lose page state.
const GROUP_COLORS = ['#76beff', '#58e1c0', '#add96e', '#f4d276', '#ffa06c', '#ff8594', '#f28bdd', '#bc9bff'];
const groupLabels = new Map();

function groupDetails(t) {
  const others = [...new Set(tabs.filter(x => x.ws === t.ws && x.group && x.group !== t.group).map(x => x.group))];
  return { grouped: !!t.group, groups: others.map(g => ({ id: g.id, name: g.name })) };
}

function groupAction(t, action) {
  if (t.pinned || !tabs.includes(t)) return;
  if (action === 'group-new') return editGroup(t);
  if (action === 'group-remove') return moveToGroup(t, null);
  const target = tabs.find(x => x.ws === t.ws && x.group && action === 'group-' + x.group.id);
  if (target) moveToGroup(t, target.group);
}

function editGroup(t, group = null, also = []) {
  let name;
  const ws = t?.ws;
  openModal(T(group ? 'Rename' : 'Add to new group'), body => {
    const form = el('form', { className: 'group-editor' });
    name = el('input', { className: 'field', placeholder: T('Name'), required: true,
      maxLength: 40, value: group?.name || '', dir: 'auto' });
    const palette = el('fieldset', {}, el('legend', { textContent: T('Colours') }));
    GROUP_COLORS.forEach((value, i) => {
      const radio = el('input', { type: 'radio', name: 'color', value: String(i),
        checked: i === (group?.color ?? groupLabels.size % GROUP_COLORS.length) });
      radio.style.setProperty('--gc', value);
      radio.setAttribute('aria-label', T('Colours') + ' ' + (i + 1));
      palette.append(radio);
    });
    const save = el('button', { type: 'submit', className: 'btn', textContent: T('Save') });
    const sync = () => { save.disabled = !name.value.trim(); };
    name.addEventListener('input', sync);
    sync();
    form.append(name, palette, save);
    form.onsubmit = e => {
      e.preventDefault();
      if (!name.value.trim()) return;
      const fields = { name: name.value.trim(), color: Number(form.elements.color.value) };
      closeModal();
      if (group) { Object.assign(group, fields); refreshGroups(); }
      else if (tabs.includes(t) && !t.pinned && t.ws === ws) {
        const id = 1 + Math.max(0, ...tabs.map(x => x.group?.id || 0));
        const made = { ...fields, id, folded: false };
        moveTabsToGroup([t, ...also].filter(x => x.ws === ws), made);
      }
    };
    body.append(form);
  });
  name.focus();
  name.select();
}

// A batch updates only strip nodes. Refresh layout once, after all moves.
function moveToGroup(t, group, defer = false) {
  if (!tabs.includes(t) || t.pinned || t.group === group) return false;
  if (group && tabs.some(x => x.group === group && x.ws !== t.ws)) return false;
  // Find the actual trailing edge, also while tabs[] is waiting for a batch sort.
  const target = group && tabs.some(x => x.group === group) ? group : t.group;
  if (target) {
    const members = new Set(tabs.filter(x => x !== t && x.group === target).map(x => x.tab));
    const anchor = [...tabsEl.children].findLast(node => members.has(node));
    if (anchor) anchor.after(t.tab);
  }
  t.group = group;
  if (group) group.folded = false;
  if (!defer) {
    syncStrip();
    t.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  return true;
}

function moveTabsToGroup(list, group) {
  let last = null;
  for (const t of list) if (moveToGroup(t, group, true)) last = t;
  if (last) {
    syncStrip();
    last.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

function syncStrip() {
  const order = new Map(Array.from(tabsEl.children, (node, i) => [node, i]));
  tabs.sort((a, b) => order.get(a.tab) - order.get(b.tab));
  refreshIslands();
}

function refreshGroups() {
  const members = new Map();
  for (const t of tabs) {
    const g = t.group;
    if (g) {
      if (!members.has(g)) members.set(g, []);
      members.get(g).push(t);
      t.tab.style.setProperty('--group-color', GROUP_COLORS[g.color]);
    } else t.tab.style.removeProperty('--group-color');
    t.tab.classList.toggle('grouped', !!g);
    t.tab.classList.toggle('group-hidden', !!g?.folded);
  }
  for (const [g, label] of groupLabels) {
    if (!members.has(g)) { label.remove(); groupLabels.delete(g); }
  }
  for (const [g, list] of members) {
    let label = groupLabels.get(g);
    if (!label) {
      label = el('button', { className: 'group-label notranslate', type: 'button', dir: 'auto' });
      label.onclick = () => {
        // A folded member cannot be seen in a bulk selection. End the
        // selection before hiding any of its picked tabs.
        if (!g.folded && pickedList().some(t => t.group === g)) clearPicked();
        g.folded = !g.folded;
        refreshGroups();
      };
      label.oncontextmenu = e => {
        e.preventDefault();
        editGroup(tabs.find(x => x.group === g), g);
      };
      groupLabels.set(g, label);
    }
    const first = list[0];
    if (label.nextElementSibling !== first.tab) first.tab.before(label);
    label.hidden = !inWs(first);
    label.style.setProperty('--gc', GROUP_COLORS[g.color]);
    label.textContent = g.name + (g.folded ? ' (' + list.length + ')' : '');
    label.title = g.name;
    label.setAttribute('aria-expanded', String(!g.folded));
    label.classList.toggle('selected', g.folded && list.some(x => x.id === activeId));
  }
}

// Record a drop target while the tab owns pointer capture. Move it only on
// release, so a cancelled drag or a split-screen gesture leaves the strip alone.
function groupDrop(t, x, y) {
  if (!tabs.includes(t) || !inWs(t)) return null;
  const side = tabRail();
  const hit = node => {
    if (node.hidden) return false;
    const r = node.getBoundingClientRect();
    return r.width && x >= r.left && x < r.right && (!side || (y >= r.top && y < r.bottom));
  };
  if (!t.pinned) {
    for (const [group, label] of groupLabels) if (hit(label)) {
      return { node: label, apply: () => {
        if (tabs.includes(t) && inWs(t) && tabs.some(v => v.group === group && v.ws === t.ws)) moveToGroup(t, group);
      } };
    }
  }
  const other = tabs.find(v => v !== t && inWs(v) && !!v.pinned === !!t.pinned && hit(v.tab));
  if (!other) {
    if (t.group && !hit(t.tab)) return { node: tabsEl, apply: () => moveToGroup(t, null) };
    // Let go beyond the last tab: it becomes the last one
    const end = t.pinned ? null : tabs.findLast(v => inWs(v) && v.tab.offsetWidth);
    if (!end || end === t || end.pinned) return null;
    const e = end.tab.getBoundingClientRect();
    const beyond = side ? y >= e.bottom : getComputedStyle(tabsEl).direction === 'rtl' ? x < e.left : x >= e.right;
    return beyond ? { node: end.tab, before: false, apply: () => placeTab(t, end, false) } : null;
  }
  const r = other.tab.getBoundingClientRect();
  // in a column only the pinned icons still stand side by side
  const before = side && !t.pinned ? y < r.top + r.height / 2 : (x < r.left + r.width / 2) !== (getComputedStyle(tabsEl).direction === 'rtl');
  return { node: other.tab, before, apply: () => placeTab(t, other, before) };
}

function placeTab(t, other, before, defer = false) {
  if (t === other || !tabs.includes(other) || !tabs.includes(t) || !!t.pinned !== !!other.pinned) return false;
  if (!t.pinned && (t.ws || 0) !== (other.ws || 0)) return false;
  if (!t.pinned) t.group = other.group || null;
  if (before) other.tab.before(t.tab);
  else other.tab.after(t.tab);
  if (!defer) {
    syncStrip();
    if (t.pinned) savePins();
  }
  return true;
}
