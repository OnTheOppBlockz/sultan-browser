// Saved tabs: your open tabs under a name, to open them again later. Kept in the encrypted vault; the decoy has none.
// main.js shares its state and helpers through ctx.
const { savedGroup } = require('./tab-restore');
const MOST = 100, MOST_TABS = 1000, LONGEST = 100000;
const nameOf = (value) => (typeof value === 'string' ? value.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 60) : '');
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

// All of it or nothing (null): tabs that couldn't be kept must not go missing without a word
function cleanSet(set) {
  const name = nameOf(set?.name), list = set?.tabs;
  if (!name || !Array.isArray(list) || !list.length || list.length > MOST_TABS) return null;
  if (!list.every((t) => t && typeof t.url === 'string' && /^https?:\/\//i.test(t.url) && t.url.length <= LONGEST && URL.canParse(t.url))) return null;
  return {
    name, at: set.at > 0 && set.at <= Date.now() ? set.at : Date.now(), // (a date from a damaged backup could not be shown)
    tabs: list.map((t) => ({ url: t.url, title: typeof t.title === 'string' ? t.title.slice(0, 140) : '', ...(t.active === true ? { active: true } : {}), ...(t.tabMuted === true ? { tabMuted: true } : {}), ...(savedGroup(t.group) ? { group: savedGroup(t.group) } : {}) })),
  };
}

module.exports = (ctx) => {
  const { ipcMain } = require('electron');
  const open = () => !!ctx.unlocked && ctx.mode === 'real' && !!ctx.vaultKey && !ctx.vaultBroken;
  const summary = () => ctx.savedTabs.map((s) => ({ name: s.name, at: s.at, count: s.tabs.length }));
  const keep = (next) => {
    const before = ctx.savedTabs;
    ctx.savedTabs = next;
    try { ctx.saveVault(); return true; } catch { ctx.savedTabs = before; return false; }
  };
  // What you save now is newer than a deletion of the same name, even when the PC that deleted it has a clock that is ahead
  const newest = (set) => set && { ...set, at: Math.max(set.at, (ctx.syncData?.state?.['s:' + set.name.toLowerCase()]?.[0] || 0) + 1) };
  ipcMain.handle('savedtabs:list', (e) => (ctx.fromUI(e) && open() ? summary() : []));
  // 'saved', 'exists' (nothing was changed: ask first) or 'failed'
  ipcMain.handle('savedtabs:save', (e, set, replace) => {
    // Rename uses the existing shell-only save method, but never trusts tabs
    // supplied by the renderer. Replace the whole list in one vault write.
    if (set && Object.prototype.hasOwnProperty.call(set, 'renameFrom')) {
      if (!ctx.fromUI(e) || !open() || typeof set.renameFrom !== 'string') return 'failed';
      const source = ctx.savedTabs.find(s => s.name === set.renameFrom && s.at === set.renameAt);
      const name = nameOf(set.name);
      if (!source || !name) return 'failed';
      if (source.name === name) return 'saved';
      const others = ctx.savedTabs.filter(s => s !== source);
      const remaining = others.filter(s => !sameName(s.name, name));
      if (remaining.length !== others.length && replace !== true) return 'exists';
      const renamed = newest(cleanSet({ ...source, name, at: Date.now() }));
      return renamed && keep([renamed, ...remaining]) ? 'saved' : 'failed';
    }
    const clean = ctx.fromUI(e) && open() && newest(cleanSet({ ...set, at: Date.now() }));
    if (!clean) return 'failed';
    const others = ctx.savedTabs.filter((s) => !sameName(s.name, clean.name));
    if (others.length < ctx.savedTabs.length && replace !== true) return 'exists';
    return others.length < MOST && keep([clean, ...others]) ? 'saved' : 'failed';
  });
  ipcMain.handle('savedtabs:open', (e, name) => (ctx.fromUI(e) && open() && ctx.savedTabs.find((s) => s.name === name)?.tabs) || null);
  ipcMain.handle('savedtabs:remove', (e, name) => ctx.fromUI(e) && open() && keep(ctx.savedTabs.filter((s) => s.name !== name)));
};
Object.assign(module.exports, { cleanSet, sameName, MOST });
