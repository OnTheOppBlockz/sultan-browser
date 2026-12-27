'use strict';
// Sync between PCs through a folder the user already syncs (OneDrive, Google Drive, Dropbox, a USB stick).
// Every PC writes only its own encrypted file and reads the others, so two PCs never overwrite each other.
// State: { key: [time of the last change, value or null when deleted] }. The latest change wins. A change to something that
// was synced before is always later than what was seen, so a wrong clock can't undo it.
// Deletions are remembered for good; an offline PC can return years later.
const crypto = require('node:crypto');
const { address } = require('./bookmarks.js');
const filterLists = require('./filter-lists');
const { cleanSet, MOST } = require('./saved-tabs');

const MAGIC = Buffer.from('SULTANSYNC1');
const text = (value, max) => String(value ?? '').slice(0, max);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const validRevision = (n) => Number.isSafeInteger(n) && n > 0 && n < Number.MAX_SAFE_INTEGER;

// An older client ignores unknown keys when merging, but a downgraded
// client may stamp previously-known keys as deleted. Require the live
// capability marker before accepting a saved-tabs entry from any snapshot.
const SAVED_CAP = 'v:saved-tabs', SAVED_VERSION = [1, true];
const supportsSaved = state => Array.isArray(state?.[SAVED_CAP]) && state[SAVED_CAP][0] === 1 && state[SAVED_CAP][1] === true;
const savedKey = name => 's:' + name.toLowerCase(); // exactly sameName's equivalence
const isSaved = key => key.startsWith('s:');
const cleanSaved = value => {
  // Unlike importing from a backup, a missing time must not become "now"
  // on each receiving PC. Dates must also be representable by Date.
  if (!validRevision(value?.at) || value.at > 8640000000000000) return null;
  try {
    const clean = cleanSet(value);
    const normalized = clean && cleanSet(clean); // normalize an edge-of-length name consistently
    // A sync revision is not a displayed backup date. Keep the validated
    // sender revision exactly, even when the receiving PC's clock is behind.
    return normalized && { ...normalized, at: value.at };
  } catch { return null; }
};
const validSavedKey = key => key.length > 2 && key.length <= 122 && key === key.toLowerCase();
function savedWinner(own, incoming) {
  if (!own || incoming[0] > own[0]) return incoming;
  if (incoming[0] < own[0]) return own;
  // At equal time prefer deletion, then a deterministic whole-set tie break.
  if (!own[1] || !incoming[1]) return !incoming[1] ? incoming : own;
  return JSON.stringify(incoming[1]) > JSON.stringify(own[1]) ? incoming : own;
}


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
  const add = (kind, x) => { if (!x || typeof x !== 'object') return; const v = shape[kind](x); if (v) out.set(keyOf(kind, v), v); };
  for (const f of favorites) add(f?.type === 'folder' ? 'd' : 'b', f);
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
  const deferred = new Set(lists.deferred || []);
  // (a plain counter instead of the time would tie when two PCs change the same password between two syncs, and the older one could win)
  // A login knows when it was changed. That counts, not when this PC found the folder again: otherwise an old password from a PC that was offline would win
  const after = (seen, changed) => {
    const time = Math.max(changed ? Math.min(changed, now) : now, seen + 1);
    if (!validRevision(time)) throw new Error('Sync revision exhausted');
    return time;
  };
  for (const [key, value] of current) {
    const old = state[key];
    if (old && same(old[1], value)) next[key] = old;
    else {
      const initial = value.updated || value.added || 1;
      next[key] = [old || !joining ? after(old ? old[0] : 0, value.updated) : validRevision(initial) ? initial : 1, value];
    }
  }
  for (const [key, old] of Object.entries(state)) {
    if (key === SAVED_CAP || isSaved(key)) continue;
    if (!current.has(key)) {
      // An item deferred because the local list was full was not deleted.
      next[key] = old[1] && !deferred.has(key) ? [after(old[0]), null] : old;
    }
  }
  // Treat omitted savedTabs as an unsupported list, not an empty list.
  if (Array.isArray(lists.savedTabs)) {
    next[SAVED_CAP] = SAVED_VERSION;
    const present = new Set(), known = supportsSaved(state) ? state : {};
    for (const value of lists.savedTabs) {
      const clean = cleanSaved(value);
      if (!clean) continue;
      const key = savedKey(clean.name);
      present.add(key);
      // The collection's own time counts, not the time an offline PC synced.
      // A genuine edit to an already-known live set must be causally newer,
      // even with a slow clock. Do not treat a normalized date alone as an
      // edit, or revive a tombstone with an older copy of a deleted set.
      const old = known[key];
      let revision = clean.at;
      if (old?.[1] && revision <= old[0] &&
          (old[1].name !== clean.name || !same(old[1].tabs, clean.tabs))) {
        revision = old[0] + 1;
        if (!validRevision(revision) || revision > 8640000000000000) throw new Error('Sync revision exhausted');
      }
      next[key] = savedWinner(next[key] || old, [revision, { ...clean, at: revision }]);
    }
    for (const [key, old] of Object.entries(known)) {
      if (!isSaved(key) || present.has(key)) continue;
      next[key] = old[1] && !deferred.has(key) ? [after(old[0]), null] : old;
    }
  } else if (supportsSaved(state)) {
    next[SAVED_CAP] = SAVED_VERSION;
    for (const [key, old] of Object.entries(state)) if (isSaved(key)) next[key] = old;
  }
  return next;
}

// Takes over newer changes from another PC. A PC that has just joined never loses entries to old deletions.
function merge(state, peer, joining) {
  const next = { ...state };
  const saved = supportsSaved(peer);
  if (!supportsSaved(state)) {
    delete next[SAVED_CAP];
    for (const key of Object.keys(next)) if (isSaved(key)) delete next[key];
  }
  if (saved) next[SAVED_CAP] = SAVED_VERSION;
  for (const [key, entry] of Object.entries(peer && typeof peer === 'object' ? peer : {})) {
    if (isSaved(key)) {
      if (!saved || !validSavedKey(key) || !Array.isArray(entry) || !validRevision(entry[0])) continue;
      const value = entry[1] === null ? null : cleanSaved(entry[1]);
      if (entry[1] !== null && (!value || value.at !== entry[0] || savedKey(value.name) !== key)) continue;
      // Do not resurrect a saved set just because this PC is newly joining.
      next[key] = savedWinner(next[key], [entry[0], value]);
      continue;
    }
    if (!/^[bdlwrf]:/.test(key) || !Array.isArray(entry) || !validRevision(entry[0])) continue;
    const time = entry[0];
    const value = entry[1] && typeof entry[1] === 'object' ? shape[key[0]](entry[1]) : null;
    if (entry[1] !== null && (!value || keyOf(key[0], value) !== key)) continue;
    const own = next[key];
    if (joining && !value && own?.[1]) {
      const revived = Math.max(own[0], time + 1);
      if (!validRevision(revived)) throw new Error('Sync revision exhausted');
      next[key] = [revived, own[1]];
    }
    else if (!own || time > own[0] || (time === own[0] && JSON.stringify(value) > JSON.stringify(own[1]))) next[key] = [time, value];
  }
  return next;
}

// A joining PC preserves only what it already had locally. Reconcile all
// peer snapshots with one another first so the result does not depend on
// their iteration order or mistake a peer entry for a local one.
function mergePeers(state, peers, joining) {
  if (!joining) return peers.reduce((next, peer) => merge(next, peer, false), state);
  const remote = peers.reduce((next, peer) => merge(next, peer, false), {});
  return merge(state, remote, true);
}

// Turns the state back into lists. Local extras (thumbnails, order) stay as they are.
function apply(state, { favorites, logins, watchLater, ownRules = [], ownLists = [], savedTabs }) {
  const deferred = [];
  const update = (list, kinds, kindOf, newFirst = false, limit = Infinity) => {
    const left = new Map(Object.entries(state).filter(([key, entry]) => kinds.includes(key[0]) && entry[1]));
    const kept = [];
    for (const x of list) {
      const key = keyOf(kindOf(x), x);
      if (left.has(key)) { kept.push({ ...x, ...left.get(key)[1] }); left.delete(key); }
      else if (!state[key]) kept.push({ ...x }); // not something sync handles
    }
    const added = [];
    for (const [key, entry] of left) {
      if (kept.length + added.length >= limit) deferred.push(key);
      else added.push({ ...entry[1] });
    }
    return newFirst ? [...added, ...kept] : [...kept, ...added];
  };
  const next = update(favorites, 'bd', f => (f.type === 'folder' ? 'd' : 'b'));
  // Two PCs can move folders into each other, or one can delete the folder the other just filled
  const folders = new Map(next.filter(f => f.type === 'folder').map(f => [f.id, f]));
  // Once a folder's path is known to reach a root, later items can reuse
  // that result. Repairs only remove parent links, never introduce new ones.
  const rooted = new Set();
  for (const f of next) {
    const seen = new Set([f.id]);
    // Local extras can contain an ID belonging to a different folder.
    // In that unusual case preserve the original full-chain check.
    const reuse = !folders.has(f.id) || folders.get(f.id) === f;
    const visited = [];
    let valid = true;
    for (let at = f.folderId; at; at = folders.get(at).folderId) {
      if (seen.has(at) || !folders.has(at)) { f.folderId = ''; valid = false; break; }
      if (reuse && rooted.has(at)) break;
      seen.add(at); visited.push(at);
    }
    if (valid) for (const at of visited) rooted.add(at);
    if (folders.get(f.id) === f) rooted.add(f.id);
  }
  // Existing local items are not displaced just because incoming lists exceed
  // their capacity. Deferred entries remain in the encrypted sync state.
  const result = { favorites: next, logins: update(logins, 'l', () => 'l'), watchLater: update(watchLater, 'w', () => 'w', true, 500),
    ownRules: update(ownRules.map(line => ({ line })), 'r', () => 'r', false, 5000).map(x => x.line),
    ownLists: update(ownLists.map(url => ({ url })), 'f', () => 'f', false, 20).map(x => x.url), deferred };
  if (Array.isArray(savedTabs)) {
    const left = new Map(), kept = [];
    if (supportsSaved(state)) {
      for (const [key, entry] of Object.entries(state)) if (isSaved(key) && entry[1]) left.set(key, entry[1]);
    }
    // Preserve visible local sets before choosing which remote sets fit.
    // The full winning version stays in the encrypted state if deferred.
    const seen = new Set();
    for (const raw of savedTabs) {
      const set = cleanSaved(raw);
      if (!set) continue;
      const key = savedKey(set.name);
      if (seen.has(key)) continue;
      seen.add(key);
      if (left.has(key)) { kept.push(left.get(key)); left.delete(key); }
      else if (!supportsSaved(state) || !state[key]) kept.push(set);
    }
    const newest = (a, b) => b.at - a.at || (savedKey(a.name) < savedKey(b.name) ? -1 : savedKey(a.name) > savedKey(b.name) ? 1 : 0);
    for (const set of [...left.values()].sort(newest)) {
      if (kept.length >= MOST) deferred.push(savedKey(set.name));
      else kept.push(set);
    }
    result.savedTabs = kept.sort(newest);
  }
  return result;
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
module.exports = { stamp, merge, mergePeers, apply, seal, open };
