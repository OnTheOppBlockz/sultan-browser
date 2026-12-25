'use strict';
// Sync between PCs through a folder the user already syncs (OneDrive, Google Drive, Dropbox, a USB stick).
// Every PC writes only its own encrypted file and reads the others, so two PCs never overwrite each other.
// State: { key: [time of the last change, value or null when deleted] }. The latest change wins.
// shortcut: deletions are remembered for good, prune them if sync files ever get large.
const crypto = require('node:crypto');
const { address } = require('./bookmarks.js');
const filterLists = require('./filter-lists');

const MAGIC = Buffer.from('SULTANSYNC1');
const text = (value, max) => String(value ?? '').slice(0, max);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Rebuilds an entry from known fields only. Anything invalid gives null.
const shape = {
  b: x => address(x.url) && { url: x.url, title: text(x.title, 200), folderId: text(x.folderId, 64) },
  d: x => typeof x.id === 'string' && /^[\w-]{1,64}$/.test(x.id) && { type: 'folder', id: x.id, title: text(x.title, 200), folderId: text(x.folderId, 64) },
  l: x => /^https?:\/\//.test(x.origin) && typeof x.password === 'string' && { origin: text(x.origin, 300), username: text(x.username, 200), password: x.password.slice(0, 500), updated: Number(x.updated) || 1 },
  w: x => address(x.url) && { title: text(x.title, 140), url: x.url, added: Number(x.added) || 1 },
  // your own ad-block rules and list addresses
  r: x => filterLists.rules([x.line])[0] === x.line && { line: x.line },
  f: x => filterLists.addresses([x.url])[0] === x.url && { url: x.url },
};
const id = { b: x => x.url, d: x => x.id, l: x => JSON.stringify([x.origin, x.username]), w: x => x.url, r: x => x.line, f: x => x.url };
const keyOf = (kind, x) => kind + ':' + id[kind](x);

function collect({ favorites, logins, watchLater, ownRules = [], ownLists = [] }) {
  const out = new Map();
  const add = (kind, x) => { const v = shape[kind](x); if (v) out.set(keyOf(kind, v), v); };
  for (const f of favorites) add(f.type === 'folder' ? 'd' : 'b', f);
  for (const l of logins) add('l', l);
  for (const w of watchLater) add('w', w);
  for (const line of ownRules) add('r', { line });
  for (const url of ownLists) add('f', { url });
  return out;
}

// Notes what changed on this PC since the last sync.
function stamp(state, lists, now) {
  const joining = !Object.keys(state).length;
  const current = collect(lists), next = {};
  for (const [key, value] of current) {
    const old = state[key];
    if (old && same(old[1], value)) next[key] = old;
    else next[key] = [old ? Math.max(now, old[0] + 1) : joining ? value.updated || value.added || 1 : now, value];
  }
  for (const [key, old] of Object.entries(state)) {
    if (!current.has(key)) next[key] = old[1] ? [Math.max(now, old[0] + 1), null] : old;
  }
  return next;
}

// Takes over newer changes from another PC. A PC that has just joined never loses entries to old deletions.
function merge(state, peer, joining) {
  const next = { ...state };
  for (const [key, entry] of Object.entries(peer && typeof peer === 'object' ? peer : {})) {
    if (!/^[bdlwrf]:/.test(key) || !Array.isArray(entry) || !Number.isSafeInteger(entry[0])) continue;
    const time = entry[0];
    const value = entry[1] && typeof entry[1] === 'object' ? shape[key[0]](entry[1]) : null;
    if (entry[1] !== null && (!value || keyOf(key[0], value) !== key)) continue;
    const own = next[key];
    if (joining && !value && own?.[1]) next[key] = [Math.max(own[0], time + 1), own[1]];
    else if (!own || time > own[0] || (time === own[0] && JSON.stringify(value) > JSON.stringify(own[1]))) next[key] = [time, value];
  }
  return next;
}

// Turns the state back into lists. Local extras (thumbnails, order) stay as they are.
function apply(state, { favorites, logins, watchLater, ownRules = [], ownLists = [] }) {
  const update = (list, kinds, kindOf, newFirst) => {
    const left = new Map(Object.entries(state).filter(([key, entry]) => kinds.includes(key[0]) && entry[1]));
    const kept = [];
    for (const x of list) {
      const key = keyOf(kindOf(x), x);
      if (left.has(key)) { kept.push({ ...x, ...left.get(key)[1] }); left.delete(key); }
      else if (!state[key]) kept.push(x); // not something sync handles
    }
    const added = [...left.values()].map(entry => ({ ...entry[1] }));
    return newFirst ? [...added, ...kept] : [...kept, ...added];
  };
  const next = update(favorites, 'bd', f => (f.type === 'folder' ? 'd' : 'b'));
  // Two PCs can move folders into each other, or one can delete the folder the other just filled
  const folders = new Map(next.filter(f => f.type === 'folder').map(f => [f.id, f]));
  for (const f of next) {
    const seen = new Set([f.id]);
    for (let at = f.folderId; at; at = folders.get(at).folderId) {
      if (seen.has(at) || !folders.has(at)) { f.folderId = ''; break; }
      seen.add(at);
    }
  }
  return { favorites: next, logins: update(logins, 'l', () => 'l'), watchLater: update(watchLater, 'w', () => 'w', true).slice(0, 500),
    ownRules: update(ownRules.map(line => ({ line })), 'r', () => 'r').map(x => x.line), ownLists: update(ownLists.map(url => ({ url })), 'f', () => 'f').map(x => x.url) };
}

// The code has 160 random bits, so it needs no slow password hashing.
const keyFrom = code => Buffer.from(crypto.hkdfSync('sha256', code, MAGIC, 'sultan sync file', 32));
function seal(code, state) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyFrom(code), iv);
  c.setAAD(MAGIC);
  const body = Buffer.concat([c.update(JSON.stringify(state)), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]);
}
function open(code, file) {
  const m = MAGIC.length;
  if (file.length < m + 28 || !file.subarray(0, m).equals(MAGIC)) throw new Error('format');
  const d = crypto.createDecipheriv('aes-256-gcm', keyFrom(code), file.subarray(m, m + 12), { authTagLength: 16 });
  d.setAAD(MAGIC);
  d.setAuthTag(file.subarray(m + 12, m + 28));
  return JSON.parse(Buffer.concat([d.update(file.subarray(m + 28)), d.final()]));
}
module.exports = { stamp, merge, apply, seal, open };
