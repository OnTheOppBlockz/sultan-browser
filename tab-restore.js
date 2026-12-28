// Restore only the tab strip first. One activation then connects the selected
// guest. Tabs without a view retain the same URL, title and workspace metadata.
function restoreTabStrip(init, workspaces, create, select) {
  const pinned = Array.isArray(init.pinned) ? init.pinned : [];
  const saved = Array.isArray(init.restoreTabs) ? init.restoreTabs : [];
  const own = new Set(workspaces.filter(space => space.own).map(space => space.id));
  for (const pin of pinned) create(pin.url, { restored: pin, pinned: true, ws: own.has(pin.ws) ? pin.ws : 0 });
  if (!saved.length) {
    create();
    return;
  }
  const valid = new Set(workspaces.map(space => space.id));
  const front = saved.find(entry => entry.active) || saved[0];
  let selected, previous;
  for (const entry of saved) {
    const t = create(entry.url, { restored: entry, tabMuted: entry.tabMuted === true, ws: valid.has(entry.ws) ? entry.ws : 0 });
    const g = savedGroup(entry.group);
    if (g) {
      t.group = previous?.ws === t.ws && previous.group?.id === g.id ? previous.group : g;
    }
    previous = t;
    if (entry === front) selected = t;
  }
  select(selected.id);
}

// Bound the optional metadata both at the report boundary and on restore.
function savedGroup(g) {
  if (!g || !Number.isInteger(g.id) || g.id < 1 || g.id > 2147483647 ||
      typeof g.name !== 'string' || !g.name.trim() ||
      !Number.isInteger(g.color) || g.color < 0 || g.color >= 8) return undefined;
  return { id: g.id, name: g.name.trim().slice(0, 40), color: g.color, folded: g.folded === true };
}
if (typeof module !== 'undefined') module.exports = { savedGroup };
