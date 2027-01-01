// Importing bookmarks, and the saved logins.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, session, webContents, dialog, clipboard } = require('electron');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { MIN_PASSWORD, matches, passwordRecord } = require('./password');
const { readLoginCsvFile } = require('./login-import');
const replaceFile = require('./replace-file');
const { inspect, identity, same } = require('./unfinished');
const { saveError } = require('./replace-file');

module.exports = (ctx) => {
/* ---- import bookmarks from another browser ---- */
// Reads Chrome / Edge / Brave / Opera GX bookmark files (JSON) and exported bookmark pages (HTML)
function bookmarkSources() {
  const roam = process.env.APPDATA || app.getPath('appData');
  const local = process.env.LOCALAPPDATA || path.join(path.dirname(roam), 'Local');
  return [
    ['Opera GX', path.join(roam, 'Opera Software', 'Opera GX Stable', 'Bookmarks')],
    ['Opera', path.join(roam, 'Opera Software', 'Opera Stable', 'Bookmarks')],
    ['Chrome', path.join(local, 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks')],
    ['Edge', path.join(local, 'Microsoft', 'Edge', 'User Data', 'Default', 'Bookmarks')],
    ['Brave', path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Bookmarks')],
  ].filter(([, f]) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
}
const bookmarks = require('./bookmarks.js');
const canManageBookmarks = e => ctx.fromUI(e) && ctx.mode === 'real' && !!ctx.vaultKey && !ctx.vaultBroken;
// The caller builds an immutable list; a failed write must never make it current.
function keepList(key, next) {
  if (ctx.mode === 'real' && (!ctx.vaultKey || ctx.vaultBroken)) throw Error(ctx.T('Could not save'));
  const previous = ctx[key];
  ctx[key] = next;
  try { ctx.saveVault(); } catch (e) { ctx[key] = previous; throw e; }
}
function storeBookmarks(next) {
  try { keepList('favorites', next); }
  catch (err) { return { error: ctx.T(saveError(err, 'Could not save')) }; }
  return { ok: true, favorites: ctx.favorites };
}
ipcMain.handle('bookmarks:change', (e, action) => {
  if (!canManageBookmarks(e) || !action) return { error: ctx.T('Not available.') };
  const next = bookmarks.change(ctx.favorites, action);
  return next ? storeBookmarks(next) : { error: ctx.T('Could not save') };
});
ipcMain.handle('bookmarks:export', async (e) => {
  if (!canManageBookmarks(e)) return { error: ctx.T('Not available.') };
  const session = ctx.unlocked;
  try {
    const result = await dialog.showSaveDialog(ctx.mainWin, {
      title: ctx.T('Export bookmarks'), defaultPath: 'bookmarks.html',
      filters: [{ name: ctx.T('Bookmarks'), extensions: ['html', 'htm'] }],
    });
    if (result.canceled || !result.filePath || !canManageBookmarks(e) || ctx.unlocked !== session) return { cancelled: true };
    if (!/\.html?$/i.test(result.filePath)) return { error: ctx.T('Could not save') };
    const bytes = bookmarks.html(ctx.favorites, ctx.T('Bookmarks'));
    // Keep the previous export until the complete new file has been flushed.
    const tmp = path.join(path.dirname(result.filePath), '.sultan-part-' + crypto.randomBytes(16).toString('hex'));
    const fd = await fs.promises.open(tmp, 'wx', 0o600);
    let id;
    const owned = () => { const stat = inspect(tmp); return !!stat && !!id && same(id, identity(stat)); };
    try {
      try {
        id = identity(await fd.stat({ bigint: true }));
        if (!owned()) throw Error('Could not save');
        if (!canManageBookmarks(e) || ctx.unlocked !== session) return { cancelled: true };
        ctx.unfinished.begin(tmp); // record the file before writing readable data
        await fd.writeFile(bytes, 'utf8');
        await fd.sync();
      } finally { await fd.close(); }
      if (!canManageBookmarks(e) || ctx.unlocked !== session) return { cancelled: true };
      if (!owned()) throw Error('Could not save');
      replaceFile(tmp, result.filePath);
      ctx.unfinished.end(tmp);
    } finally {
      try { if (owned()) { fs.unlinkSync(tmp); ctx.unfinished.end(tmp); } } catch { /* journal retries cleanup at next start */ }
    }
    return { ok: true };
  } catch (err) { return { error: ctx.T(saveError(err, 'Could not save', true)) }; }
});
ipcMain.handle('bookmarks:sources', (e) => (ctx.fromUI(e) && ctx.mode === 'real' ? bookmarkSources().map(([name]) => name) : []));
ipcMain.handle('bookmarks:import', async (e, from) => {
  if (!canManageBookmarks(e)) return { error: ctx.T('Not available.') };
  const session = ctx.unlocked;
  const current = () => canManageBookmarks(e) && ctx.unlocked === session;
  let file;
  if (from === 'file') {
    if (process.env.SULTAN_DIALOG_PATH) file = process.env.SULTAN_DIALOG_PATH;
    else {
      const r = await dialog.showOpenDialog(ctx.mainWin, { title: ctx.T('Import bookmarks'), properties: ['openFile'], filters: [{ name: ctx.T('Bookmarks'), extensions: ['html', 'htm', 'json', '*'] }] });
      if (r.canceled || !r.filePaths.length) return { cancelled: true };
      file = r.filePaths[0];
    }
  } else {
    const src = bookmarkSources().find(([name]) => name === from);
    if (!src) return { error: ctx.T('That file couldn’t be read.') };
    file = src[1];
  }
  try {
    if (!current()) return { cancelled: true };
    const stat = await fs.promises.stat(file);
    if (!stat.isFile() || stat.size > 64 * 1024 * 1024) return { error: ctx.T('That file couldn’t be read.') };
    const text = await fs.promises.readFile(file, 'utf8');
    if (!current()) return { cancelled: true };
    const result = bookmarks.merge(ctx.favorites, bookmarks.read(text), ctx.T('Imported'));
    const { summary, added, root } = result;
    if (!added && !summary.foldersAdded) return { ok: true, added, summary, favorites: ctx.favorites };
    return { ...storeBookmarks(result.items), added, summary, root };
  } catch (error) {
    if (error instanceof bookmarks.ImportError) {
      return { error: error.code === 'format' ? ctx.T("That isn't a bookmarks file.") : ctx.T('That file is damaged.') };
    }
    return { error: ctx.T('That file couldn’t be read.') };
  }
});

ipcMain.handle('vault:rename', (e, url, title) => {
  if (!ctx.fromUI(e)) return ctx.favorites;
  const clean = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const fav = ctx.favorites.find((f) => f.url && f.url === url);
  if (fav && clean) keepList('favorites', ctx.favorites.map(f => f === fav ? { ...f, title: clean } : f));
  return ctx.favorites;
});
// New order from dragging in the Favorites panel (the first 10 are the start page speed dials)
ipcMain.handle('vault:order', (e, urls) => {
  if (!ctx.fromUI(e) || !Array.isArray(urls)) return ctx.favorites;
  const rank = new Map(urls.map((u, i) => [u, i]));
  keepList('favorites', [...ctx.favorites].sort((a, b) => (rank.has(a.url) ? rank.get(a.url) : 1e6) - (rank.has(b.url) ? rank.get(b.url) : 1e6)));
  return ctx.favorites;
});

// Snapshot of a tab, used for the blurred "window lost focus" cover
ipcMain.handle('capture', async (e, id) => {
  if (!ctx.fromUI(e)) return null;
  try {
    const wc = webContents.fromId(id);
    if (!wc || wc.getType() !== 'webview') return null;
    const img = await wc.capturePage();
    return img.resize({ width: 480 }).toDataURL();
  } catch {
    return null;
  }
});

/* ---- saved logins (encrypted vault; only the browser window can ask for them) ---- */

// Sultan Control: live CPU / memory for the whole app and for each tab
ipcMain.handle('control:stats', (e) => {
  if (!ctx.fromUI(e)) return null;
  const metrics = app.getAppMetrics();
  const byPid = new Map(metrics.map((m) => [m.pid, m]));
  let cpu = 0;
  let memKB = 0;
  for (const m of metrics) { cpu += m.cpu.percentCPUUsage || 0; memKB += (m.memory && m.memory.workingSetSize) || 0; }
  const tabs = [];
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed() || wc.getType() !== 'webview') continue;
    const m = byPid.get(wc.getOSProcessId());
    tabs.push({ id: wc.id, memMB: m ? Math.round(m.memory.workingSetSize / 1024) : 0, cpu: m ? Math.round(m.cpu.percentCPUUsage * 10) / 10 : 0 });
  }
  return { cpu: Math.round(cpu * 10) / 10, memMB: Math.round(memKB / 1024), totalMemMB: Math.round(os.totalmem() / 1048576), cores: os.cpus().length, tabs };
});
// Right-click menu for a tab; resolves with the chosen action (or null)
const { savedGroup } = require('./tab-restore');
ipcMain.handle('tab-menu', (e, info) => new Promise((resolve) => {
  if (!ctx.fromUI(e) || !info) { resolve(null); return; }
  const pick = (action) => () => resolve(action);
  const groups = Array.isArray(info.groups) ? info.groups.filter(g => g && Number.isInteger(g.id) && typeof g.name === 'string') : [];
  ctx.buildMenu([
    { label: 'Reload', click: pick('reload') },
    { label: 'Duplicate tab', click: pick('duplicate') },
    { label: info.siteMuted ? 'Unmute site' : 'Mute site', enabled: !!info.isWeb,
      click: pick(info.siteMuted ? 'unmute-site' : 'mute-site') },
    { label: info.pinned ? 'Unpin tab' : 'Pin tab', enabled: !!(info.isWeb || info.pinned), click: pick('pin') },
    ...(!info.pinned ? [
      { label: 'Add to new group', click: pick('group-new') },
      ...(groups.length ? [{ label: 'Add to existing group', submenu: groups.map((g, i) => ({
        label: (i + 1) + '. ' + g.name.slice(0, 40).replace(/&/g, '&&'), click: pick('group-' + g.id),
      })) }] : []),
      ...(info.grouped ? [
        { label: 'Remove from group', click: pick('group-remove') },
        { label: 'Close group', enabled: !!info.canCloseGroup, click: pick('close-group') },
      ] : []),
    ] : []),
    info.split === 'in' ? { label: 'Exit split screen', click: pick('unsplit') } : { label: 'Split screen with this tab', enabled: !!info.canSplit, click: pick('split') },
    ...(info.island ? [info.island === 'collapsed' ? { label: 'Unfold tab island', click: pick('island-unfold') } : { label: 'Fold tab island into one tab', click: pick('island-fold') }] : []),
    { label: 'Put tab to sleep', enabled: !!info.canSleep, click: pick('sleep') },
    { label: 'Save to Watch later', enabled: !!info.isWeb, click: pick('later') },
    { label: 'Add to favorites', enabled: !!info.isWeb, click: pick('favorite') },
    { type: 'separator' },
    { label: 'Close tab', click: pick('close') },
    { label: 'Close other tabs', enabled: !!info.hasOthers, click: pick('close-others') },
    { label: 'Close duplicate tabs', enabled: !!info.hasDuplicates, click: pick('close-duplicates') },
    { label: 'Close tabs to the left', enabled: !!info.hasLeft, click: pick('close-left') },
    { label: 'Close tabs to the right', enabled: !!info.hasRight, click: pick('close-right') },
  ]).popup({ window: ctx.mainWin, callback: () => resolve(null) });
}));

// The same for several selected tabs
ipcMain.handle('tabs-menu', (e, info) => new Promise((resolve) => {
  if (!ctx.fromUI(e) || !info) { resolve(null); return; }
  const pick = (action) => () => resolve(action);
  const named = (list, prefix) => (Array.isArray(list) ? list : []).filter((x) => x && Number.isInteger(x.id) && typeof x.name === 'string')
    .map((x, i) => ({ label: (i + 1) + '. ' + x.name.slice(0, 40).replace(/&/g, '&&'), click: pick(prefix + x.id) }));
  const groups = named(info.groups, 'group-'), spaces = named(info.workspaces, 'ws-');
  ctx.buildMenu([
    { label: ctx.T('Selected tabs') + ': ' + (Number(info.count) || 0), enabled: false },
    { type: 'separator' },
    { label: 'Reload', click: pick('reload') },
    { label: info.muted ? 'Unmute tab' : 'Mute tab', click: pick(info.muted ? 'unmute' : 'mute') },
    { label: info.pinned ? 'Unpin tab' : 'Pin tab', enabled: !!(info.web || info.pinned), click: pick(info.pinned ? 'unpin' : 'pin') },
    ...(info.canGroup ? [{ label: 'Add to new group', click: pick('group-new') }] : []),
    ...(info.canGroup && groups.length ? [{ label: 'Add to existing group', submenu: groups }] : []),
    ...(info.grouped ? [{ label: 'Remove from group', click: pick('group-remove') }] : []),
    ...(spaces.length ? [{ label: 'Move to workspace', submenu: spaces }] : []),
    { label: 'Put tab to sleep', enabled: !!info.canSleep, click: pick('sleep') },
    { label: 'Save to Watch later', enabled: !!info.web, click: pick('later') },
    { label: 'Add to favorites', enabled: !!info.web, click: pick('favorite') },
    { type: 'separator' },
    { label: 'Close selected tabs', click: pick('close') },
  ]).popup({ window: ctx.mainWin, callback: () => resolve(null) });
}));

// Tab icons are fetched here, through the private session (never from the window itself)
const faviconCache = new Map();
ipcMain.handle('favicon', async (e, url) => {
  if (!ctx.fromUI(e) || !ctx.isWebUrl(url)) return null;
  if (faviconCache.has(url)) return faviconCache.get(url);
  try {
    const res = await session.fromPartition(ctx.PARTITION).fetch(url, { credentials: 'omit' });
    if (!res.ok) return null;
    let type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\//.test(type)) { if (/\.ico(\?|$)/i.test(url)) type = 'image/x-icon'; else return null; }
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 200 * 1024) return null;
    const data = 'data:' + type + ';base64,' + buf.toString('base64');
    if (faviconCache.size > 300) faviconCache.clear();
    faviconCache.set(url, data);
    return data;
  } catch { return null; }
});


function originOf(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch { return null; }
}

// Worked out here, on this PC: the window learns only on how many sites a password is used and whether it is short
function loginSummary() {
  const sites = new Map();
  for (const l of ctx.logins) sites.set(l.password, (sites.get(l.password) || new Set()).add(l.origin));
  return ctx.logins.map(({ origin, username, updated, password }) => ({ origin, username, updated, sites: sites.get(password).size, short: password.length < 8 }))
  .sort((a, b) => a.origin.localeCompare(b.origin) || a.username.localeCompare(b.username));
}

ipcMain.handle('logins:for', (e, origin) => {
  if (!ctx.loginsAllowed(e)) return [];
  return ctx.logins
    .filter((l) => l.origin === origin)
    .sort((a, b) => b.updated - a.updated)
    .map(({ username, password }) => ({ username, password }));
});

ipcMain.handle('logins:list', (e) => (ctx.loginsAllowed(e) ? loginSummary() : []));

ipcMain.handle('logins:save', (e, login) => {
  if (!ctx.loginsAllowed(e) || !login) return [];
  const origin = originOf(login.origin || login.url);
  const username = String(login.username || '').slice(0, 200);
  const password = String(login.password || '').slice(0, 500);
  if (!origin || !password) return loginSummary(); // some sites ask for a password only
  keepList('logins', [...ctx.logins.filter((l) => !(l.origin === origin && l.username === username)), { origin, username, password, updated: Date.now() }]);
  return loginSummary();
});

// Import logins another browser or password manager saved as a CSV file (login-import.js reads it)
let lastImportedCsv = null;
ipcMain.handle('logins:import', async (e) => {
  if (!ctx.loginsAllowed(e)) return { error: 'Not available.' };
  if (ctx.vaultBroken) return { error: 'Could not save' };
  const session = ctx.unlocked;
  lastImportedCsv = null; // a new attempt supersedes the earlier deletion offer
  let file;
  if (process.env.SULTAN_DIALOG_PATH) file = process.env.SULTAN_DIALOG_PATH;
  else {
    const r = await dialog.showOpenDialog(ctx.mainWin, { title: ctx.T('Import logins (CSV)'), properties: ['openFile'], filters: [{ name: ctx.T('Exported passwords'), extensions: ['csv'] }] });
    if (r.canceled || !r.filePaths.length) return { cancelled: true };
    file = r.filePaths[0];
  }
  let rows;
  try { rows = await readLoginCsvFile(file); } catch { return { error: 'That file couldn’t be read.' }; }
  if (!session || ctx.unlocked !== session || !ctx.loginsAllowed(e)) return { error: 'Not available.' }; // locked meanwhile
  const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const iUrl = col('url', 'login_uri', 'website', 'origin');
  const iUser = col('username', 'login_username', 'user', 'email');
  const iPass = col('password', 'login_password');
  if (iUrl < 0 || iUser < 0 || iPass < 0) return { error: 'That doesn’t look like a passwords file (it needs url, username and password columns).' };
  let added = 0, left = rows.skipped || 0; // left: in the file, but not in Sultan afterwards. Then nobody may be told to delete the file
  const next = ctx.logins.slice();
  const byKey = new Map(next.map(l => [JSON.stringify([l.origin, l.username]), l]));
  for (const r of rows) {
    const origin = originOf(r[iUrl]);
    const username = String(r[iUser] || ''), password = String(r[iPass] || '');
    const key = JSON.stringify([origin, username]);
    const same = byKey.get(key);
    if (!origin || origin.length > 300 || !password || username.length > 200 || password.length > 500 || (same && same.password !== password)) { left++; continue; }
    if (r.hasExtra) left++; // unsupported fields remain only in the file; count the row once
    if (same) continue;
    const login = { origin, username, password, updated: Date.now() };
    next.push(login);
    byKey.set(key, login);
    added++;
  }
  // Not saved (a full disk): then nothing was imported, and nobody may be told to delete the file
  if (ctx.vaultBroken) return { error: 'Could not save' };
  if (added) try { keepList('logins', next); } catch (err) { return { error: saveError(err, 'Could not save') }; }
  lastImportedCsv = left ? null : { file, session };
  return { ok: true, added, left, list: loginSummary() };
});
// The exported file holds your passwords in plain text: offer to delete it
ipcMain.handle('logins:delete-csv', (e) => {
  if (!ctx.loginsAllowed(e) || !lastImportedCsv || lastImportedCsv.session !== ctx.unlocked) return false;
  try { fs.unlinkSync(lastImportedCsv.file); lastImportedCsv = null; return true; } catch { return false; }
});

ipcMain.handle('logins:reveal', (e, { origin, username }) => {
  if (!ctx.loginsAllowed(e)) return '';
  const found = ctx.logins.find((l) => l.origin === origin && l.username === username);
  return found ? found.password : '';
});

// Copied without showing it, and gone from the clipboard after a minute unless something newer was copied since
let copiedTimer = null;
ipcMain.handle('logins:copy', (e, { origin, username }) => {
  if (!ctx.loginsAllowed(e)) return false;
  const found = ctx.logins.find((l) => l.origin === origin && l.username === username);
  if (!found) return false;
  clipboard.writeText(found.password);
  const mark = crypto.createHash('sha256').update(found.password).digest('hex');
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(async () => {
    try { if (crypto.createHash('sha256').update(await clipboard.readText()).digest('hex') === mark) clipboard.clear(); } catch { /* the clipboard is busy: locking clears it */ }
  }, Number(process.env.SULTAN_CLIP_MS) || 60000);
  return true;
});

ipcMain.handle('logins:remove', (e, { origin, username }) => {
  if (!ctx.loginsAllowed(e)) return [];
  keepList('logins', ctx.logins.filter((l) => !(l.origin === origin && l.username === username)));
  return loginSummary();
});

ipcMain.handle('auth:change', (e, { current: oldPw, next: newPw } = {}) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return { ok: false, error: 'Not available.' };
  const auth = ctx.readAuth();
  if (!auth || !matches(auth, String(oldPw || ''))) return { ok: false, error: 'Your current password is wrong.' };
  if (typeof newPw !== 'string' || newPw.length < MIN_PASSWORD) return { ok: false, error: 'Use at least 10 characters.' };
  if (auth.duress && matches(auth.duress, newPw)) return { ok: false, error: 'That is your decoy password. Choose a different one.' };
  // Favorites and logins keep their key; only the copy locked with your password changes (one crash-safe write)
  try { ctx.writeAuth({ ...auth, ...passwordRecord(newPw, ctx.vaultKey) }); } catch { return { ok: false, error: 'The password could not be changed. Your old password still works.' }; }
  return { ok: true };
});

return { bookmarks, storeBookmarks, savedGroup, faviconCache, originOf };
};
