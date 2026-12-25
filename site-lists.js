'use strict';
// Which sites are scams and which are for adults. The lists are downloaded and checked on this PC, so nobody
// learns which sites you visit. Only short fingerprints of the names are kept: small, fast, and unreadable on disk.
const fs = require('node:fs');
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
function build(texts) {
  const out = [];
  for (const text of texts) for (const line of text.split('\n')) {
    const name = line.trim().toLowerCase();
    if (/^[a-z0-9_.-]+\.[a-z0-9-]+$/.test(name) && !/^[\d.]+$/.test(name)) out.push(print(name));
  }
  return Float64Array.from(out).sort();
}
function has(list, host) {
  for (let name = host; name.includes('.'); name = name.slice(name.indexOf('.') + 1)) {
    const want = print(name);
    let lo = 0, hi = list.length - 1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid] === want) return true; if (list[mid] < want) lo = mid + 1; else hi = mid - 1; }
  }
  return false;
}

// file(kind) is where a list is kept; fetchText(url) downloads it. SULTAN_SITE_LISTS (tests): {"scam":[urls],"adult":[urls]}
function create({ file, save, fetchText, make = build }) {
  const lists = {};
  const test = process.env.SULTAN_SITE_LISTS ? JSON.parse(process.env.SULTAN_SITE_LISTS) : null;
  for (const kind of Object.keys(SOURCES)) {
    try { const raw = fs.readFileSync(file(kind)); lists[kind] = new Float64Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength - (raw.byteLength % 8))); } catch { /* first start */ }
  }
  return {
    kind: (host) => Object.keys(SOURCES).find((kind) => lists[kind] && has(lists[kind], host)) || '',
    async refresh() { // false: at least one is still missing or old
      let ok = true;
      for (const [kind, { urls, age }] of Object.entries(SOURCES)) {
        try {
          if (lists[kind] && Date.now() - fs.statSync(file(kind)).mtimeMs < age) continue;
        } catch { /* no saved list */ }
        try {
          const fresh = await make(await Promise.all((test ? test[kind] || [] : urls).map(fetchText)));
          if (!test && fresh.length < 5000) throw new Error('list is too short');
          lists[kind] = fresh;
          save(file(kind), Buffer.from(fresh.buffer));
        } catch (e) { ok = false; console.error('The list of ' + kind + ' sites could not be refreshed:', e.message); }
      }
      return ok;
    },
  };
}
module.exports = { create, build, has, print };
