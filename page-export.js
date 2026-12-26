'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { options } = require('./print-options');

function pdfOptions(request) {
  const validated = options(request);
  if (!validated) return null;
  const result = { printBackground:true };
  if (validated.pageRanges) {
    result.pageRanges = validated.pageRanges.map(({from,to}) =>
      from === to ? String(from + 1) : (from + 1) + '-' + (to + 1)).join(',');
  }
  if (validated.margins) {
    // Electron uses inches for PDF and pixels for physical print.
    const inches = (validated.margins.top || 0) / 96;
    result.margins = { top:inches, bottom:inches, left:inches, right:inches };
  }
  return result;
}

function install({ ipcMain, dialog, owner, allowed, session, tabContents, unfinished }) {
  let busySession = null;
  ipcMain.handle('page:export', async (event, id, format, request) => {
    const token = session();
    if (!token || busySession === token || !allowed(event) || !Number.isSafeInteger(id) ||
        (format !== 'pdf' && format !== 'html')) return false;
    const wc = tabContents(event,id);
    if (!wc || wc.getType() !== 'webview') return false;
    const url = wc.getURL();
    if (!/^https?:\/\//i.test(url)) return false;
    if (!request || typeof request !== 'object' || Array.isArray(request)) return false;
    const settings = format === 'pdf' && pdfOptions(request);
    if (format === 'pdf' && !settings) return false;
    const win = owner();
    let dir, stale = false;
    const invalidate = (details, _url, _sameDocument, mainFrame) => { if (details?.isMainFrame || mainFrame) stale = true; };
    const current = () => !stale && session() === token && allowed(event) && owner() === win && !wc.isDestroyed() &&
      tabContents(event,id) === wc && wc.getURL() === url;
    wc.on('did-start-navigation', invalidate);
    busySession = token;
    try {
      const host = new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '_').slice(0,100);
      // Tests set SULTAN_DIALOG_PATH, because nobody can press Save there
      const { canceled, filePath } = process.env.SULTAN_DIALOG_PATH ? { filePath: process.env.SULTAN_DIALOG_PATH } : await dialog.showSaveDialog(win, {
        defaultPath: host + '-page.' + format,
        filters:[{ name:format.toUpperCase(), extensions:[format] }],
      });
      if (canceled) return null;
      if (!current() || !filePath || path.extname(filePath).toLowerCase() !== '.' + format) return false;
      // Stage on the destination volume. Keep an existing file intact on failure.
      dir = await fs.mkdtemp(path.join(path.dirname(filePath), '.sultan-export-'));
      unfinished?.begin(dir);
      if (!current()) return false;
      const temp = path.join(dir,'page.' + format);
      if (format === 'pdf') {
        const bytes = await wc.printToPDF(settings);
        if (!current() || !Buffer.isBuffer(bytes) || bytes.toString('ascii',0,5) !== '%PDF-') return false;
        await fs.writeFile(temp, bytes, {flag:'wx',mode:0o600});
      } else {
        await wc.savePage(temp,'HTMLOnly');
      }
      const stat = await fs.lstat(temp);
      if (!stat.isFile() || !stat.size || !current()) return false;
      await fs.rename(temp,filePath);
      return true;
    } catch { return false; }
    finally {
      wc.removeListener('did-start-navigation', invalidate);
      if (dir) await fs.rm(dir,{ recursive:true, force:true }).then(() => unfinished?.end(dir), () => {});
      if (busySession === token) busySession = null;
    }
  });
}
module.exports = { install, pdfOptions };
