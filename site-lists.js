'use strict';
// Which sites are scams and which are for adults. The lists are downloaded and checked on this PC, so nobody
// learns which sites you visit. Only short fingerprints of the names are kept: small, fast, and unreadable on disk.
const fs = require('node:fs');
const crypto = require('node:crypto');
const { domainToASCII } = require('node:url');
let domainOf = null;
try { domainOf = require('tldts-experimental').getDomain; } catch { /* same optional package as main.js */ }
const MAX_ENTRIES = 4_000_000;
const MAX_TEXT = 128 * 1024 * 1024;
const MAGIC = Buffer.from('SULSITE2');
const HEADER = MAGIC.length + 4 + 32; // entry count + SHA-256 of the entire payload
const BASE = 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/'; // GPL-3.0, used as data like EasyList
const DAY = 24 * 60 * 60 * 1000;
const SOURCES = {
  scam: { urls: [BASE + 'fake-onlydomains.txt', BASE + 'tif.medium-onlydomains.txt'], age: DAY }, // new ones appear every day
  adult: { urls: [BASE + 'nsfw-onlydomains.txt'], age: 7 * DAY },
};

// 53 bits: with 600,000 names, a wrong match is a one in ten billion chance per lookup
function print(name) {
  let a = 0x9e3779b9, b = 0x85ebca6b;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    a = Math.imul(a ^ c, 0x5bd1e995); a ^= a >>> 15;
    b = Math.imul(b ^ c, 0x1b873593); b ^= b >>> 13;
  }
  a = Math.imul(a ^ (b >>> 7), 0xc2b2ae35); a ^= a >>> 16;
  b = Math.imul(b ^ (a >>> 9), 0xcc9e2d51); b ^= b >>> 16;
  return (b & 0x1fffff) * 4294967296 + (a >>> 0);
}
function hostName(raw) {
  if (typeof raw !== 'string' || raw.length > 254 || /[\s/\\:@?#]/.test(raw)) return '';
  let name = raw.toLowerCase().replace(/\.$/, '');
  if (/[^\x00-\x7f]/.test(name)) {
    try { name = domainToASCII(name); } catch { return ''; }
  }
  if (name.length > 253 || !name.includes('.') || !/^[a-z0-9.-]+$/.test(name) ||
      /^\d+$/.test(name.slice(name.lastIndexOf('.') + 1))) return '';
  if (name.split('.').some(label => !label.length || label.length > 63 || label.startsWith('-') || label.endsWith('-'))) return '';
  return name;
}
function registrable(name, getDomain) {
  if (!getDomain) return name.slice(Math.max(0, name.lastIndexOf('.', name.lastIndexOf('.') - 1) + 1));
  try { return getDomain(name, { allowPrivateDomains: true }) || ''; } catch { return ''; }
}
function build(texts, getDomain = domainOf) {
  const out = [];
  let total = 0;
  for (const text of texts) {
    if (typeof text !== 'string' || (total += text.length) > MAX_TEXT) throw Error('site list text is too large or invalid');
    let valid = 0;
    for (let start = 0; start < text.length;) {
      const end = text.indexOf('\n', start);
      const name = hostName(text.slice(start, end < 0 ? text.length : end).trim());
      start = end < 0 ? text.length : end + 1;
      if (!name || !registrable(name, getDomain)) continue;
      if (out.length >= MAX_ENTRIES) throw Error('too many site list entries');
      out.push(print(name));
      valid++;
    }
    if (!valid) throw Error('site list source contains no valid names');
  }
  const sorted = Float64Array.from(out).sort();
  let n = 0;
  for (const value of sorted) if (!n || sorted[n - 1] !== value) sorted[n++] = value;
  return n === sorted.length ? sorted : sorted.slice(0, n);
}
function has(list, host, getDomain = domainOf) {
  const full = hostName(host);
  if (!full) return false;
  const lowest = registrable(full, getDomain);
  if (!lowest || (full !== lowest && !full.endsWith('.' + lowest))) return false;
  for (let name = full; name.includes('.') && name.length >= lowest.length; name = name.slice(name.indexOf('.') + 1)) {
    const want = print(name);
    let lo = 0, hi = list.length - 1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid] === want) return true; if (list[mid] < want) lo = mid + 1; else hi = mid - 1; }
    if (name === lowest) break;
  }
  return false;
}

// A cache is only usable if it contains complete, finite, ordered fingerprints.
// The production minimum is also used for reading; test fixtures can be tiny.
function validList(list, min) {
  if (!(list instanceof Float64Array) || list.length < min || list.length > MAX_ENTRIES) return false;
  let previous = -1;
  for (const n of list) {
    if (!Number.isSafeInteger(n) || n < previous || n < 0) return false;
    previous = n;
  }
  return true;
}

// New files are separate from legacy raw arrays, so older Sultan never mistakes a framed
// cache for raw fingerprints. Preserve a verified previous copy for offline restart.
function encode(list, kind) {
  const payload = Buffer.allocUnsafe(list.length * 8);
  for (let i = 0; i < list.length; i++) payload.writeDoubleLE(list[i], i * 8);
  const header = Buffer.alloc(HEADER);
  MAGIC.copy(header);
  header.writeUInt32LE(list.length, MAGIC.length);
  crypto.createHash('sha256').update(kind + '\0').update(payload).digest().copy(header, MAGIC.length + 4);
  return Buffer.concat([header, payload]);
}
function decode(raw, min, kind) {
  if (raw.length < HEADER || !raw.subarray(0, MAGIC.length).equals(MAGIC)) return null;
  const count = raw.readUInt32LE(MAGIC.length);
  if (count < min || count > MAX_ENTRIES || raw.length !== HEADER + count * 8) return null;
  const payload = raw.subarray(HEADER);
  if (!crypto.timingSafeEqual(raw.subarray(MAGIC.length + 4, HEADER), crypto.createHash('sha256').update(kind + '\0').update(payload).digest())) return null;
  const list = new Float64Array(count);
  for (let i = 0; i < count; i++) list[i] = payload.readDoubleLE(i * 8);
  return validList(list, min) ? list : null;
}
function readBounded(name, max) {
  const size = fs.statSync(name).size;
  if (size > max) throw Error('site list cache too large');
  const raw = fs.readFileSync(name);
  if (raw.length !== size) throw Error('site list cache changed while reading');
  return raw;
}

// file(kind) supplies separate paths for legacy, verified and previous files; all have
// the same sites-<word>.bin naming as the legacy cache. Only trusted, complete in-memory
// lists can replace the verified cache. Older raw data is provisional and refreshed.
function create({ file, save, fetchText, make = build }) {
  const lists = {}, verified = {}, persisted = {};
  const test = process.env.SULTAN_SITE_LISTS ? JSON.parse(process.env.SULTAN_SITE_LISTS) : null;
  const min = test ? 1 : 5000;
  const primary = kind => file(kind + '_verified');
  const backup = kind => file(kind + '_previous');
  for (const kind of Object.keys(SOURCES)) {
    for (const name of [primary(kind), backup(kind)]) {
      try {
        const list = decode(readBounded(name, HEADER + MAX_ENTRIES * 8), min, kind);
        if (list) { lists[kind] = list; verified[kind] = list; persisted[kind] = name === primary(kind); break; }
      } catch { /* absent or unreadable */ }
    }
    if (lists[kind] || fs.existsSync(primary(kind)) || fs.existsSync(backup(kind))) continue;
    try {
      const raw = readBounded(file(kind), MAX_ENTRIES * 8);
      if (raw.length % 8) continue;
      const list = new Float64Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
      if (validList(list, min)) lists[kind] = list; // no checksum: use provisionally, always try refresh
    } catch { /* first start */ }
  }
  let pending = null;
  async function refresh() {
    let ok = true;
    for (const [kind, { urls, age }] of Object.entries(SOURCES)) {
      const from = test ? test[kind] || [] : urls;
      if (test && !from.length) continue;
      try {
        const elapsed = Date.now() - fs.statSync(primary(kind)).mtimeMs;
        if (persisted[kind] && elapsed >= 0 && elapsed < age) continue;
      } catch { /* no saved list */ }
      try {
        const texts = await Promise.all(from.map(fetchText));
        if (texts.some(text => typeof text !== 'string' || !text.trim()) ||
            texts.reduce((n, text) => n + text.length, 0) > MAX_TEXT) throw Error('site list text is empty or too large');
        const fresh = await make(texts);
        if (!validList(fresh, min)) throw Error('list is incomplete');
        // A major shrink can be a successfully returned but truncated download.
        // Keep the verified generation for investigation rather than silently dropping protection.
        if (verified[kind]?.length >= 100 && fresh.length < verified[kind].length * 0.75) throw Error('site list shrank unexpectedly');
        const current = encode(fresh, kind);
        try {
          // A first successful generation has two copies too. If either save fails,
          // keep the prior in-memory generation and allow another refresh.
          await save(backup(kind), verified[kind] ? encode(verified[kind], kind) : current);
          await save(primary(kind), current);
        } catch (err) {
          if (!lists[kind]) lists[kind] = fresh;
          persisted[kind] = false;
          throw err;
        }
        lists[kind] = fresh;
        verified[kind] = fresh;
        persisted[kind] = true;
      } catch (e) { ok = false; console.error('The list of ' + kind + ' sites could not be refreshed:', e.message); }
    }
    return ok;
  }
  return {
    kind: host => Object.keys(SOURCES).find(kind => lists[kind] && has(lists[kind], host)) || '',
    refresh() {
      if (!pending) pending = refresh().finally(() => { pending = null; });
      return pending;
    },
  };
}
module.exports = { create, build, has, print };
