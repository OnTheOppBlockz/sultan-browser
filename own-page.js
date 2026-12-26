'use strict';
// Is this address one of Sultan's own pages? Compared as files, not as text: the same folder can be written in several ways
// in an address (RUNNER~1 or RUNNER%7E1, 50% or 50%25), and Chromium and Node don't always choose the same one.
const path = require('node:path');
const plain = (file) => { const f = path.normalize(file); return process.platform === 'win32' ? f.toLowerCase() : f; };
function fileOf(url) {
  const m = /^file:\/\/\/([^?#]*)/i.exec(String(url || '')); // nothing on another PC (file://server/...)
  if (!m) return '';
  const p = m[1].replace(/%[0-9a-f]{2}(?:%[0-9a-f]{2})*/gi, (x) => { try { return decodeURIComponent(x); } catch { return x; } });
  return plain(process.platform === 'win32' ? p : '/' + p);
}
// The page's name (index.html), or '' if it isn't one of Sultan's own
module.exports = function ownPage(url) {
  const file = fileOf(url), home = plain(__dirname) + path.sep;
  return file.startsWith(home) ? file.slice(home.length) : '';
};
