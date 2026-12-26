// Encrypted backups, Chrome extensions, and sync between PCs.
// main.js shares its state and helpers through ctx.
const { app, BrowserWindow, ipcMain, session, dialog } = require('electron');
const path = require('path');
const replaceFile = require('./replace-file');
const fs = require('fs');
const crypto = require('crypto');
const filterLists = require('./filter-lists');
const { matches, base32Encode, normalizeRecoveryKey, sealBackup, openBackup } = require('./password');
const bookmarks = require('./bookmarks.js');

module.exports = (ctx) => {
/* ---- encrypted backup ---- */
// One file holding favorites, logins, Watch later, remembered video settings, your own ad-block rules and lists,
// addresses and cards, workspaces, pinned tabs and sidebar sites, encrypted
// with your Sultan password (AES-256-GCM, key from scrypt). Nothing else (no history, no settings).
// Merges a backup into what you have: nothing you already saved is overwritten
const LIMIT = 50 * 1024 * 1024;
const failure = (message) => new Error(message);
const current = (session) => !!session && ctx.unlocked === session && ctx.mode === 'real' && !!ctx.vaultKey && !ctx.vaultBroken;
const json = JSON.stringify;
const equal = (a, b) => json(a) === json(b);
const capture = () => ({
  favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater,
  ownRules: ctx.ownRules, ownLists: ctx.settings.filterLists,
  videoPrefs: { ...ctx.videoPrefs }, autofill: { ...ctx.autofillData },
  sidePanels: [...ctx.sidePanels], pinnedTabs: [...ctx.pinnedTabs], workspaces: [...ctx.workspaceList], syncData: ctx.syncData,
});
const mergeLists = (state) => ({ favorites: state.favorites, logins: state.logins, watchLater: state.watchLater,
  ownRules: state.ownRules, ownLists: filterLists.addresses(state.ownLists), deferred: state.syncData?.deferred || [] });
function useState(data) {
  for (const key of ['favorites', 'logins', 'watchLater', 'ownRules', 'syncData']) ctx[key] = data[key];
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
  const skipped = { watchLater: 0, rules: 0, lists: 0, addresses: 0, cards: 0, sidePanels: 0, pinnedTabs: 0, workspaces: 0 };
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
  return { added: n, skipped };
}
function readBackup(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > LIMIT) throw failure('format');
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
    writeBackup(file, sealBackup(String(password), { app: 'Sultan', version: 1, created: Date.now(), favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater, videoPrefs: ctx.videoPrefs, ownRules: ctx.ownRules, ownLists: filterLists.addresses(ctx.settings.filterLists), autofill: ctx.autofillData, sidePanels: ctx.sidePanels, pinnedTabs: ctx.pinnedTabs, workspaces: ctx.workspaceList }));
  } catch { return { ok: false, error: 'The backup couldn\u2019t be saved there. Try another folder.' }; }
  return { ok: true, counts: { favorites: ctx.favorites.filter(f => f.url).length, logins: ctx.logins.length, watchLater: ctx.watchLater.length } };
});
ipcMain.handle('backup:import', async (e, password) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return { ok: false, error: 'Not available.' };
  const session = ctx.unlocked, file = await pickFile(false);
  if (!file) return { ok: false, cancelled: true };
  if (!session || ctx.unlocked !== session) return { ok: false, error: 'Not available.' };
  let raw;
  try { raw = readBackup(file); }
  catch (err) { return { ok: false, error: err.message === 'format' ? 'That isn’t a Sultan backup.' : 'That file couldn’t be opened.' }; }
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

/* ---- Chrome extensions (off by default) ---- */
function startExtensions() {
  const createExtensions = require('./extensions.js');
  const partition = 'persist:sultan-extensions';
  const host = createExtensions({ app, ipcMain, BrowserWindow, dialog, partition, session: () => session.fromPartition(ctx.PARTITION), win: () => ctx.mainWin, real: () => ctx.mode === 'real' && !!ctx.vaultKey, T: ctx.T, notify: ctx.notify, icon: ctx.iconNow,
    openTab: (url, focus) => { if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send(focus ? 'open-tab' : 'open-tab-behind', url); },
    adopt: (w) => { ctx.signInWins.add(w); w.once('closed', () => ctx.signInWins.delete(w)); },
    protect: (w) => { try { w.setContentProtection(!!ctx.settings.captureProtection); w.removeMenu(); w.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); } catch { /* closing */ } },
    sameSite: ctx.sameSite, isInternal: (url) => !/^(https?|chrome-extension):/.test(url) });
  host.cleanDisk(); // also after they were switched off
  if (!ctx.settings.extensions) return;
  ctx.PARTITION = partition;
  ctx.extensions = host;
}
const extensionsOpen = (e) => !!ctx.extensions && ctx.fromUI(e) && ctx.mode === 'real' && !!ctx.vaultKey;
ipcMain.handle('ext:list', (e) => (extensionsOpen(e) ? ctx.extensions.overview() : []));
ipcMain.handle('ext:install', (e) => (extensionsOpen(e) ? ctx.extensions.install() : { ok: false, error: 'Not available.' }));
ipcMain.handle('ext:set', (e, dir, action) => (extensionsOpen(e) ? ctx.extensions.set(String(dir), action) : []));
ipcMain.handle('ext:buttons', (e) => (extensionsOpen(e) ? ctx.extensions.buttons() : []));
ipcMain.on('ext:press', (e, id, at) => { if (extensionsOpen(e)) ctx.extensions.press(String(id), at && { right: Number(at.right) || 0, bottom: Number(at.bottom) || 0 }); });
ipcMain.on('ext:active', (e, wcId) => { if (extensionsOpen(e) && Number.isInteger(wcId)) ctx.extensions.activated(wcId); });

/* ---- sync between PCs, through a folder you choose ---- */
const sync = require('./sync.js');
const SYNC_FILE = /\.sultansync$/;
let syncTimer = null;
let syncRunning = false;
let syncNote = { at: 0, error: '' };
let syncScope = null; // never reuse a read cache after changing session or folder
let syncSeen = new Map(); // file name -> content hash of the successfully applied file
let syncWritten = '';
let syncWrittenHash = '';
const syncReady = () => current(ctx.unlocked) && !!ctx.syncData;
const syncStatus = () => (syncReady() ? { on: true, folder: ctx.syncData.folder, ...syncNote, deferred: (ctx.syncData.deferred || []).length } : { on: false });
const syncOwnFile = (s) => path.join(s.folder, 'sultan-' + s.id + '.sultansync');
function syncSoon(ms = 3000) {
  if (syncTimer || !syncReady()) return;
  syncTimer = setTimeout(() => { syncTimer = null; syncNow(); }, ms);
  syncTimer.unref?.();
}
setInterval(() => syncSoon(0), 60 * 1000).unref?.();
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
async function readSyncFile(file) {
  const fd = await fs.promises.open(file, 'r');
  try {
    const stat = await fd.stat();
    if (!stat.isFile() || stat.size > LIMIT) throw failure('format');
    const data = Buffer.alloc(stat.size);
    for (let at = 0; at < data.length;) {
      const { bytesRead } = await fd.read(data, at, data.length - at, at);
      if (!bytesRead) throw failure('format');
      at += bytesRead;
    }
    const after = await fd.stat();
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) throw failure('format');
    return data;
  } finally { await fd.close(); }
}
async function syncRead(folder, code, own, seen) {
  const peers = [];
  let refused = 0;
  const names = (await fs.promises.readdir(folder)).filter((n) => SYNC_FILE.test(n) && n !== own);
  const present = new Set(names);
  for (const name of seen.keys()) if (!present.has(name)) seen.delete(name);
  for (const name of names) {
    try {
      const bytes = await readSyncFile(path.join(folder, name));
      const mark = digest(bytes);
      if (seen.get(name) === mark) continue;
      const data = sync.open(code, bytes);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw failure('format');
      peers.push(data); seen.set(name, mark);
    } catch { refused++; } // incomplete copies are retried; never mark them as read
  }
  return { peers, refused };
}
async function stageSync(file, code, state) {
  const bytes = sync.seal(code, state);
  if (bytes.length > LIMIT) throw failure('Could not save');
  const tmp = file + '.' + crypto.randomBytes(16).toString('hex') + '.tmp';
  const fd = await fs.promises.open(tmp, 'wx', 0o600);
  try {
    try { await fd.writeFile(bytes); await fd.sync(); } finally { await fd.close(); }
    return { tmp, hash: digest(bytes) };
  } catch (err) {
    await fs.promises.unlink(tmp).catch(() => {});
    throw err;
  }
}
function notifySync() {
  try {
    if (ctx.mainWin && !ctx.mainWin.isDestroyed()) {
      ctx.mainWin.webContents.send('favorites-changed', ctx.favorites);
      ctx.mainWin.webContents.send('later-changed', ctx.watchLater);
    }
  } catch { /* the saved state is independent of the window */ }
}
async function syncNow(starting = null, joiningExisting = false) {
  if (syncRunning || (!starting && !syncReady())) return { ok: false, error: 'Not available.' };
  const token = ctx.unlocked, old = ctx.syncData, s = starting || old;
  if (!s || !current(token) || (starting && old)) return { ok: false, error: 'Not available.' };
  const stillCurrent = () => current(token) && ctx.syncData === old;
  syncRunning = true;
  let stage, persisted = false;
  try {
    const sameScope = !starting && syncScope?.token === token && syncScope.id === s.id && syncScope.folder === s.folder;
    const seen = new Map(sameScope ? syncSeen : []);
    const file = syncOwnFile(s);
    const { peers, refused } = await syncRead(s.folder, s.code, path.basename(file), seen);
    if (!stillCurrent()) return { ok: false, error: 'Not available.' };
    if (starting && !joiningExisting && (peers.length || refused)) return { ok: false, error: 'This folder already has a Sultan sync. Enter the code from your other PC.' };
    if (starting && joiningExisting && !peers.length) return { ok: false, error: 'No sync with this code was found in that folder. Check the code, or wait until your cloud app has copied the files.' };

    // Compute the entire draft without changing a live list. If the person
    // edits anything while the cloud write is staged, retry from fresh state.
    const before = capture(), fingerprint = json(before);
    const prior = s.state && typeof s.state === 'object' && !Array.isArray(s.state) ? s.state : {};
    const joining = !Object.keys(prior).length;
    let state = sync.stamp(prior, mergeLists(before), Date.now());
    for (const peer of peers) state = sync.merge(state, peer, joining);
    const got = sync.apply(state, mergeLists(before));
    const next = { ...s, state, deferred: got.deferred };
    const draft = { ...before, favorites: got.favorites, logins: got.logins, watchLater: got.watchLater,
      ownRules: got.ownRules, ownLists: got.ownLists, syncData: next };
    const after = json(state);

    let ownIntact = false;
    if (sameScope && after === syncWritten && syncWrittenHash) {
      try { ownIntact = digest(await readSyncFile(file)) === syncWrittenHash; } catch { /* replace our missing or incomplete copy */ }
    }
    if (!ownIntact) stage = await stageSync(file, s.code, state);
    if (!stillCurrent()) return { ok: false, error: 'Not available.' };
    if (json(capture()) !== fingerprint) throw failure('Changes were made during sync. Sultan tries again every minute.');
    const changed = !equal(draft, before);
    if (changed) saveState(draft, token);
    persisted = true;
    const committed = changed ? next : old;
    if (!current(token) || ctx.syncData !== committed) return { ok: false, error: 'Not available.' };
    syncScope = { token, id: s.id, folder: s.folder };
    syncSeen = seen;
    if (changed) notifySync();
    if (stage) {
      // The final rename is synchronous after the session check. A failed
      // publication does not undo the complete encrypted local commit; retry.
      replaceFile(stage.tmp, file);
      syncWrittenHash = stage.hash;
      stage = null;
    }
    syncWritten = after;
    syncNote = { at: Date.now(), error: refused ? 'The sync folder can\u2019t be reached right now. Sultan tries again every minute.' : '' };
    return { ok: true, status: syncStatus() };
  } catch (err) {
    const error = ['Not available.', 'Could not save'].includes(err.message)
      ? err.message : 'The sync folder can’t be reached right now. Sultan tries again every minute.';
    syncNote = { ...syncNote, error };
    // A fully saved local start remains enabled even if publishing fails.
    return starting && persisted ? { ok: true, status: syncStatus() } : { ok: false, error };
  } finally {
    if (stage) await fs.promises.unlink(stage.tmp).catch(() => {});
    syncRunning = false;
  }
}
ipcMain.handle('sync:start', async (e, code) => {
  if (!ctx.fromUI(e) || !current(ctx.unlocked) || ctx.syncData || syncRunning) return { ok: false, error: 'Not available.' };
  const typed = normalizeRecoveryKey(code);
  if (code !== undefined && typed.length !== 32) return { ok: false, error: 'A sync code is 32 letters and numbers. Check you typed all of it.' };
  const token = ctx.unlocked;
  let folder = process.env.SULTAN_DIALOG_PATH;
  if (!folder) {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: ctx.T('Choose your sync folder'), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return { ok: false, cancelled: true };
    folder = r.filePaths[0];
  }
  if (!current(token) || ctx.syncData) return { ok: false, error: 'Not available.' };
  syncSeen = new Map(); syncWritten = ''; syncWrittenHash = ''; syncScope = null; syncNote = { at: 0, error: '' };
  return syncNow({ folder, code: typed || base32Encode(crypto.randomBytes(20)), id: crypto.randomBytes(8).toString('hex'), state: {} }, !!typed);
});
ipcMain.handle('sync:status', (e) => (ctx.fromUI(e) ? syncStatus() : { on: false }));
ipcMain.handle('sync:code', (e) => (ctx.fromUI(e) && syncReady() ? ctx.syncData.code.match(/.{4}/g).join('-') : ''));
ipcMain.handle('sync:stop', async (e) => {
  if (!ctx.fromUI(e) || !syncReady()) return { ok: false, error: 'Not available.' };
  const file = syncOwnFile(ctx.syncData);
  try { saveState({ ...capture(), syncData: null }, ctx.unlocked); }
  catch (err) { return { ok: false, error: err.message }; }
  try { await fs.promises.rm(file, { force: true }); }
  catch { /* the folder is gone: so is the file, for this PC */ return { ok: true }; }
  return { ok: true };
});

return { startExtensions, syncSoon, syncNow };
};
