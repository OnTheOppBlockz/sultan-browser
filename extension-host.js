// Switches Chrome extensions on (off by default) and passes on what Sultan's window asks of them.
// main.js shares its state and helpers through ctx.
const { app, BrowserWindow, ipcMain, session, dialog } = require('electron');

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
    sameSite: ctx.sameSite, isInternal: (url) => !/^(https?|chrome-extension):/.test(url) });
  host.cleanDisk(); // also after they were switched off
  if (withoutExtensions || !ctx.settings.extensions) return;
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

return { startExtensions };
};
