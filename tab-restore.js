// Restore only the tab strip first. One activation then connects the selected
// guest. Tabs without a view retain the same URL, title and workspace metadata.
function restoreTabStrip(init, workspaces, create, select) {
  const pinned = Array.isArray(init.pinned) ? init.pinned : [];
  const saved = Array.isArray(init.restoreTabs) ? init.restoreTabs : [];
  for (const pin of pinned) create(pin.url, { restored: pin, pinned: true, ws: 0 });
  if (!saved.length) {
    create();
    return;
  }
  const valid = new Set(workspaces.map(space => space.id));
  const front = saved.find(entry => entry.active) || saved[0];
  let selected;
  for (const entry of saved) {
    const t = create(entry.url, { restored: entry, ws: valid.has(entry.ws) ? entry.ws : 0 });
    if (entry === front) selected = t;
  }
  select(selected.id);
}
