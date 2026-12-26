'use strict';
const fs = require('node:fs');
// Puts a finished file in the place of the old one. On Windows an antivirus or a cloud app often holds a file for a moment;
// that must not cost a save, so it is tried again for up to about two and a half seconds. Any other problem is reported at once.
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
module.exports = function replaceFile(from, to, { rename = fs.renameSync, tries = 9 } = {}) {
  for (let i = 1; ; i++) {
    try { return rename(from, to); } catch (e) {
      if (!BUSY.has(e.code) || i >= tries) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * 2 ** i / 2); // 10, 20, 40 ... 1280 ms
    }
  }
};
