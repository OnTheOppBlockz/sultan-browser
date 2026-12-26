'use strict';
// Tag only a finished file, never its original address. The named stream is
// independent of the file payload. If Windows cannot write it, keep the download.
const fs = require('node:fs/promises');
const payload = '[ZoneTransfer]\r\nZoneId=3\r\n';
const fullPath = file => typeof file === 'string' && !/[\x00-\x1f]/.test(file) &&
  (/^[a-z]:[\\/]/i.test(file) || /^\\\\(?![?.]\\)[^\\]+\\[^\\]+\\/.test(file)) &&
  !file.slice(2).includes(':');

async function markOfWeb(file, { platform = process.platform, io = fs } = {}) {
  if (platform !== 'win32' || !fullPath(file)) return 'skipped';
  try {
    if (!(await io.lstat(file)).isFile()) return 'skipped';
    const stream = file + ':Zone.Identifier';
    // Preserve even a pre-existing empty or custom stream. A second writer
    // racing this check is protected by exclusive creation, never truncation.
    try { await io.lstat(stream); return 'existing'; }
    catch (err) { if (err.code !== 'ENOENT') return 'unavailable'; }
    await io.writeFile(stream, payload, { encoding: 'utf8', flag: 'wx' });
    return 'marked';
  } catch (err) {
    return err.code === 'EEXIST' ? 'existing' : 'unavailable';
  }
}

module.exports = { markOfWeb };
