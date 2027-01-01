// Sync between your PCs, through a folder you choose.
// main.js shares its state and helpers through ctx; backup-sync.js shares how the saved things are read and stored.
const { ipcMain, dialog } = require('electron');
const path = require('path');
const replaceFile = require('./replace-file');
const fs = require('fs');
const crypto = require('crypto');
const { base32Encode, normalizeRecoveryKey } = require('./password');

module.exports = (ctx, { LIMIT, failure, current, json, equal, capture, mergeLists, saveState }) => {
const sync = require('./sync.js');
// Cloud clients can append a copy/conflict suffix after the extension.
// Only these bounded forms are accepted; staged .tmp files stay excluded.
// Cloud clients also append a bounded "conflicted copy" suffix after
// the extension; those snapshots are legitimate peers, not stages.
const SYNC_FILE = /\.sultansync(?: \(\d{1,6}\)|-[\w-]{1,64} conflict| \((?:conflicted copy|conflict copy)(?: [\w-]{1,64})?\))?$/i;
let syncTimer = null;
let syncRunning = false;
let syncNote = null; // in-memory last result, scoped to this PC's sync enrollment
let syncScope = null; // never reuse a read cache after changing session or folder
let syncSeen = new Map(); // file name -> content hash of the successfully applied file
let syncWritten = '';
let syncWrittenHash = '';
const syncReady = () => current(ctx.unlocked) && !!ctx.syncData;
const noteFor = (s) => (syncNote && syncNote.id === s.id && syncNote.folder === s.folder
  ? { at: syncNote.at, error: syncNote.error } : { at: 0, error: '' });
const recordSync = (s, error) => {
  syncNote = { id: s.id, folder: s.folder, at: error ? noteFor(s).at : Date.now(), error };
};
const syncStatus = () => (syncReady() ? { on: true, folder: ctx.syncData.folder, ...noteFor(ctx.syncData), deferred: (ctx.syncData.deferred || []).length } : { on: false });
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
    const lists = { ...mergeLists(before), savedTabs: before.savedTabs };
    const localState = sync.stamp(prior, lists, Date.now());
    const state = sync.mergePeers(localState, peers, joining);
    const got = sync.apply(state, lists);
    const next = { ...s, state, deferred: got.deferred };
    const draft = { ...before, favorites: got.favorites, logins: got.logins, watchLater: got.watchLater,
      ownRules: got.ownRules, ownLists: got.ownLists, savedTabs: got.savedTabs, syncData: next };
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
    recordSync(s, refused ? 'The sync folder can\u2019t be reached right now. Sultan tries again every minute.' : '');
    return { ok: true, status: syncStatus() };
  } catch (err) {
    const fallback = ['Not available.', 'Could not save'].includes(err.message)
      ? err.message : 'The sync folder can’t be reached right now. Sultan tries again every minute.';
    const error = replaceFile.saveError(err, fallback, !err.storageLocal);
    recordSync(s, error);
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
  syncSeen = new Map(); syncWritten = ''; syncWrittenHash = ''; syncScope = null; syncNote = null;
  return syncNow({ folder, code: typed || base32Encode(crypto.randomBytes(20)), id: crypto.randomBytes(8).toString('hex'), state: {} }, !!typed);
});
ipcMain.handle('sync:status', (e) => (ctx.fromUI(e) ? syncStatus() : { on: false }));
ipcMain.handle('sync:code', (e) => (ctx.fromUI(e) && syncReady() ? ctx.syncData.code.match(/.{4}/g).join('-') : ''));
ipcMain.handle('sync:stop', async (e) => {
  if (!ctx.fromUI(e) || !syncReady()) return { ok: false, error: 'Not available.' };
  const file = syncOwnFile(ctx.syncData);
  try { saveState({ ...capture(), syncData: null }, ctx.unlocked); }
  catch (err) { return { ok: false, error: replaceFile.saveError(err, err.message) }; }
  try { await fs.promises.rm(file, { force: true }); }
  catch { /* the folder is gone: so is the file, for this PC */ return { ok: true }; }
  return { ok: true };
});

return { syncSoon, syncNow };
};
