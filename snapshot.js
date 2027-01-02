'use strict';
const fs = require('node:fs/promises');
const ownPage = require('./own-page');
// Websites, and Sultan's own start and error page. Never private videos or files
const mayPicture = (url) => /^https?:\/\//i.test(url) || ['start.html', 'error.html'].includes(ownPage(url));

// The trusted shell chooses the active guest. Never capture the host window.
function install({ ipcMain, dialog, nativeImage, window, allowed, tabContents }) {
  let saving = false;
  ipcMain.handle('page:snapshot', async (e, id, action, data) => {
    if (!allowed(e) || !Number.isSafeInteger(id)) return null;
    const wc = tabContents(e, id);
    if (!wc || wc.getType() !== 'webview' || !mayPicture(wc.getURL())) return null;
    const url = wc.getURL();
    const valid = () => allowed(e) && !wc.isDestroyed() && tabContents(e, id) === wc && wc.getURL() === url;
    try {
      if (action === 'tile') {
        const image = await wc.capturePage();
        return valid() && !image.isEmpty() ? image.toDataURL() : null;
      }
      if (action === 'measure' || action === 'scroll') {
        if (action === 'scroll' && !Number.isFinite(data)) return null;
        const code = action === 'scroll'
          ? 'window.scrollTo({top:' + data + ',behavior:"instant"}); window.scrollY'
          : '({ y:scrollY, width:innerWidth, height:innerHeight, total:document.scrollingElement.scrollHeight })';
        const result = await wc.executeJavaScriptInIsolatedWorld(991, [{ code }]);
        return valid() ? result : null;
      }
      if (action !== 'save' || saving || !(data instanceof Uint8Array) || data.length > 200000000) return null;
      const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47 ||
          bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > 40000000) return null;
      const image = nativeImage.createFromBuffer(bytes);
      if (image.isEmpty()) return null;
      const host = (new URL(url).hostname || 'Sultan').replace(/[^a-z0-9.-]/gi, '_').slice(0, 100);
      saving = true;
      try {
        const result = await dialog.showSaveDialog(window(), {
          defaultPath: host + '-' + new Date().toISOString().slice(0, 10) + '.png',
          filters: [{ name: 'PNG', extensions: ['png'] }],
        });
        if (result.canceled) return false;
        if (!valid() || !/\.png$/i.test(result.filePath)) return null;
        await fs.writeFile(result.filePath, image.toPNG());
        return true;
      } finally { saving = false; }
    } catch { return null; }
  });
}
module.exports = { install };
