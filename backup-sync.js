// Encrypted backups, Chrome extensions, and sync between PCs.
// main.js shares its state and helpers through ctx.
const { app, BrowserWindow, ipcMain, session, dialog } = require('electron');
const path = require('path');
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
function mergeBackup(data) {
  const n = { favorites: 0, logins: 0, watchLater: 0 };
  const okUrl = (u) => typeof u === 'string' && ctx.isWebUrl(u);
  if (Array.isArray(data.favorites)) {
    const restored = bookmarks.merge(ctx.favorites, bookmarks.tree(data.favorites.filter(Boolean)));
    ctx.favorites = restored.items;
    n.favorites = restored.added;
  }
  for (const l of Array.isArray(data.logins) ? data.logins : []) {
    if (!l || typeof l.origin !== 'string' || !/^https?:\/\//.test(l.origin) || typeof l.password !== 'string') continue;
    const username = String(l.username || '');
    if (ctx.logins.some((x) => x.origin === l.origin && x.username === username)) continue;
    ctx.logins.push({ origin: l.origin, username, password: l.password, updated: Number(l.updated) || Date.now() }); n.logins++;
  }
  for (const w of Array.isArray(data.watchLater) ? data.watchLater : []) {
    if (!w || !okUrl(w.url) || ctx.watchLater.some((x) => x.url === w.url)) continue;
    ctx.watchLater.push({ title: String(w.title || w.url).slice(0, 140), url: w.url, added: Number(w.added) || Date.now() }); n.watchLater++;
  }
  ctx.watchLater = ctx.watchLater.slice(0, 500);
  if (data.videoPrefs && typeof data.videoPrefs === 'object') {
    for (const [k, v] of Object.entries(data.videoPrefs)) if (!ctx.videoPrefs[k] && v && typeof v === 'object') ctx.videoPrefs[k] = v;
  }
  const lists = filterLists.addresses(ctx.settings.filterLists), had = ctx.ownRules.length + lists.length;
  ctx.takeFilters([...ctx.ownRules, ...(Array.isArray(data.ownRules) ? data.ownRules : [])], [...lists, ...(Array.isArray(data.ownLists) ? data.ownLists : [])]);
  n.rules = ctx.ownRules.length + ctx.settings.filterLists.length - had;
  n.more = 0;
  const af = data.autofill && typeof data.autofill === 'object' ? data.autofill : {};
  const same = (kind, a, b) => (kind === 'card' ? a.number === b.number : ctx.AF_ADDRESS.every((k) => (a[k] || '') === (b[k] || '')));
  for (const [kind, key] of [['address', 'addresses'], ['card', 'cards']]) {
    for (const rec of Array.isArray(af[key]) ? af[key] : []) {
      const clean = ctx.cleanAutofill(kind, rec), list = ctx.autofillData[key];
      if (!clean || list.length >= 30 || list.some((x) => same(kind, x, clean))) continue;
      if (list.some((x) => x.id === clean.id)) clean.id = crypto.randomBytes(6).toString('hex');
      list.push(clean); n.more++;
    }
  }
  const addSites = (list, from, max, chars) => {
    for (const t of Array.isArray(from) ? from : []) {
      if (!t || !okUrl(t.url) || list.length >= max || list.some((x) => x.url === t.url)) continue;
      list.push({ url: t.url, title: String(t.title || '').slice(0, chars) }); n.more++;
    }
  };
  addSites(ctx.sidePanels, data.sidePanels, 8, 80);
  addSites(ctx.pinnedTabs, data.pinnedTabs, 20, 140);
  for (const w of Array.isArray(data.workspaces) ? data.workspaces : []) {
    const name = w && typeof w.name === 'string' ? w.name.slice(0, 30) : '';
    if (!name || ctx.workspaceList.length >= 7 || ctx.workspaceList.some((x) => x.name === name)) continue;
    ctx.workspaceList.push({ id: Math.max(0, ...ctx.workspaceList.map((x) => x.id)) + 1, name }); n.more++;
  }
  return n;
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
    ctx.writeFileSafe(file, sealBackup(String(password), { app: 'Sultan', version: 1, created: Date.now(), favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater, videoPrefs: ctx.videoPrefs, ownRules: ctx.ownRules, ownLists: filterLists.addresses(ctx.settings.filterLists), autofill: ctx.autofillData, sidePanels: ctx.sidePanels, pinnedTabs: ctx.pinnedTabs, workspaces: ctx.workspaceList }));
  } catch { return { ok: false, error: 'The backup couldn\u2019t be saved there. Try another folder.' }; }
  return { ok: true, counts: { favorites: ctx.favorites.filter(f => f.url).length, logins: ctx.logins.length, watchLater: ctx.watchLater.length } };
});
ipcMain.handle('backup:import', async (e, password) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return { ok: false, error: 'Not available.' };
  const session = ctx.unlocked, file = await pickFile(false);
  if (!file) return { ok: false, cancelled: true };
  if (!session || ctx.unlocked !== session) return { ok: false, error: 'Not available.' };
  let raw;
  try { raw = fs.readFileSync(file); } catch { return { ok: false, error: 'That file couldn\u2019t be opened.' }; }
  if (raw.length > 50 * 1024 * 1024) return { ok: false, error: 'That isn\u2019t a Sultan backup.' };
  let data;
  try { data = openBackup(String(password || ''), raw); } catch (err) {
    return { ok: false, error: err.message === 'format' ? 'That isn\u2019t a Sultan backup.' : 'Wrong password for this backup.' };
  }
  const added = mergeBackup(data || {});
  ctx.saveVault();
  if (ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('later-changed', ctx.watchLater);
  return { ok: true, added, favorites: ctx.favorites, panels: ctx.sidePanels, pinned: ctx.pinnedTabs, workspaces: ctx.workspaceList };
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
let syncSeen = new Map(); // file name -> size and time when last read
let syncWritten = '';
const syncReady = () => ctx.mode === 'real' && !!ctx.vaultKey && !ctx.vaultBroken && !!ctx.syncData;
const syncStatus = () => (syncReady() ? { on: true, folder: ctx.syncData.folder, ...syncNote } : { on: false });
const syncOwnFile = (s) => path.join(s.folder, 'sultan-' + s.id + '.sultansync');
function syncSoon(ms = 3000) {
  if (syncTimer || !syncReady()) return;
  syncTimer = setTimeout(() => { syncTimer = null; syncNow(); }, ms);
}
setInterval(() => syncSoon(0), 60 * 1000);
async function syncRead(folder, code, own, seen) {
  const peers = [];
  let refused = 0;
  for (const name of (await fs.promises.readdir(folder)).filter((n) => SYNC_FILE.test(n) && n !== own)) {
    const file = path.join(folder, name);
    try {
      const st = await fs.promises.stat(file);
      const mark = st.size + ':' + st.mtimeMs;
      if (seen.get(name) === mark || st.size > 50 * 1024 * 1024) continue;
      peers.push(sync.open(code, await fs.promises.readFile(file)));
      seen.set(name, mark);
    } catch { refused++; } // still being copied by the cloud app, or from another sync: tried again next time
  }
  return { peers, refused };
}
async function syncNow() {
  if (syncRunning || !syncReady()) return;
  syncRunning = true;
  const s = ctx.syncData;
  try {
    const seen = new Map(syncSeen);
    const { peers } = await syncRead(s.folder, s.code, path.basename(syncOwnFile(s)), seen);
    if (ctx.syncData !== s || !syncReady()) return; // locked or switched off meanwhile
    const joining = !Object.keys(s.state).length;
    const before = JSON.stringify(s.state);
    const ownLists = filterLists.addresses(ctx.settings.filterLists);
    s.state = sync.stamp(s.state, { favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater, ownRules: ctx.ownRules, ownLists }, Date.now());
    const mine = JSON.stringify(s.state);
    for (const peer of peers) s.state = sync.merge(s.state, peer, joining);
    const after = JSON.stringify(s.state);
    if (after !== mine) {
      const got = sync.apply(s.state, { favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater, ownRules: ctx.ownRules, ownLists });
      ({ favorites: ctx.favorites, logins: ctx.logins, watchLater: ctx.watchLater } = got);
      if (JSON.stringify([got.ownRules, got.ownLists]) !== JSON.stringify([ctx.ownRules, ownLists])) ctx.takeFilters(got.ownRules, got.ownLists);
      if (ctx.mainWin && !ctx.mainWin.isDestroyed()) {
        ctx.mainWin.webContents.send('favorites-changed', ctx.favorites);
        ctx.mainWin.webContents.send('later-changed', ctx.watchLater);
      }
    }
    if (after !== before) ctx.saveVault();
    syncSeen = seen;
    const file = syncOwnFile(s);
    if (after !== syncWritten || !fs.existsSync(file)) {
      await fs.promises.writeFile(file + '.tmp', sync.seal(s.code, s.state));
      if (ctx.syncData !== s) { await fs.promises.rm(file + '.tmp', { force: true }); return; }
      await fs.promises.rename(file + '.tmp', file);
      syncWritten = after;
    }
    syncNote = { at: Date.now(), error: '' };
  } catch {
    syncNote = { ...syncNote, error: 'The sync folder can\u2019t be reached right now. Sultan tries again every minute.' };
  } finally { syncRunning = false; }
}
ipcMain.handle('sync:start', async (e, code) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey || ctx.vaultBroken || ctx.syncData) return { ok: false, error: 'Not available.' };
  const typed = normalizeRecoveryKey(code);
  if (code !== undefined && typed.length !== 32) return { ok: false, error: 'A sync code is 32 letters and numbers. Check you typed all of it.' };
  const key = ctx.vaultKey;
  let folder = process.env.SULTAN_DIALOG_PATH;
  if (!folder) {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: ctx.T('Choose your sync folder'), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return { ok: false, cancelled: true };
    folder = r.filePaths[0];
  }
  try {
    const { peers, refused } = await syncRead(folder, typed, '', new Map());
    if (!typed && refused) return { ok: false, error: 'This folder already has a Sultan sync. Enter the code from your other PC.' };
    if (typed && !peers.length) return { ok: false, error: 'No sync with this code was found in that folder. Check the code, or wait until your cloud app has copied the files.' };
  } catch { return { ok: false, error: 'That folder can\u2019t be opened.' }; }
  if (ctx.vaultKey !== key || ctx.syncData) return { ok: false, error: 'Not available.' };
  ctx.syncData = { folder, code: typed || base32Encode(crypto.randomBytes(20)), id: crypto.randomBytes(8).toString('hex'), state: {} };
  syncSeen = new Map(); syncWritten = ''; syncNote = { at: 0, error: '' };
  await syncNow();
  return { ok: true, status: syncStatus() };
});
ipcMain.handle('sync:status', (e) => (ctx.fromUI(e) ? syncStatus() : { on: false }));
ipcMain.handle('sync:code', (e) => (ctx.fromUI(e) && syncReady() ? ctx.syncData.code.match(/.{4}/g).join('-') : ''));
ipcMain.handle('sync:stop', async (e) => {
  if (!ctx.fromUI(e) || !syncReady()) return;
  const file = syncOwnFile(ctx.syncData);
  ctx.syncData = null;
  ctx.saveVault();
  await fs.promises.rm(file, { force: true }).catch(() => {});
});

return { startExtensions, syncSoon };
};
