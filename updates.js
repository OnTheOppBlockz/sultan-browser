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
ipcMain.handle('app:about', (e, ...args) => (ctx.fromUI(e) && !args.length ? {
  version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
  ageDays: engineAgeDays(process.versions.chrome), old: engineAgeDays(process.versions.chrome) > ENGINE_OLD_DAYS,
} : null));
// Once every 2 weeks at most, after unlocking, if the engine is getting old
/* ====================== automatic updates ====================== */
// Only the installed Sultan updates itself (not `npm start`): downloaded quietly, installed when Sultan restarts or quits.
// The places are asked one after the other. One that is gone, has nothing newer or offers something that isn't signed is
// passed over, so Sultan can move house without losing anybody. Only add an address that the owner already has.
const SOURCES = [
  { provider: 'generic', url: 'https://sultanbrowser.speicherscout.com/download' },
  { provider: 'github', owner: 'OnTheOppBlockz', repo: 'sultan-browser' },
];
let genuineOne = null; // the answer of the signature check for what was downloaded last
const silence = (ms) => new Promise((_, no) => setTimeout(() => no(Error('no answer')), ms));
// A download may take as long as it likes, but not stand still: then the next place gets its turn
function steady(found) {
  let heard = Date.now();
  const alive = () => { heard = Date.now(); };
  updater.on('download-progress', alive);
  let watch;
  return Promise.race([found.downloadPromise, new Promise((_, no) => {
    watch = setInterval(() => { if (Date.now() - heard > 120000) { found.cancellationToken?.cancel(); no(Error('stands still')); } }, 5000);
  })]).finally(() => { clearInterval(watch); updater.removeListener('download-progress', alive); });
}
let looking = null; // one search at a time, its download included
let completion = null; // status readers may wait; never starts a search
let checkStatus = { state: 'idle', checkedAt: null };
let updateAttempt = null; // status observation for this search only
const statusNow = () => ({ ...checkStatus, state: updateReady && !completion ? 'ready' : checkStatus.state });
function showCheck(state, finished = false) {
  checkStatus = { state, checkedAt: finished ? Date.now() : checkStatus.checkedAt };
}
// Keep the existing early 'found' reply for callers, and retain the actual
// final outcome separately. A failed transfer is not proof of no newer version.
function lookForUpdate() {
  if (looking) return looking;
  showCheck('checking');
  const attempt = updateAttempt = { refused: false };
  let settled;
  completion = new Promise((resolve) => { settled = resolve; });
  looking = new Promise((tell) => {
    (async () => {
      let answered = false, missing = false, offered = false;
      for (const source of SOURCES) {
        try {
          updater.checkForUpdatesPromise = null; // one that never got its answer would be handed out again
          updater.setFeedURL(source);
          const found = await Promise.race([updater.checkForUpdates(), silence(30000)]);
          answered = true;
          if (!found?.isUpdateAvailable) continue;
          offered = true;
          showCheck('found');
          tell('found');
          genuineOne = null;
          await steady(found);
          if (await genuineOne) { showCheck('ready', true); return; } // unchanged verification gate
          missing = true;
        } catch { missing = true; /* the next one */ }
      }
      showCheck(attempt.refused ? 'refused' : answered && !missing && !offered ? 'newest' : answered ? 'partial' : 'failed', true);
      tell(answered ? 'newest' : 'failed'); // keep the previous return contract for existing callers
    })().catch(() => { showCheck(attempt.refused ? 'refused' : 'failed', true); tell('failed'); }).finally(() => {
      looking = null;
      completion = null;
      if (updateAttempt === attempt) updateAttempt = null;
      settled();
    });
  });
  return looking;
}
let updater = null;
let updateReady = null; // version waiting to be installed
function setupUpdater() {
  if (process.env.SULTAN_FAKE_UPDATE) { updateReady = process.env.SULTAN_FAKE_UPDATE; return; } // tests only
  if (!app.isPackaged || updater) return;
  try { updater = require('electron-updater').autoUpdater; } catch { return; }
  // The updater would send along a number that stays the same for this PC for good (made for releases that go out bit by bit,
  // which Sultan doesn't use). Nobody needs it: every check gets the same empty one, and the saved number goes.
  updater.getOrCreateStagingUserId = async () => '00000000-0000-0000-0000-000000000000';
  fs.rm(ctx.userFile('.updaterId'), { force: true }, () => {});
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowDowngrade = false;
  updater.logger = null;
  const genuine = require('./update-check').guard(updater, require('./package.json').updateKeys);
  // Observe the existing guard's decision, without changing its inputs, return,
  // installation gate or error handling. Network errors alone are not refusals.
  const verify = updater.verifySignature;
  if (typeof verify === 'function') updater.verifySignature = async function (...args) {
    const attempt = updateAttempt;
    const result = await verify.apply(this, args);
    if (result && attempt) attempt.refused = true;
    return result;
  };
  updater.on('update-downloaded', (info) => {
    const attempt = updateAttempt;
    genuineOne = genuine(info).then((yes) => { if (yes) { updateReady = info.version; tellUpdateReady(); } else if (attempt) attempt.refused = true; return yes; });
  });
  updater.on('error', () => { /* offline, or a place doesn't answer: the next one, or later */ });
  const check = () => { if (ctx.settings.autoUpdate && !updateReady) lookForUpdate(); };
  setTimeout(check, 15000);
  setInterval(check, 4 * 3600 * 1000);
}
// The notice only shows in the real browser: the decoy never mentions Sultan
function tellUpdateReady() {
  if (updateReady && ctx.mode === 'real' && ctx.vaultKey && ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('update-ready', updateReady);
}
ipcMain.handle('update:state', (e, ...args) => (ctx.fromUI(e) && !args.length && ctx.mode === 'real' && ctx.vaultKey ? updateReady : null));
// Read-only status, optionally await the current attempt's final result. No polling or network request.
ipcMain.handle('update:status', async (e, wait) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey || (wait !== undefined && typeof wait !== 'boolean')) return null;
  if (wait === true && completion) await completion;
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return null;
  return statusNow();
});
// Asked for in Settings > About, also with automatic updates off
ipcMain.handle('update:check', async (e, ...args) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey || args.length) return null;
  if (updateReady) { tellUpdateReady(); return 'ready'; }
  if (!updater) { showCheck('failed'); return 'failed'; }
  return lookForUpdate();
});
ipcMain.handle('update:install', (e, ...args) => {
  if (!ctx.fromUI(e) || !updater || !updateReady || args.length) return false;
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

