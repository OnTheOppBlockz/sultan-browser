'use strict';
// Reads extension packages (.zip and .crx) and answers questions about their manifest. No Electron in here.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MAX_BYTES = 400 * 1024 * 1024, MAX_FILES = 30000;
class PackageError extends Error {}
const bad = () => { throw new PackageError('That isn\u2019t an extension Sultan can read.'); };

// A .crx is a .zip with a signature in front, so everything is found from the end of the file.
function unzip(buf) {
  let end = buf.length - 22;
  for (const stop = Math.max(0, end - 65535); end >= stop && buf.readUInt32LE(end) !== 0x06054b50; end--);
  if (end < 0 || buf.readUInt32LE(end) !== 0x06054b50) bad();
  const count = buf.readUInt16LE(end + 10), size = buf.readUInt32LE(end + 12);
  const shift = end - size - buf.readUInt32LE(end + 16);
  if (shift < 0 || count > MAX_FILES) bad();
  const files = new Map();
  let at = end - size, total = 0;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) bad();
    const method = buf.readUInt16LE(at + 10), packed = buf.readUInt32LE(at + 20), plain = buf.readUInt32LE(at + 24);
    const nameLength = buf.readUInt16LE(at + 28);
    const local = shift + buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (name.endsWith('/')) continue;
    // A name must never lead outside the extension's own folder
    if (/[\\:\0]/.test(name) || name.split('/').some(part => !part || part === '.' || part === '..')) bad();
    total += plain;
    if (total > MAX_BYTES || buf.readUInt32LE(local) !== 0x04034b50) bad();
    const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(from, from + packed);
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, plain ? zlib.inflateRawSync(data, { maxOutputLength: plain }) : Buffer.alloc(0));
    else bad();
  }
  return files;
}

// Unpacks into an empty folder. Some makers put everything in one folder inside the package.
function unpack(buf, target) {
  let files;
  try { files = unzip(buf); } catch { bad(); }
  const manifest = [...files.keys()].filter(n => n === 'manifest.json' || n.endsWith('/manifest.json')).sort((a, b) => a.length - b.length)[0];
  if (!manifest) bad();
  const root = manifest.slice(0, -'manifest.json'.length);
  for (const [name, data] of files) {
    if (!name.startsWith(root) || name.startsWith(root + '_metadata/')) continue; // Chrome's own signature files
    const file = path.join(target, name.slice(root.length));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }
}

function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '')); }
function readManifest(dir) {
  let m;
  try { m = readJson(path.join(dir, 'manifest.json')); } catch { bad(); }
  if (!m || typeof m !== 'object' || typeof m.name !== 'string' || typeof m.version !== 'string') bad();
  if (m.manifest_version !== 3) throw new PackageError('This extension uses an old format that Chrome no longer supports either. Look for a newer version.');
  const named = /^__MSG_(\w+)__$/.exec(m.name);
  if (named) {
    try {
      const texts = readJson(path.join(dir, '_locales', String(m.default_locale).replace(/[^\w-]/g, ''), 'messages.json'));
      const key = Object.keys(texts).find(k => k.toLowerCase() === named[1].toLowerCase());
      m.name = String(texts[key].message);
    } catch { /* keep the placeholder */ }
  }
  return m;
}

const list = x => (Array.isArray(x) ? x.filter(p => typeof p === 'string') : []);
const hostPatterns = m => [...list(m.host_permissions), ...list(m.permissions).filter(p => p.includes(':') || p === '<all_urls>')];
function matches(pattern, url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  if (pattern === '<all_urls>') return true;
  const p = /^(\*|https?):\/\/(\*|(?:\*\.)?[^/*]+)(\/.*)$/.exec(pattern);
  if (!p || (p[1] !== '*' && p[1] + ':' !== u.protocol)) return false;
  const host = p[2].replace(/:\d+$/, '');
  return host === '*' || u.hostname === host || (host.startsWith('*.') && (u.hostname === host.slice(2) || u.hostname.endsWith(host.slice(1))));
}
const allowsHost = (m, url) => hostPatterns(m).some(p => matches(p, url));
// Every site, or the list of sites whose pages the extension can read
function reach(m) {
  const all = [...hostPatterns(m), ...list(m.optional_host_permissions), ...(Array.isArray(m.content_scripts) ? m.content_scripts : []).flatMap(c => list(c && c.matches))];
  if (all.some(p => p === '<all_urls>' || /^[^:]+:\/\/\*\//.test(p))) return 'all';
  return [...new Set(all.map(p => (/^[^:]+:\/\/([^/]+)/.exec(p) || [])[1]).filter(Boolean))];
}
module.exports = { unpack, unzip, readManifest, hostPatterns, allowsHost, matches, reach, PackageError };
