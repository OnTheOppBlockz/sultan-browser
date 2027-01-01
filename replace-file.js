'use strict';
const fs = require('node:fs');
const path = require('node:path');
// Puts a finished file in the place of the old one. On Windows an antivirus or a cloud app often holds a file for a moment;
// that must not cost a save, so it is tried again for up to about two and a half seconds. Any other problem is reported at once.
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
// A flushed file alone is not enough on POSIX: the directory entry must
// survive too. Some volumes (and Windows) do not support directory fsync.
// Once rename succeeds, never report an error as if it had not happened.
function flushDirectory(dir) {
  if (process.platform === 'win32') return;
  let fd;
  try { fd = fs.openSync(dir, 'r'); fs.fsyncSync(fd); }
  catch { /* not supported on every volume; the rename is already committed */ }
  finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { /* already committed */ } }
}
module.exports = function replaceFile(from, to, { rename = fs.renameSync, tries = 9 } = {}) {
  for (let i = 1; ; i++) {
    try { rename(from, to); break; } catch (e) {
      if (!BUSY.has(e.code) || i >= tries) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * 2 ** i / 2); // 10, 20, 40 ... 1280 ms
    }
  }
  const source = path.dirname(path.resolve(from)), destination = path.dirname(path.resolve(to));
  flushDirectory(destination);
  if (source !== destination) flushDirectory(source);
};

module.exports.flushDirectory = flushDirectory;
// Keep disk errors useful without leaking paths or OS exception text into UI.
module.exports.saveError = (err, fallback, external = false) => {
  if (['ENOSPC', 'EDQUOT'].includes(err?.code)) return 'There isn\u2019t enough free space.';
  if (['EACCES', 'EPERM', 'EROFS', 'ENOTDIR', 'ENOENT'].includes(err?.code)) {
    return external ? 'Sultan can\u2019t save there. Choose another folder or name.'
      : 'Sultan can\u2019t save its data here. Check the folder permissions and try again.';
  }
  return fallback;
};
