'use strict';
// Reads extension packages (.zip and .crx) and answers questions about their manifest. No Electron in here.
const fs = require('node:fs');
const path = require('node:path');
const replaceFile = require('./replace-file');
const zlib = require('node:zlib');

const MAX_BYTES = 400 * 1024 * 1024, MAX_FILES = 30000;
const MAX_METADATA = 16 * 1024 * 1024; // manifest and locale JSON, not extension assets
// The maker's own manifest, while manifest.json holds the smaller one you chose. Never taken from a package.
const ORIGINAL = 'sultan-manifest.json';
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
    if (name.slice(root.length).toLowerCase() === ORIGINAL) continue;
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
const original = (dir) => (fs.existsSync(path.join(dir, ORIGINAL)) ? ORIGINAL : 'manifest.json');
function readManifest(dir) {
  let m;
  try { m = readJson(path.join(dir, original(dir))); } catch { bad(); }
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
// Host permission paths and ports do not restrict Sultan's HTTP(S) host access.
function siteScope(pattern) {
  if (pattern === '<all_urls>') return { schemes: ['http', 'https'], host: '*' };
  if (typeof pattern !== 'string') return null;
  const p = /^(\*|https?):\/\/(\*|(?:\*\.)?[^/*]+)(\/.*)$/.exec(pattern);
  if (!p) return null;
  const host = p[2].replace(/:\d+$/, '');
  if (host !== '*') {
    const name = host.startsWith('*.') ? host.slice(2) : host;
    try {
      // Only a valid canonical hostname, not a credential, extra wildcard or port.
      if (!name || name.includes('*') || new URL('http://' + name + '/').hostname !== name) return null;
    } catch { return null; }
  }
  return { schemes: p[1] === '*' ? ['http', 'https'] : [p[1]], host };
}
function coversHost(granted, requested) {
  if (granted === '*' || granted === requested) return true;
  if (!granted.startsWith('*.') || requested === '*') return false;
  const name = requested.startsWith('*.') ? requested.slice(2) : requested;
  return name === granted.slice(2) || name.endsWith(granted.slice(1));
}
function coversSites(patterns, requested) {
  const want = siteScope(requested);
  if (!want) return false;
  const grants = patterns.map(siteScope).filter(Boolean);
  return want.schemes.every(scheme => grants.some(g => g.schemes.includes(scheme) && coversHost(g.host, want.host)));
}
function matches(pattern, url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  const scope = siteScope(pattern);
  return !!scope && scope.schemes.includes(u.protocol.slice(0, -1)) && coversHost(scope.host, u.hostname);
}
const allowsHost = (m, url) => hostPatterns(m).some(p => matches(p, url));
// Potential declared access, including content scripts and optional hosts. Keep unsupported
// declarations visible in the install warning; they do not confer access in the wrapper.
function reach(m) {
  const all = [...hostPatterns(m), ...list(m.optional_host_permissions), ...(Array.isArray(m.content_scripts) ? m.content_scripts : []).flatMap(c => list(c && c.matches))];
  if (all.some(p => siteScope(p)?.host === '*')) return 'all';
  return [...new Set(all.map(p => siteScope(p)?.host ?? p))];
}

/* ---- less than it asks for: only some sites, and without single permissions ---- */
const SWITCHES = ['cookies', 'tabs', 'webNavigation', 'activeTab', 'clipboardRead', 'contextMenus', 'notifications', 'downloads'];
// Without these the engine would leave out a whole function and the extension may not even start.
// Sultan answers them itself, so extension-calls.js refuses them instead.
const ANSWERED = ['cookies', 'webNavigation', 'contextMenus', 'notifications', 'downloads'];
// "https://www.Example.com/page" -> "example.com"; '' when it is no site
function siteName(text) {
  const s = String(text).trim();
  if (!s || s.length > 300 || /[\s*]/.test(s)) return '';
  try { const u = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : 'https://' + s); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\.(?=.*\.)/, '').replace(/\.$/, '') : ''; } catch { return ''; }
}
// What you chose, or null for everything it asks for. sites: null = every site it asks for
function cleanLimits(l) {
  if (!l || typeof l !== 'object') return null;
  const sites = Array.isArray(l.sites) ? [...new Set(l.sites.slice(0, 200).map(siteName).filter(Boolean))] : null;
  const off = SWITCHES.filter((p) => Array.isArray(l.off) && l.off.includes(p));
  return sites || off.length ? { sites, off } : null;
}
// The part of a pattern that lies on the chosen sites and the addresses under them
function onSites(pattern, sites) {
  const scope = siteScope(pattern);
  if (!scope) return []; // file: and the like
  return sites.flatMap((site) => {
    const under = /^[\d.]+$|^\[/.test(site) ? site : '*.' + site;
    if (coversHost(under, scope.host)) return [pattern];
    if (!coversHost(scope.host, under)) return [];
    const p = pattern === '<all_urls>' ? ['', '*', '/*'] : /^(\*|https?):\/\/[^/]+(\/.*)$/.exec(pattern);
    return [p[1] + '://' + under + p[2]];
  });
}
// The smaller manifest. `own` is for Sultan's own checks, the other one for the engine.
function narrow(m, limits, own = false) {
  if (!limits) return m;
  const out = { ...m };
  const gone = limits.off.filter((p) => own || !ANSWERED.includes(p));
  if (m.permissions) out.permissions = list(m.permissions).filter((p) => !gone.includes(p) && !(limits.sites && siteScope(p)));
  if (limits.sites) {
    const cut = (patterns) => [...new Set(list(patterns).flatMap((p) => onSites(p, limits.sites)))];
    out.host_permissions = cut(hostPatterns(m));
    delete out.optional_host_permissions;
    if (Array.isArray(m.content_scripts)) out.content_scripts = m.content_scripts.map((c) => ({ ...c, matches: cut(c && c.matches) })).filter((c) => c.matches.length);
  }
  return out;
}
// The engine reads manifest.json: write it anew before every start of the extension
function limitManifest(dir, limits) {
  const kept = path.join(dir, ORIGINAL), used = path.join(dir, 'manifest.json');
  const put = (file, text) => { fs.writeFileSync(file + '.tmp', text, { flush: true }); replaceFile(file + '.tmp', file); };
  if (!fs.existsSync(kept)) { if (!limits) return; put(kept, fs.readFileSync(used)); }
  put(used, limits ? JSON.stringify(narrow(readJson(kept), limits)) : fs.readFileSync(kept));
}
module.exports = { SWITCHES, cleanLimits, narrow, limitManifest, unpack, unzip, readManifest, hostPatterns, allowsHost, matches, coversSites, reach, PackageError };
