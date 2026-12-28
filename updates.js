// Sultan's own updates, and how old its engine is.
// main.js shares its state and helpers through ctx.
const { app, ipcMain } = require('electron');
const fs = require('fs');

module.exports = (ctx) => {
/* ---- about + engine age ---- */
// Chromium ships a new major version every 4 weeks (138 was 24 June 2025), so the version tells us
// roughly how old Sultan's engine is, without going online.
function engineAgeDays(chromeVersion, now = Date.now()) {
  const major = parseInt(String(chromeVersion || ''), 10);
  if (!Number.isFinite(major) || major < 100) return 0;
  const released = Date.UTC(2025, 5, 24) + (major - 138) * 28 * 86400000;
  return Math.max(0, Math.floor((now - released) / 86400000));
}
const ENGINE_OLD_DAYS = 150; // Electron supports only its 3 newest versions (about 24 weeks)
ipcMain.handle('app:about', (e) => (ctx.fromUI(e) ? {
  version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
  ageDays: engineAgeDays(process.versions.chrome), old: engineAgeDays(process.versions.chrome) > ENGINE_OLD_DAYS,
} : null));
// Once every 2 weeks at most, after unlocking, if the engine is getting old
/* ====================== automatic updates ====================== */
// Only the installed Sultan updates itself (not `npm start`). New versions come from the GitHub
// releases of OnTheOppBlockz/sultan-browser: downloaded quietly, installed when Sultan restarts or quits.
let updater = null;
let updateReady = null; // version waiting to be installed
function setupUpdater() {
  if (process.env.SULTAN_FAKE_UPDATE) { updateReady = process.env.SULTAN_FAKE_UPDATE; return; } // tests only
  if (!app.isPackaged || updater) return;
  try { updater = require('electron-updater').autoUpdater; } catch { return; }
  // The updater would send GitHub a number that stays the same for this PC for good (made for releases that go out bit by bit,
  // which Sultan doesn't use). Nobody needs it: every check gets the same empty one, and the saved number goes.
  updater.getOrCreateStagingUserId = async () => '00000000-0000-0000-0000-000000000000';
  fs.rm(ctx.userFile('.updaterId'), { force: true }, () => {});
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowDowngrade = false;
  updater.logger = null;
  const genuine = require('./update-check').guard(updater, require('./package.json').updateKeys);
  updater.on('update-downloaded', async (info) => { if (!(await genuine(info))) return; updateReady = info.version; tellUpdateReady(); });
  updater.on('error', () => { /* offline or GitHub unreachable: try again later */ });
  const check = () => { if (ctx.settings.autoUpdate) updater.checkForUpdates().catch(() => {}); };
  setTimeout(check, 15000);
  setInterval(check, 4 * 3600 * 1000);
}
// The notice only shows in the real browser: the decoy never mentions Sultan
function tellUpdateReady() {
  if (updateReady && ctx.mode === 'real' && ctx.vaultKey && ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('update-ready', updateReady);
}
ipcMain.handle('update:state', (e) => (ctx.fromUI(e) && ctx.mode === 'real' && ctx.vaultKey ? updateReady : null));
// Asked for in Settings > About, also with automatic updates off
ipcMain.handle('update:check', async (e) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return null;
  if (updateReady) { tellUpdateReady(); return 'ready'; }
  if (!updater) return 'failed';
  try { return (await updater.checkForUpdates())?.isUpdateAvailable ? 'found' : 'newest'; } catch { return 'failed'; }
});
ipcMain.handle('update:install', (e) => {
  if (!ctx.fromUI(e) || !updater || !updateReady) return false;
  const install = () => setImmediate(() => { try { updater.quitAndInstall(true, true); } catch { /* ignore */ } });
  if (!ctx.downloadsRunning(install)) install();
  return true;
});

function remindIfEngineOld() {
  const age = engineAgeDays(process.versions.chrome);
  if (age <= ENGINE_OLD_DAYS || ctx.mode !== 'real') return;
  if (Date.now() - (Number(ctx.settings.engineReminded) || 0) < 14 * 86400000) return;
  ctx.settings.engineReminded = Date.now();
  ctx.saveSettings();
  const months = Math.round(age / 30);
  setTimeout(() => ctx.notify('Sultan\u2019s engine is about ' + months + ' months old. It needs a Sultan update with a newer engine for the latest security fixes: see Settings > About.'), 4000);
}

return { setupUpdater, tellUpdateReady, remindIfEngineOld, engineAgeDays };
};
