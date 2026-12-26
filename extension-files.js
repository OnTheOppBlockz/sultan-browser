'use strict';
// Reads extension packages (.zip and .crx) and answers questions about their manifest. No Electron in here.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MAX_BYTES = 400 * 1024 * 1024, MAX_FILES = 30000;
const MAX_METADATA = 16 * 1024 * 1024; // manifest and locale JSON, not extension assets
class PackageError extends Error {}
const bad = () => { throw new PackageError('That isn\u2019t an extension Sultan can read.'); };

// A .crx is a .zip with a signature in front, so everything is found from the end of the file.
function unzip(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22 || buf.length > 200 * 1024 * 1024) bad();
  let end = buf.length - 22;
  const stop = Math.max(0, end - 65535);
  for (; end >= stop; end--) if (buf.readUInt32LE(end) === 0x06054b50 && end + 22 + buf.readUInt16LE(end + 20) === buf.length) break;
  if (end < stop || buf.readUInt16LE(end + 4) || buf.readUInt16LE(end + 6)) bad();
  const count = buf.readUInt16LE(end + 10), size = buf.readUInt32LE(end + 12);
  const central = end - size, shift = central - buf.readUInt32LE(end + 16);
  if (shift < 0 || count > MAX_FILES || count !== buf.readUInt16LE(end + 8)) bad();
  const files = new Map(), names = new Map();
  let at = central, total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || buf.readUInt32LE(at) !== 0x02014b50) bad();
    const flags = buf.readUInt16LE(at + 8), method = buf.readUInt16LE(at + 10);
    const crc = buf.readUInt32LE(at + 16), packed = buf.readUInt32LE(at + 20), plain = buf.readUInt32LE(at + 24);
    const nameLength = buf.readUInt16LE(at + 28), local = shift + buf.readUInt32LE(at + 42);
    const next = at + 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
    if (next > end || !nameLength || (flags & 1) || (method !== 0 && method !== 8)) bad();
    const raw = buf.subarray(at + 46, at + 46 + nameLength);
    const name = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    at = next;
    const directory = name.endsWith('/'), parts = (directory ? name.slice(0, -1) : name).split('/');
    if (parts.some(part => !part || part === '.' || part === '..' || /[\\:\x00-\x1f<>"|?*]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) bad();
    // Reject ambiguous file/folder names consistently on every platform.
    for (let j = 1; j <= parts.length; j++) {
      const current = parts.slice(0, j).join('/'), key = current.normalize('NFC').toLowerCase();
      const folder = j < parts.length || directory, seen = names.get(key);
      if (seen && (seen.name !== current || !folder || !seen.folder)) bad();
      names.set(key, { name: current, folder });
    }
    total += plain;
    if (total > MAX_BYTES || local + 30 > central || buf.readUInt32LE(local) !== 0x04034b50) bad();
    const localName = buf.readUInt16LE(local + 26), from = local + 30 + localName + buf.readUInt16LE(local + 28);
    if (from + packed > central || localName !== nameLength || !raw.equals(buf.subarray(local + 30, local + 30 + localName)) || method !== buf.readUInt16LE(local + 8) || flags !== buf.readUInt16LE(local + 6)) bad();
    if (!(flags & 8) && (crc !== buf.readUInt32LE(local + 14) || packed !== buf.readUInt32LE(local + 18) || plain !== buf.readUInt32LE(local + 22))) bad();
    const packedData = buf.subarray(from, from + packed);
    const data = method === 0 ? packedData : zlib.inflateRawSync(packedData, { maxOutputLength: Math.max(1, plain) });
    if (data.length !== plain || zlib.crc32(data) !== crc || (directory && plain)) bad();
    if (!directory) files.set(name, data);
  }
  if (at !== end) bad();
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
    fs.writeFileSync(file, data, { flag: 'wx' });
  }
}

function readJson(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_METADATA) bad();
    const data = Buffer.alloc(stat.size + 1);
    let at = 0;
    while (at < data.length) {
      const n = fs.readSync(fd, data, at, data.length - at, null);
      if (!n) break;
      at += n;
    }
    if (at !== stat.size) bad(); // file changed while being read
    return JSON.parse(data.subarray(0, at).toString('utf8').replace(/^\ufeff/, ''));
  } finally { fs.closeSync(fd); }
}
function readManifest(dir) {
  let m;
  try { m = readJson(path.join(dir, 'manifest.json')); } catch { bad(); }
  if (!m || typeof m !== 'object' || typeof m.name !== 'string' || typeof m.version !== 'string') bad();
  for (const key of ['permissions', 'optional_permissions', 'host_permissions', 'optional_host_permissions']) if (m[key] !== undefined && (!Array.isArray(m[key]) || m[key].some(p => typeof p !== 'string'))) bad();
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

