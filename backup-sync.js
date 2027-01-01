// Encrypted backups, Chrome extensions, and sync between PCs.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, dialog } = require('electron');
const path = require('path');
const replaceFile = require('./replace-file');
const fs = require('fs');
const crypto = require('crypto');
const { isDeepStrictEqual } = require('node:util');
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
// This PC's backup habit is not part of a backup, sync or public settings.
// A separate authenticated record survives restart, but not a new vault key.
const STATUS_FILE = 'backup-status.bin';
const statusKey = () => crypto.hkdfSync('sha256', ctx.vaultKey, Buffer.alloc(0), 'Sultan backup status v1', 32);
function readBackupStatus() {
  try {
    const file = ctx.userFile(STATUS_FILE);
    if (fs.statSync(file).size !== 36) return null;
    const bytes = fs.readFileSync(file);
    if (bytes.length !== 36) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', statusKey(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const at = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).readDoubleBE();
    return Number.isSafeInteger(at) && at > 0 && at <= 8640000000000000 ? at : null;
  } catch { return null; }
}
function recordBackupStatus() {
  const at = Date.now(), iv = crypto.randomBytes(12), data = Buffer.alloc(8);
  data.writeDoubleBE(at);
  const cipher = crypto.createCipheriv('aes-256-gcm', statusKey(), iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  ctx.writeFileSafe(ctx.userFile(STATUS_FILE), Buffer.concat([iv, cipher.getAuthTag(), encrypted]));
}
ipcMain.handle('backup:status', e => {
  if (!ctx.fromUI(e) || !current(ctx.unlocked)) return { ok: false };
  return { ok: true, at: readBackupStatus() };
});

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
      catch (restoreErr) { throw Object.assign(failure('Could not save'), { code: restoreErr.code, storageLocal: true }); }
    }
    throw Object.assign(failure(err.message === 'Not available.' ? err.message : 'Could not save'), { code: err.code, storageLocal: true });
  }
  if (filtersChanged || !equal(before.ownRules, draft.ownRules)) {
    // These are now persistent. A failed runtime refresh must not undo the saved data.
    try { ctx.takeFilters(draft.ownRules, draft.ownLists); } catch { /* next app start applies the stored filters */ }
  }
}

// What a site may bring along from a backup, which somebody else may have made: how it looks and sounds, and what you forbade.
// An "Allow", paused blocking and other permissions are never taken over: Sultan asks again.
function siteChoices(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {}, number = (k, min, max) => { if (typeof v[k] === 'number' && v[k] >= min && v[k] <= max) out[k] = v[k]; };
  number('rate', 0.25, 4); number('volume', 0, 1); number('zoom', 0.5, 3);
  if (v.forget === true) out.forget = true;
  const hide = Array.isArray(v.hide) ? v.hide.filter((s) => typeof s === 'string' && s && s.length <= 300 && !/[{}<;@]|\/\*/.test(s)).slice(-40) : [];
  if (hide.length) out.hide = hide;
  const blocked = Object.entries(v.perms && typeof v.perms === 'object' ? v.perms : {}).filter(([k, x]) => /^[a-zA-Z-]{1,30}$/.test(k) && x === 'block');
  if (blocked.length) out.perms = Object.fromEntries(blocked);
  const reader = Object.entries(v.reader && typeof v.reader === 'object' ? v.reader : {}).filter(([, x]) => typeof x === 'number' || typeof x === 'boolean' || (typeof x === 'string' && x.length <= 40)).slice(0, 12);
  if (reader.length) out.reader = Object.fromEntries(reader);
  return Object.keys(out).length ? out : null;
}
function mergeBackup(data, draft) {
  const n = { favorites: 0, logins: 0, watchLater: 0, rules: 0, more: 0 };
  const skipped = { watchLater: 0, rules: 0, lists: 0, addresses: 0, cards: 0, sidePanels: 0, pinnedTabs: 0, workspaces: 0, savedTabs: 0 };
  // Each input record gets one outcome. Ignore generated IDs and timestamps
  // when comparing the user-visible content of a matching entry.
  const summary = { new: 0, same: 0, different: 0, full: 0, invalid: 0 };
  const existing = (same) => { summary[same ? 'same' : 'different']++; };
  // The detailed result counts each input record; legacy skipped counts
  // retain their former unique-entry behavior for lists with deduplication.
  const full = (kind, first = true) => { if (first) skipped[kind]++; summary.full++; };
  const fullOnce = (kind, rejected, key) => {
    full(kind, !rejected.has(key));
    rejected.add(key);
  };
  const okUrl = (u) => typeof u === 'string' && ctx.isWebUrl(u);
  if (Array.isArray(data.favorites)) {
    const nodes = bookmarks.tree(data.favorites.filter(Boolean)), before = draft.favorites;
    const restored = bookmarks.merge(before, nodes);
    // Match folders by the same parent/name/occurrence as bookmarks.merge.
    // Count empty folders and distinguish a duplicate URL at another location.
    const oldFolders = new Set(before.filter(f => f.type === 'folder').map(f => f.id));
    const links = new Map(before.filter(f => f.type !== 'folder').map(f => [bookmarks.address(f.url), f]));
    const allLinks = new Map(), folders = new Map(), occurrences = new Map();
    const keyOf = (parent, name) => json([parent, name]);
    const titleOf = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    for (const f of restored.items) {
      if (f.type !== 'folder') { allLinks.set(bookmarks.address(f.url), f); continue; }
      const key = keyOf(f.folderId || '', f.title), list = folders.get(key) || [];
      list.push(f); folders.set(key, list);
    }
    let visited = 0;
    const account = (children, parent) => {
      for (const child of children) {
        visited++;
        const title = titleOf(child.name);
        if (child.type === 'folder') {
          if (!title) { summary.invalid++; account(child.children, parent); continue; }
          const key = keyOf(parent, title), ordinal = occurrences.get(key) || 0;
          occurrences.set(key, ordinal + 1);
          const f = folders.get(key)?.[ordinal];
          if (!f) { summary.invalid++; continue; }
          summary[oldFolders.has(f.id) ? 'same' : 'new']++;
          account(child.children, f.id);
        } else {
          const url = bookmarks.address(child.url), old = links.get(url);
          if (!url || !allLinks.has(url)) { summary.invalid++; continue; }
          if (old) existing(titleOf(old.title) === (title || url) && (old.folderId || '') === parent);
          else { summary.new++; links.set(url, allLinks.get(url)); }
        }
      }
    };
    account(nodes, '');
    summary.invalid += Math.max(0, data.favorites.length - visited);
    draft.favorites = restored.items; n.favorites = restored.added;
  }
  const loginKeys = new Map(draft.logins.map((l) => [json([l.origin, l.username]), l]));
  for (const l of Array.isArray(data.logins) ? data.logins : []) {
    if (!l || typeof l.origin !== 'string' || !/^https?:\/\//.test(l.origin) || typeof l.password !== 'string') { summary.invalid++; continue; }
    const username = String(l.username || ''), key = json([l.origin, username]);
    if (loginKeys.has(key)) { existing(loginKeys.get(key).password === l.password); continue; }
    const clean = { origin: l.origin, username, password: l.password, updated: Number(l.updated) || Date.now() };
    loginKeys.set(key, clean); draft.logins.push(clean); n.logins++; summary.new++;
  }
  const laterKeys = new Map(draft.watchLater.map(w => [w.url, w]));
  const laterRejected = new Set();
  for (const w of Array.isArray(data.watchLater) ? data.watchLater : []) {
    if (!w || !okUrl(w.url)) { summary.invalid++; continue; }
    const clean = { title: String(w.title || w.url).slice(0, 140), url: w.url, added: Number(w.added) || Date.now() };
    if (laterKeys.has(w.url)) { existing(laterKeys.get(w.url).title === clean.title); continue; }
    if (draft.watchLater.length >= 500) { fullOnce('watchLater', laterRejected, w.url); continue; }
    laterKeys.set(w.url, clean); draft.watchLater.push(clean); n.watchLater++; summary.new++;
  }
  if (data.videoPrefs && typeof data.videoPrefs === 'object') {
    for (const [k, raw] of Object.entries(data.videoPrefs)) {
      const v = siteChoices(raw);
      if (!v || !/^[a-z0-9.:[\]-]{1,253}$/i.test(k)) { summary.invalid++; continue; }
      if (draft.videoPrefs[k]) { existing(isDeepStrictEqual(draft.videoPrefs[k], v)); continue; }
      draft.videoPrefs[k] = v; n.more++; summary.new++;
    }
  }
  const addFilters = (old, from, validate, max, kind) => {
    const next = validate(old), seen = new Set(next), rejected = new Set();
    for (const value of Array.isArray(from) ? from : []) {
      const values = typeof value === 'string' ? validate([value]) : [];
      if (!values.length) { summary.invalid++; continue; }
      for (const clean of values) {
        if (seen.has(clean)) { summary.same++; continue; }
        if (next.length >= max) fullOnce(kind, rejected, clean);
        else { seen.add(clean); next.push(clean); n.rules++; summary.new++; }
      }
    }
    return next;
  };
  draft.ownRules = addFilters(draft.ownRules, data.ownRules, filterLists.rules, 5000, 'rules');
  draft.ownLists = addFilters(draft.ownLists, data.ownLists, filterLists.addresses, 20, 'lists');
  const af = data.autofill && typeof data.autofill === 'object' ? data.autofill : {};
  const same = (kind, a, b) => (kind === 'card' ? a.number === b.number : ctx.AF_ADDRESS.every((k) => (a[k] || '') === (b[k] || '')));
  for (const [kind, key] of [['address', 'addresses'], ['card', 'cards']]) {
    const list = draft.autofill[key], rejected = new Set();
    for (const rec of Array.isArray(af[key]) ? af[key] : []) {
      const clean = ctx.cleanAutofill(kind, rec);
      if (!clean) { summary.invalid++; continue; }
      const old = list.find(x => same(kind, x, clean));
      if (old) { existing(kind === 'address' || ['name','expMonth','expYear'].every(k => old[k] === clean[k])); continue; }
      if (list.length >= 30) {
        const identity = kind === 'card' ? clean.number : json(ctx.AF_ADDRESS.map(k => clean[k] || ''));
        fullOnce(key, rejected, identity); continue;
      }
      if (list.some((x) => x.id === clean.id)) clean.id = crypto.randomBytes(6).toString('hex');
      list.push(clean); n.more++; summary.new++;
    }
  }
  const addSites = (key, from, max, chars) => {
    const list = draft[key], seen = new Map(list.map(t => [t.url, t])), rejected = new Set();
    for (const t of Array.isArray(from) ? from : []) {
      if (!t || !okUrl(t.url)) { summary.invalid++; continue; }
      const clean = { url: t.url, title: String(t.title || '').slice(0, chars) };
      if (seen.has(t.url)) { existing(seen.get(t.url).title === clean.title); continue; }
      if (list.length >= max) { fullOnce(key, rejected, t.url); continue; }
      seen.set(t.url, clean); list.push(clean); n.more++; summary.new++;
    }
  };
  addSites('sidePanels', data.sidePanels, 8, 80);
  // Separate workspaces may share a name. Match each existing occurrence once
  // so restoring the same backup twice is idempotent without losing duplicates.
  const names = new Map(), ids = new Set(draft.workspaces.map(w => w.id)), mapped = new Map();
  const spaceKey = w => json([w.name, w.own === true]);
  for (const w of draft.workspaces) { const key = spaceKey(w); names.set(key, [...(names.get(key) || []), w.id]); }
  const sources = Array.isArray(data.workspaces) ? data.workspaces : [];
  const counts = new Map();
  for (const w of sources) if (w) counts.set(w.id, (counts.get(w.id) || 0) + 1);
  const remember = (w, id) => { if (w.own === true && Number.isInteger(w.id) && w.id > 0 && counts.get(w.id) === 1) mapped.set(w.id, id); };
  for (const w of sources) {
    const name = w && typeof w.name === 'string' ? w.name.slice(0, 30) : '';
    if (!name) { summary.invalid++; continue; }
    const matches = names.get(spaceKey({ name, own: w.own }));
    if (matches?.length) { remember(w, matches.shift()); summary.same++; continue; }
    if (draft.workspaces.length >= 7) { full('workspaces'); continue; }
    let id = Math.max(0, ...ids) + 1;
    // The main process accepts workspace IDs 1–999; reuse an unused ID
    // when an existing workspace has reached that upper limit.
    if (!Number.isInteger(id) || id >= 1000) {
      id = 1; while (ids.has(id) && id < 1000) id++;
    }
    if (id >= 1000) { full('workspaces'); continue; }
    ids.add(id); remember(w, id);
    draft.workspaces.push({ id, name, ...(w.own === true ? { own: true } : {}) }); n.more++; summary.new++;
  }
  // Legacy readers ignore workspacePins rather than opening those links in Main.
  const pins = draft.pinnedTabs, pinKey = t => json([t.ws || 0, t.url]);
  const seenPins = new Map(pins.map(t => [pinKey(t), t])), rejectedPins = new Set();
  for (const [from, scoped] of [[data.pinnedTabs, false], [data.workspacePins, true]]) {
    for (const t of Array.isArray(from) ? from : []) {
      if (!t || !okUrl(t.url)) { summary.invalid++; continue; }
      const isolated = scoped || (t.ws !== undefined && t.ws !== 0);
      const ws = isolated ? mapped.get(t.ws) : 0;
      if (isolated && !ws) { skipped.pinnedTabs++; summary.invalid++; continue; }
      const clean = { url: t.url, title: String(t.title || '').slice(0, 140), ...(ws ? { ws } : {}) };
      const key = pinKey(clean);
      if (seenPins.has(key)) { existing(seenPins.get(key).title === clean.title); continue; }
      if (pins.length >= 20) { fullOnce('pinnedTabs', rejectedPins, key); continue; }
      seenPins.set(key, clean); pins.push(clean); n.more++; summary.new++;
    }
  }
  // A name you already use keeps your own tabs
  for (const set of Array.isArray(data.savedTabs) ? data.savedTabs : []) {
    const clean = cleanSet(set);
    if (!clean) { skipped.savedTabs++; summary.invalid++; continue; }
    const old = draft.savedTabs.find(s => sameName(s.name, clean.name));
    if (old) { existing(old.name === clean.name && isDeepStrictEqual(old.tabs, clean.tabs)); continue; }
    if (draft.savedTabs.length >= MOST) { full('savedTabs'); continue; }
    draft.savedTabs.push(clean); n.more++; summary.new++;
  }
  return { added: n, skipped, summary };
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
    // Reopen the finished file before publication, and the published path before
    // acknowledging it. Compare the encrypted bytes, without another KDF.
    if (!readBackup(tmp).equals(bytes)) throw failure('format');
    replaceFile(tmp, file);
    if (!readBackup(file).equals(bytes)) throw failure('format');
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
  if (!ctx.fromUI(e) || !current(ctx.unlocked)) return { ok: false, error: 'Not available.' };
  const auth = ctx.readAuth();
  if (!auth || !matches(auth, String(password || ''))) return { ok: false, error: 'That isn\u2019t your Sultan password.' };
  const session = ctx.unlocked, file = await pickFile(true);
  if (!file) return { ok: false, cancelled: true };
  if (!current(session)) return { ok: false, error: 'Not available.' }; // locked meanwhile: there is nothing to save, and an older backup must stay
  try {
    writeBackup(file, sealBackup(String(password), { app: 'Sultan', version: 1, created: Date.now(), favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater, videoPrefs: ctx.videoPrefs, ownRules: ctx.ownRules, ownLists: filterLists.addresses(ctx.settings.filterLists), autofill: ctx.autofillData, sidePanels: ctx.sidePanels, pinnedTabs: ctx.pinnedTabs.filter(t => t.ws === undefined || t.ws === 0), workspacePins: ctx.pinnedTabs.filter(t => t.ws !== undefined && t.ws !== 0), workspaces: ctx.workspaceList, savedTabs: ctx.savedTabs }));
  } catch (err) { return { ok: false, error: err.message === 'backup-size' ? TOO_LARGE : replaceFile.saveError(err, 'The backup couldn\u2019t be saved there. Try another folder.', true) }; }
  // A verified, published backup is successful even if the local reminder
  // cannot be saved (for example, the profile disk is full).
  let statusSaved = true;
  try { recordBackupStatus(); } catch { statusSaved = false; }
  return { ok: true, statusSaved, counts: { favorites: ctx.favorites.filter(f => f.url).length, logins: ctx.logins.length, watchLater: ctx.watchLater.length } };
});
ipcMain.handle('backup:import', async (e, password) => {
  if (!ctx.fromUI(e) || !current(ctx.unlocked)) return { ok: false, error: 'Not available.' };
  const session = ctx.unlocked, file = await pickFile(false);
  if (!file) return { ok: false, cancelled: true };
  if (!current(session)) return { ok: false, error: 'Not available.' };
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
    const { added, skipped, summary } = mergeBackup(data, draft);
    saveState(draft, session);
    try { if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('later-changed', ctx.watchLater); } catch { /* saved; window closed */ }
    const skippedCount = Object.values(skipped).reduce((a,b) => a+b, 0);
    return { ok: true, added, skipped, skippedCount, summary, favorites: ctx.favorites, panels: ctx.sidePanels, pinned: ctx.pinnedTabs, workspaces: ctx.workspaceList };
  } catch (err) { return { ok: false, error: err.message === 'Not available.' ? err.message : replaceFile.saveError(err, 'Could not save') }; }
});

/* extension-host.js: Chrome extensions (off by default) */
const { startExtensions } = require('./extension-host')(ctx);

/* folder-sync.js: sync between PCs, through a folder you choose */
const { syncSoon, syncNow } = require('./folder-sync')(ctx, { LIMIT, failure, current, json, equal, capture, mergeLists, saveState });

return { startExtensions, syncSoon, syncNow };
};

