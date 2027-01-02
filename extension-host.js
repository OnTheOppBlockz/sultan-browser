// Switches Chrome extensions on (off by default) and passes on what Sultan's window asks of them.
// main.js shares its state and helpers through ctx.
const { app, BrowserWindow, ipcMain, session, dialog } = require('electron');
const { SWITCHES } = require('./extension-files');

module.exports = (ctx) => {
function startExtensions(withoutExtensions = false) {
  const createExtensions = require('./extensions.js');
  const partition = 'persist:sultan-extensions';
  const host = createExtensions({ app, ipcMain, BrowserWindow, dialog, partition, session: () => session.fromPartition(ctx.PARTITION), win: () => ctx.mainWin, real: () => ctx.mode === 'real' && !!ctx.vaultKey, T: ctx.T, notify: ctx.notify, icon: ctx.iconNow,
    openTab: (url, focus) => {
      const w = ctx.mainWin;
      if (!w || w.isDestroyed() || ctx.mode !== 'real' || !ctx.vaultKey) return Promise.resolve(null);
      return w.webContents.executeJavaScript('openExtensionTab(' + JSON.stringify(url) + ',' + (focus !== false) + ')').catch(() => null);
    },
    adopt: (w) => { ctx.signInWins.add(w); w.once('closed', () => ctx.signInWins.delete(w)); },
    protect: (w) => { try { w.setContentProtection(!!ctx.settings.captureProtection); w.removeMenu(); w.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); } catch { /* closing */ } },
    save: (url, name, tell) => ctx.saveFor(session.fromPartition(partition), url, name, tell),
    sameSite: ctx.sameSite, isInternal: (url) => !/^(https?|chrome-extension):/.test(url) });
  host.cleanDisk(); // also after they were switched off
  if (withoutExtensions || !ctx.settings.extensions) return;
  ctx.PARTITION = partition;
  ctx.extensions = host;
}
const extensionsOpen = (e) => !!ctx.extensions && ctx.fromUI(e) && ctx.mode === 'real' && !!ctx.vaultKey;
ipcMain.handle('ext:list', (e, ...args) => (extensionsOpen(e) && !args.length ? ctx.extensions.overview() : []));
ipcMain.handle('ext:install', (e, ...args) => (extensionsOpen(e) && !args.length ? ctx.extensions.install() : { ok: false, error: 'Not available.' }));
const listOfText = (items, count, size) => Array.isArray(items) && items.length <= count && Array.from(items).every(x => typeof x === 'string' && x.length <= size);
function validAction(action) {
  if (typeof action === 'string') return ['options', 'on', 'off', 'remove'].includes(action);
  return !!action && typeof action === 'object' && !Array.isArray(action) &&
    (action.sites === null || listOfText(action.sites, 200, 300)) && // what is no site is left out later, the rest is kept
    listOfText(action.off, SWITCHES.length, 120) && Array.from(action.off).every(choice => SWITCHES.includes(choice));
}
ipcMain.handle('ext:set', (e, dir, action) => {
  if (!extensionsOpen(e)) return [];
  if (typeof dir !== 'string' || !/^[a-f0-9]{12}$/.test(dir) || !validAction(action)) return ctx.extensions.overview();
  return ctx.extensions.set(dir, action);
});
ipcMain.handle('ext:buttons', (e, ...args) => (extensionsOpen(e) && !args.length ? ctx.extensions.buttons() : []));
ipcMain.on('ext:press', (e, id, at) => {
  if (!extensionsOpen(e) || typeof id !== 'string' || !/^[a-p]{32}$/.test(id)) return;
  if (at != null && (typeof at !== 'object' || Array.isArray(at) || !Number.isFinite(at.right) || !Number.isFinite(at.bottom) ||
      Math.abs(at.right) > 1000000 || Math.abs(at.bottom) > 1000000)) return;
  ctx.extensions.press(id, at == null ? undefined : { right: at.right, bottom: at.bottom });
});
ipcMain.on('ext:active', (e, wcId) => { if (extensionsOpen(e) && Number.isSafeInteger(wcId) && wcId > 0 && wcId <= 0x7fffffff) ctx.extensions.activated(wcId); });

return { startExtensions };
};
