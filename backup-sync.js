// Encrypted backups, Chrome extensions, and sync between PCs.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, dialog } = require('electron');
const path = require('path');
const replaceFile = require('./replace-file');
const fs = require('fs');
const crypto = require('crypto');
const filterLists = require('./filter-lists');
const { matches, sealBackup, openBackup } = require('./password');
const bookmarks = require('./bookmarks.js');
const { cleanSet, sameName, MOST } = require('./saved-tabs');

module.exports = (ctx) => {
/* ---- encrypted backup ---- */
// One file holding favorites, logins, Watch later, remembered video settings, your own ad-block rules and lists,
// addresses and cards, workspaces, pinned tabs, saved tabs and sidebar sites, encrypted
// with your Sultan password (AES-256-GCM, key from scrypt). Nothing else (no history, no settings).
// Merges a backup into what you have: nothing you already saved is overwritten
// Opening needs several copies of the file in memory (about 730 MB for one of 100 MB).
const LIMIT = 50 * 1024 * 1024;
const TOO_LARGE = 'The backup is too large to restore.';
const failure = (message) => new Error(message);
const current = (session) => !!session && ctx.unlocked === session && ctx.mode === 'real' && !!ctx.vaultKey && !ctx.vaultBroken;
const json = JSON.stringify;
const equal = (a, b) => json(a) === json(b);
const capture = () => ({
  favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater,
  ownRules: ctx.ownRules, ownLists: ctx.settings.filterLists,
  videoPrefs: { ...ctx.videoPrefs }, autofill: { ...ctx.autofillData },
  sidePanels: [...ctx.sidePanels], pinnedTabs: [...ctx.pinnedTabs], workspaces: [...ctx.workspaceList], savedTabs: ctx.savedTabs, syncData: ctx.syncData,
});
const mergeLists = (state) => ({ favorites: state.favorites, logins: state.logins, watchLater: state.watchLater,
  ownRules: state.ownRules, ownLists: filterLists.addresses(state.ownLists), deferred: state.syncData?.deferred || [] });
function useState(data) {
  for (const key of ['favorites', 'logins', 'watchLater', 'ownRules', 'savedTabs', 'syncData']) ctx[key] = data[key];
  ctx.settings.filterLists = data.ownLists;
  for (const key of Object.keys(ctx.videoPrefs)) delete ctx.videoPrefs[key];
  Object.assign(ctx.videoPrefs, data.videoPrefs);
  ctx.autofillData.addresses = data.autofill.addresses; ctx.autofillData.cards = data.autofill.cards;
  for (const [key, list] of [['sidePanels', data.sidePanels], ['pinnedTabs', data.pinnedTabs], ['workspaceList', data.workspaces]]) {
    ctx[key].splice(0, ctx[key].length, ...list);
  }
}

// saveVault currently serializes ctx synchronously. Stage only for that call,
// with no await, notification or filter application until persistence succeeds.
function saveState(draft, session) {
  if (!current(session)) throw failure('Not available.');
  const before = capture();
  const filtersChanged = !equal(before.ownLists, draft.ownLists);
  const oldSettings = filtersChanged ? json(ctx.settings) : '';
  let settingsSaved = false;
  try {
    // The usual saveSettings swallows failures. Do the strict write before
    // publishing the draft, and reinstate the old settings if the vault fails.
    if (filtersChanged) {
      ctx.writeFileSafe(ctx.userFile('settings.json'), json({ ...ctx.settings, filterLists: draft.ownLists }));
      settingsSaved = true;
    }
    useState(draft);
    ctx.saveVault();
  } catch (err) {
    useState(before);
    if (settingsSaved) {
      try { ctx.writeFileSafe(ctx.userFile('settings.json'), oldSettings); }
      catch { throw failure('Could not save'); }
    }
    throw failure(err.message === 'Not available.' ? err.message : 'Could not save');
  }
  if (filtersChanged || !equal(before.ownRules, draft.ownRules)) {
    // These are now persistent. A failed runtime refresh must not undo the saved data.
    try { ctx.takeFilters(draft.ownRules, draft.ownLists); } catch { /* next app start applies the stored filters */ }
  }
}

function mergeBackup(data, draft) {
  const n = { favorites: 0, logins: 0, watchLater: 0, rules: 0, more: 0 };
  const skipped = { watchLater: 0, rules: 0, lists: 0, addresses: 0, cards: 0, sidePanels: 0, pinnedTabs: 0, workspaces: 0, savedTabs: 0 };
  const okUrl = (u) => typeof u === 'string' && ctx.isWebUrl(u);
  if (Array.isArray(data.favorites)) {
    const restored = bookmarks.merge(draft.favorites, bookmarks.tree(data.favorites.filter(Boolean)));
    draft.favorites = restored.items; n.favorites = restored.added;
  }
  const loginKeys = new Set(draft.logins.map((l) => json([l.origin, l.username])));
  for (const l of Array.isArray(data.logins) ? data.logins : []) {
    if (!l || typeof l.origin !== 'string' || !/^https?:\/\//.test(l.origin) || typeof l.password !== 'string') continue;
    const username = String(l.username || ''), key = json([l.origin, username]);
    if (loginKeys.has(key)) continue;
    loginKeys.add(key);
    draft.logins.push({ origin: l.origin, username, password: l.password, updated: Number(l.updated) || Date.now() }); n.logins++;
  }
  const laterKeys = new Set(draft.watchLater.map(w => w.url));
  for (const w of Array.isArray(data.watchLater) ? data.watchLater : []) {
    if (!w || !okUrl(w.url) || laterKeys.has(w.url)) continue;
    laterKeys.add(w.url);
    if (draft.watchLater.length >= 500) { skipped.watchLater++; continue; }
    draft.watchLater.push({ title: String(w.title || w.url).slice(0, 140), url: w.url, added: Number(w.added) || Date.now() }); n.watchLater++;
  }
  if (data.videoPrefs && typeof data.videoPrefs === 'object') {
    for (const [k, v] of Object.entries(data.videoPrefs)) if (!draft.videoPrefs[k] && v && typeof v === 'object') draft.videoPrefs[k] = v;
  }
  const addFilters = (old, from, validate, max, kind) => {
    const next = validate(old), seen = new Set(next);
    for (const value of Array.isArray(from) ? from : []) {
      if (typeof value !== 'string') continue;
      for (const clean of validate([value])) {
        if (seen.has(clean)) continue;
        seen.add(clean);
        if (next.length >= max) skipped[kind]++;
        else { next.push(clean); n.rules++; }
      }
    }
    return next;
  };
  draft.ownRules = addFilters(draft.ownRules, data.ownRules, filterLists.rules, 5000, 'rules');
  draft.ownLists = addFilters(draft.ownLists, data.ownLists, filterLists.addresses, 20, 'lists');
  const af = data.autofill && typeof data.autofill === 'object' ? data.autofill : {};
  const same = (kind, a, b) => (kind === 'card' ? a.number === b.number : ctx.AF_ADDRESS.every((k) => (a[k] || '') === (b[k] || '')));
  for (const [kind, key] of [['address', 'addresses'], ['card', 'cards']]) {
    const list = draft.autofill[key], seen = list.slice();
    for (const rec of Array.isArray(af[key]) ? af[key] : []) {
      const clean = ctx.cleanAutofill(kind, rec);
      if (!clean || seen.some((x) => same(kind, x, clean))) continue;
      seen.push(clean);
      if (list.length >= 30) { skipped[key]++; continue; }
      if (list.some((x) => x.id === clean.id)) clean.id = crypto.randomBytes(6).toString('hex');
      list.push(clean); n.more++;
    }
  }
  const addSites = (key, from, max, chars) => {
    const list = draft[key], seen = new Set(list.map(t => t.url));
    for (const t of Array.isArray(from) ? from : []) {
      if (!t || !okUrl(t.url) || seen.has(t.url)) continue;
      seen.add(t.url);
      if (list.length >= max) { skipped[key]++; continue; }
      list.push({ url: t.url, title: String(t.title || '').slice(0, chars) }); n.more++;
    }
  };
  addSites('sidePanels', data.sidePanels, 8, 80);
  addSites('pinnedTabs', data.pinnedTabs, 20, 140);
  // Separate workspaces may share a name. Match each existing occurrence once
  // so restoring the same backup twice is idempotent without losing duplicates.
  const names = new Map(), ids = new Set(draft.workspaces.map(w => w.id));
  for (const w of draft.workspaces) names.set(w.name, (names.get(w.name) || 0) + 1);
  for (const w of Array.isArray(data.workspaces) ? data.workspaces : []) {
    const name = w && typeof w.name === 'string' ? w.name.slice(0, 30) : '';
    if (!name) continue;
    if (names.get(name)) { names.set(name, names.get(name) - 1); continue; }
    if (draft.workspaces.length >= 7) { skipped.workspaces++; continue; }
    let id = Math.max(0, ...ids) + 1;
    // The main process accepts workspace IDs 1–999; reuse an unused ID
    // when an existing workspace has reached that upper limit.
    if (!Number.isInteger(id) || id >= 1000) {
      id = 1; while (ids.has(id) && id < 1000) id++;
    }
    if (id >= 1000) { skipped.workspaces++; continue; }
    ids.add(id);
    draft.workspaces.push({ id, name }); n.more++;
  }
  // A name you already use keeps your own tabs
  for (const set of Array.isArray(data.savedTabs) ? data.savedTabs : []) {
    const clean = cleanSet(set);
    if (clean && draft.savedTabs.some((s) => sameName(s.name, clean.name))) continue;
    if (!clean || draft.savedTabs.length >= MOST) { skipped.savedTabs++; continue; }
    draft.savedTabs.push(clean); n.more++;
  }
  return { added: n, skipped };
}
function readBackup(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) throw failure('format');
    if (stat.size > 2 * LIMIT) throw failure('backup-size'); // versions up to 3.1.4 could save more than LIMIT
    const data = Buffer.alloc(stat.size);
    for (let at = 0; at < data.length;) {
      const n = fs.readSync(fd, data, at, data.length - at, at);
      if (!n) throw failure('format');
      at += n;
    }
    const after = fs.fstatSync(fd);
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) throw failure('format');
    return data;
  } finally { fs.closeSync(fd); }
}
function writeBackup(file, bytes) {
  // Check the finished encrypted file, before opening even a staging file.
  // Never replace a readable backup with one our reader would refuse.
  if (bytes.length > LIMIT) throw failure('backup-size');
  const tmp = file + '.' + crypto.randomBytes(16).toString('hex') + '.tmp';
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    replaceFile(tmp, file);
  } finally { try { fs.unlinkSync(tmp); } catch { /* moved or already absent */ } }
}
// Tests can set SULTAN_DIALOG_PATH to skip the file picker (the picker can't be driven automatically)
async function pickFile(save) {
  if (process.env.SULTAN_DIALOG_PATH) return process.env.SULTAN_DIALOG_PATH;
  const day = new Date().toISOString().slice(0, 10);
  const filters = [{ name: ctx.T('Sultan backup'), extensions: ['sultanbackup'] }];
  const r = save
    ? await dialog.showSaveDialog(ctx.mainWin, { title: ctx.T('Save Sultan backup'), defaultPath: path.join(app.getPath('documents'), ctx.T('Sultan backup') + ' ' + day + '.sultanbackup'), filters })
    : await dialog.showOpenDialog(ctx.mainWin, { title: ctx.T('Restore Sultan backup'), properties: ['openFile'], filters });
  if (r.canceled) return null;
  return save ? r.filePath : r.filePaths[0];
}
ipcMain.handle('backup:export', async (e, password) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return { ok: false, error: 'Not available.' };
  const auth = ctx.readAuth();
  if (!auth || !matches(auth, String(password || ''))) return { ok: false, error: 'That isn\u2019t your Sultan password.' };
  const session = ctx.unlocked, file = await pickFile(true);
  if (!file) return { ok: false, cancelled: true };
  if (!session || ctx.unlocked !== session) return { ok: false, error: 'Not available.' }; // locked meanwhile: there is nothing to save, and an older backup must stay
  try {
    writeBackup(file, sealBackup(String(password), { app: 'Sultan', version: 1, created: Date.now(), favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater, videoPrefs: ctx.videoPrefs, ownRules: ctx.ownRules, ownLists: filterLists.addresses(ctx.settings.filterLists), autofill: ctx.autofillData, sidePanels: ctx.sidePanels, pinnedTabs: ctx.pinnedTabs, workspaces: ctx.workspaceList, savedTabs: ctx.savedTabs }));
  } catch (err) { return { ok: false, error: err.message === 'backup-size' ? TOO_LARGE : 'The backup couldn\u2019t be saved there. Try another folder.' }; }
  return { ok: true, counts: { favorites: ctx.favorites.filter(f => f.url).length, logins: ctx.logins.length, watchLater: ctx.watchLater.length } };
});
ipcMain.handle('backup:import', async (e, password) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return { ok: false, error: 'Not available.' };
  const session = ctx.unlocked, file = await pickFile(false);
  if (!file) return { ok: false, cancelled: true };
  if (!session || ctx.unlocked !== session) return { ok: false, error: 'Not available.' };
  let raw;
  try { raw = readBackup(file); }
  catch (err) { return { ok: false, error: err.message === 'backup-size' ? TOO_LARGE : err.message === 'format' ? 'That isn’t a Sultan backup.' : 'That file couldn’t be opened.' }; }
  let data;
  try { data = openBackup(String(password || ''), raw); } catch (err) {
    return { ok: false, error: err.message === 'format' ? 'That isn’t a Sultan backup.' : 'Wrong password for this backup.' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'That isn’t a Sultan backup.' };
  try {
    const draft = structuredClone(capture());
    const { added, skipped } = mergeBackup(data, draft);
    saveState(draft, session);
    try { if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('later-changed', ctx.watchLater); } catch { /* saved; window closed */ }
    const skippedCount = Object.values(skipped).reduce((a,b) => a+b, 0);
    return { ok: true, added, skipped, skippedCount, favorites: ctx.favorites, panels: ctx.sidePanels, pinned: ctx.pinnedTabs, workspaces: ctx.workspaceList };
  } catch (err) { return { ok: false, error: err.message === 'Not available.' ? err.message : 'Could not save' }; }
});

/* extension-host.js: Chrome extensions (off by default) */
const { startExtensions } = require('./extension-host')(ctx);

/* folder-sync.js: sync between PCs, through a folder you choose */
const { syncSoon, syncNow } = require('./folder-sync')(ctx, { LIMIT, failure, current, json, equal, capture, mergeLists, saveState });

return { startExtensions, syncSoon, syncNow };
};
