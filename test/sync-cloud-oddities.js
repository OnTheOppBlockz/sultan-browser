'use strict';
// Real encrypted snapshots and real temporary folders; only Electron IPC and the
// vault/session boundary are substituted. Run: node --test test/sync-cloud-oddities.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const sync = require('../sync');
const { cleanSet } = require('../saved-tabs');

const code = 'synthetic-only-cloud-fixture-code';
const day = 86400000;
const fav = name => ({ url: 'https://fixture.test/' + name, title: name, folderId: '' });
const tabs = (name, at, title) => ({ name, at, tabs: [{ url: 'https://fixture.test/' + title, title }] });
const views = (favorites = [], savedTabs = []) => ({ favorites, logins: [], watchLater: [], ownRules: [], ownLists: [], savedTabs });
const peer = (favorites, savedTabs = [], at = Date.now()) => sync.stamp({}, views(favorites, savedTabs), at);
const copy = v => JSON.parse(JSON.stringify(v));
const savedKey = name => 's:' + name.toLowerCase();
const byName = (list, name) => list.find(x => x.name === name);

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sultan-oddities-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'cloud');
  await fs.mkdir(folder);
  const own = path.join(folder, 'sultan-fixture.sultansync');
  const handlers = new Map(), original = Module._load;
  let controller;
  try {
    Module._load = function (request, ...args) {
      if (request === 'electron') return { ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, dialog: {} };
      return original.call(this, request, ...args);
    };
    delete require.cache[require.resolve('../folder-sync')];
    controller = require('../folder-sync');
  } finally { Module._load = original; }
  const token = {};
  const ctx = { unlocked: token, fromUI: () => true, mainWin: null,
    ...views(), syncData: { folder, code, id: 'fixture', state: {} } };
  const capture = () => ({ ...copy(views(ctx.favorites, ctx.savedTabs)), logins: copy(ctx.logins),
    watchLater: copy(ctx.watchLater), ownRules: copy(ctx.ownRules), ownLists: copy(ctx.ownLists), syncData: ctx.syncData });
  const control = controller(ctx, {
    LIMIT: 4 * 1024 * 1024, failure: message => new Error(message),
    current: got => got === token && ctx.unlocked === token, json: JSON.stringify,
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b), capture,
    mergeLists: before => ({ ...before, deferred: ctx.syncData.deferred || [] }),
    saveState: (draft, got) => { assert.equal(got, token); Object.assign(ctx, draft); }
  });
  const put = async (name, state) => fs.writeFile(path.join(folder, name), sync.seal(code, state));
  const run = async () => { const result = await control.syncNow(); assert.equal(result.ok, true, result.error); return result.status; };
  const readOwn = async () => sync.open(code, await fs.readFile(own));
  return { root, folder, own, ctx, put, run, readOwn, control, status: () => handlers.get('sync:status')({}) };
}

test('conflicted copies before the extension and duplicate ciphertext merge once', async t => {
  const f = await fixture(t);
  await f.put('sultan-pc (1).sultansync', peer([fav('one')]));
  await f.put('sultan-pc-PC2 conflict.sultansync', peer([fav('two')]));
  await fs.copyFile(path.join(f.folder, 'sultan-pc (1).sultansync'), path.join(f.folder, 'sultan-pc (2).sultansync'));
  await f.run(); assert.deepEqual(f.ctx.favorites.map(x => x.title).sort(), ['one', 'two']);
  const initial = await f.readOwn();
  await f.run(); assert.deepEqual(await f.readOwn(), initial);
});

test('cloud conflict suffix after the extension is recognized, staging and other files are ignored', async t => {
  const f = await fixture(t);
  await f.put('sultan-pc.sultansync (1)', peer([fav('one')]));
  await f.put('sultan-pc.sultansync-PC2 conflict', peer([fav('two')]));
  await f.put('sultan-pc.sultansync.deadbeef.tmp', peer([fav('staging')]));
  await f.put('unrelated.txt', peer([fav('unrelated')]));
  const status = await f.run();
  assert.equal(status.error, '');
  assert.deepEqual(f.ctx.favorites.map(x => x.title).sort(), ['one', 'two']);
});

test('half-written and zero-byte files are retried; neither deletes existing data', async t => {
  const f = await fixture(t), name = 'sultan-peer.sultansync', file = path.join(f.folder, name);
  const state = peer([fav('old'), fav('second')]), encoded = sync.seal(code, state);
  f.ctx.favorites = [fav('local')]; await f.run();
  await fs.writeFile(file, encoded.subarray(0, Math.floor(encoded.length / 2)));
  assert.notEqual((await f.run()).error, '');
  assert.deepEqual(f.ctx.favorites.map(x => x.title), ['local']);
  await fs.writeFile(file, Buffer.alloc(0));
  assert.notEqual((await f.run()).error, '');
  assert.deepEqual(f.ctx.favorites.map(x => x.title), ['local']);
  await fs.writeFile(file, encoded);
  assert.equal((await f.run()).error, '');
  assert.deepEqual(f.ctx.favorites.map(x => x.title).sort(), ['local', 'old', 'second']);
  await fs.writeFile(file, Buffer.alloc(0));
  assert.notEqual((await f.run()).error, '');
  assert.deepEqual(f.ctx.favorites.map(x => x.title).sort(), ['local', 'old', 'second']);
  await fs.writeFile(file, encoded);
  assert.equal((await f.run()).error, '');
  assert.deepEqual(f.ctx.favorites.map(x => x.title).sort(), ['local', 'old', 'second']);
});

test('an older cloud version cannot resurrect an enrolled PC deletion or undo its edit', async t => {
  const f = await fixture(t), name = 'sultan-peer.sultansync', at = Date.now() - 500;
  const old = peer([fav('dead'), fav('kept')], [tabs('Gone', at, 'before'), tabs('Work', at, 'before')]);
  await f.put(name, old); await f.run();
  f.ctx.favorites = [{ ...fav('kept'), title: 'edited' }]; f.ctx.savedTabs = [tabs('Work', Date.now(), 'edited')];
  await f.run();
  const after = await f.readOwn();
  assert.equal(after['b:https://fixture.test/dead'][1], null);
  assert.equal(after['s:gone'][1], null);
  await f.put(name, old); await f.put('sultan-peer (1).sultansync', old);
  await f.run();
  assert.deepEqual(f.ctx.favorites.map(x => x.title), ['edited']);
  assert.deepEqual(f.ctx.savedTabs.map(x => x.tabs[0].title), ['edited']);
  assert.deepEqual(await f.readOwn(), after);
});

test('day-long folder absence retains local edits and replaces even a rolled-back own file', async t => {
  const f = await fixture(t);
  f.ctx.favorites = [fav('old')]; await f.run();
  const stale = await fs.readFile(f.own);
  const moved = path.join(f.root, 'offline');
  await fs.rename(f.folder, moved);
  f.ctx.favorites = [fav('new')];
  const absent = await f.control.syncNow();
  assert.equal(absent.ok, false);
  assert.deepEqual(f.ctx.favorites.map(x => x.title), ['new']);
  await fs.rename(moved, f.folder);
  await f.run();
  const updated = await f.readOwn();
  assert.equal(updated['b:https://fixture.test/old'][1], null);
  assert.equal(updated['b:https://fixture.test/new'][1].title, 'new');
  await fs.writeFile(f.own, stale);
  await f.run();
  assert.deepEqual(await f.readOwn(), updated);
  assert.deepEqual(f.ctx.favorites.map(x => x.title), ['new']);
});

test('authenticated saved-tab set from PC one year ahead survives reception and repeat sync', async t => {
  const f = await fixture(t), future = Date.now() + 365 * day;
  // Peer snapshot as recorded on the fast PC, not sanitized using our clock.
  const value = tabs('Work', future, 'future');
  await f.put('sultan-peer.sultansync', { 'v:saved-tabs': [1, true], 's:work': [future, value] });
  await f.run();
  assert.deepEqual(byName(f.ctx.savedTabs, 'Work'), value);
  const initial = await f.readOwn();
  await f.run();
  assert.deepEqual(await f.readOwn(), initial);
});

test('known saved set edited on PC one year behind wins causally and goes to another PC', () => {
  const at = Date.now() - 365 * day, original = tabs('Work', at + 365 * day, 'before');
  const state = peer([], [original]);
  const edited = tabs('Work', at, 'edited'), local = views([], [edited]);
  const next = sync.stamp(state, local, at);
  assert(next['s:work'][0] > state['s:work'][0]);
  assert.equal(next['s:work'][0], next['s:work'][1].at);
  const got = sync.apply(sync.merge(state, next, false), views([], [original]));
  assert.equal(got.savedTabs[0].tabs[0].title, 'edited');
  assert.deepEqual(sync.stamp(next, got, at), next);
});

test('clock-normalized unchanged content does not manufacture a revision', () => {
  const future = Date.now() + 365 * day, value = tabs('Work', future, 'same');
  const state = { 'v:saved-tabs': [1, true], 's:work': [future, value] };
  const local = views([], [cleanSet(value)]);
  assert.deepEqual(sync.stamp(state, local, Date.now()), state);
});

test('saved-tab tombstones still beat stale copies; intentional later recreation works', () => {
  const at = Date.now() - 1000, value = tabs('Work', at, 'old');
  const state = peer([], [value]), deleted = sync.stamp(state, views(), at + 1);
  assert.equal(deleted['s:work'][1], null);
  assert.equal(sync.merge(deleted, state, false)['s:work'][1], null);
  assert.equal(sync.stamp(deleted, views([], [value]), at + 2)['s:work'][1], null);
  const newSet = tabs('Work', at + 3, 'new');
  const recreated = sync.stamp(deleted, views([], [newSet]), at + 3);
  assert.deepEqual(recreated[savedKey('Work')][1], newSet);
});

test('a clock one year behind cannot undo causal bookmark edits or deletions', () => {
  const at = Date.now(), old = views([fav('a'), fav('b')]);
  const state = sync.stamp({ ...peer([fav('a'), fav('b')]) }, { ...views([{ ...fav('a'), title: 'old' }, fav('b')]) }, at);
  const edit = views([{ ...fav('a'), title: 'new' }]);
  const next = sync.stamp(state, edit, at - 365 * day);
  assert(next['b:https://fixture.test/a'][0] > state['b:https://fixture.test/a'][0]);
  assert(next['b:https://fixture.test/b'][0] > state['b:https://fixture.test/b'][0]);
  const got = sync.apply(sync.merge(next, state, false), old);
  assert.deepEqual(got.favorites.map(x => x.title), ['new']);
});

test('future revision acceptance retains exact validation and legacy capability checks', () => {
  const future = Date.now() + 365 * day, valid = tabs('Work', future, 'valid');
  const marker = { 'v:saved-tabs': [1, true] };
  assert.deepEqual(sync.merge({}, { ...marker, 's:work': [future, valid] }, false)['s:work'], [future, valid]);
  for (const bad of [
    { ...marker, 's:work': [future + 1, valid] },
    { ...marker, 's:wrong': [future, valid] },
    { ...marker, 's:work': [8640000000000001, { ...valid, at: 8640000000000001 }] },
    { 's:work': [future, valid] }
  ]) assert.equal(sync.merge({}, bad, false)['s:work'], undefined);
  const own = sync.merge({}, { ...marker, 's:work': [future, valid] }, false);
  assert.deepEqual(sync.merge(own, { 's:work': [future + 1, null] }, false), own);
  assert.equal(sync.merge(own, { ...marker, 's:work': [future, null] }, false)['s:work'][1], null);
});


test('last successful sync does not advance for refused peer files or folder failure', async t => {
  const f = await fixture(t), name = 'sultan-peer.sultansync';
  assert.equal(f.status().at, 0);
  await fs.writeFile(path.join(f.folder, name), Buffer.alloc(0));
  const initialError = await f.run();
  assert.equal(initialError.at, 0); assert.notEqual(initialError.error, '');
  await f.put(name, peer([fav('safe')]));
  const good = await f.run();
  assert.ok(good.at > 0); assert.equal(good.error, '');
  await new Promise(resolve => setTimeout(resolve, 12));
  await fs.writeFile(path.join(f.folder, name), Buffer.alloc(0));
  const refused = await f.run();
  assert.equal(refused.at, good.at); assert.notEqual(refused.error, '');
  const moved = path.join(f.root, 'offline');
  await fs.rename(f.folder, moved);
  assert.equal((await f.control.syncNow()).ok, false);
  assert.equal(f.status().at, good.at); assert.notEqual(f.status().error, '');
  await fs.rename(moved, f.folder);
  await f.put(name, peer([fav('safe')]));
  const recovered = await f.run();
  assert.ok(recovered.at > good.at); assert.equal(recovered.error, '');
  f.ctx.syncData = { ...f.ctx.syncData, id: 'another-enrollment' };
  assert.equal(f.status().at, 0); assert.equal(f.status().error, '');
});

test('status shows real deferred counts, which drop when a local slot opens', async t => {
  const f = await fixture(t);
  const item = n => ({ title: String(n), url: 'https://fixture.test/video-' + n, added: n + 1 });
  f.ctx.watchLater = Array.from({length: 500}, (_, i) => item(i));
  await f.run();
  const remote = sync.stamp({}, { ...views(), watchLater: [item(501)] }, Date.now());
  await f.put('sultan-peer.sultansync', remote);
  assert.equal((await f.run()).deferred, 1);
  assert.equal(f.status().deferred, 1);
  f.ctx.watchLater.pop();
  assert.equal((await f.run()).deferred, 0);
  assert.ok(f.ctx.watchLater.some(v => v.url === item(501).url));
});
