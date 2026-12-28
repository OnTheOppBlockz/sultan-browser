// Synthetic, deterministic main-process model. No real profile, no network, no Electron.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const source = fs.readFileSync(path.join(__dirname, '../spaces.js'), 'utf8');
const copy = v => JSON.parse(JSON.stringify(v));
const cookie = (value) => ({ name: 'fixture', value, domain: 'example.test', path: '/', secure: true, hostOnly: true, session: true, sameSite: 'lax' });
function harness(seed = {}) {
  const handlers = {}, sessions = new Map(), timers = new Map(), installs = [], disk = [];
  let tick = 0, fail = false;
  const ipcMain = { on: (name, callback) => handlers[name] = callback };
  const ctx = { PARTITION: 'test-main', mode: 'real', vaultKey: Buffer.alloc(32), workspaceList: [{ id: 1, own: true }, { id: 2, own: true }],
    siteCookies: [], siteStorage: {}, spaceData: {}, settings: { keepSignedIn: true }, unsaved: false, wiping: null, quitting: false,
    forgetSite: () => false, saveVault() { if (fail) { ctx.unsaved = true; throw Error('fixture write failed'); } ctx.unsaved = false; disk.push(copy([ctx.siteCookies, ctx.siteStorage, ctx.spaceData])); }, ...seed };
  const electron = { app: new EventEmitter(), ipcMain, session: { fromPartition(name) {
    if (!sessions.has(name)) {
      const jar = new EventEmitter(); let list = [];
      jar.get = async () => copy(list);
      jar.set = async (c) => { list = list.filter(x => x.name !== c.name); list.push({ ...c, domain: new URL(c.url).hostname, hostOnly: !c.domain, session: !c.expirationDate }); };
      jar.fixture = (v) => { list = v; };
      sessions.set(name, { cookies: jar, clearStorageData: async () => { list = []; }, clearCache: async () => {}, clearAuthCache: async () => {} });
    }
    return sessions.get(name);
  } } };
  const module = { exports: {} };
  vm.runInNewContext(source, { module, require: n => { assert.equal(n, 'electron'); return electron; }, URL, Date, JSON, Promise,
    setTimeout: f => { timers.set(++tick, f); return tick; }, clearTimeout: id => timers.delete(id), setInterval: f => { timers.set(++tick, f); return tick; }, clearInterval: id => timers.delete(id) });
  const api = module.exports(ctx, ses => installs.push(ses));
  function event(ses) { return { sender: { session: ses, getType: () => 'webview' }, senderFrame: { url: 'https://example.test/' } }; }
  function put(ses, items) { handlers['sultan:storage-keep'](event(ses), items); }
  function get(ses) { const e = event(ses); handlers['sultan:storage-get'](e); return copy(e.returnValue); }
  return { ctx, api, disk, installs, put, get, fail: v => fail = v, runTimers() { const all = [...timers.values()]; timers.clear(); for (const f of all) f(); } };
}
test('legacy vault uses Main cookie and HTTPS site storage fields unchanged', async () => {
  const h = harness({ workspaceList: [], siteCookies: [cookie('main')], siteStorage: { 'https://example.test': { items: { who: 'main' }, at: 1 } } });
  assert.deepEqual(copy(h.api.read(undefined)), {});
  assert.equal(await h.api.bringBack(), true);
  assert.equal((await h.api.sessionOf(0).cookies.get({}))[0].value, 'main');
  assert.deepEqual(h.get(h.api.sessionOf(0)), { who: 'main' });
});
test('read tolerates absent and malformed optional workspace entries', () => {
  const h = harness();
  assert.deepEqual(copy(h.api.read({ '0': {}, '1': { cookies: 'bad', storage: [] }, '2': { cookies: [cookie('two')], storage: {} }, '1000': {} })), { '1': { cookies: [], storage: {} }, '2': { cookies: [cookie('two')], storage: {} } });
});
test('three independent jars and local storage origins, shared setup once', async () => {
  const h = harness();
  const jars = [0,1,2].map(id => h.api.sessionOf(id));
  assert.equal(new Set(jars).size, 3);
  assert.equal(h.installs.length, 2);
  assert.equal(h.api.sessionOf(1), jars[1]);
  for (let i=0;i<3;i++) { jars[i].cookies.fixture([cookie(String(i))]); h.put(jars[i], { who: String(i) }); }
  await h.api.keep();
  for(let i=0;i<3;i++) assert.deepEqual(h.get(jars[i]), { who: String(i) });
  assert.equal(h.disk.at(-1)[0][0].value,'0');
  assert.equal(h.disk.at(-1)[2]['1'].cookies[0].value,'1');
  assert.equal(h.disk.at(-1)[2]['2'].cookies[0].value,'2');
});
test('cookie write failure leaves retry dirty; same values are persisted after room returns', async () => {
  const h = harness(); h.api.sessionOf(0).cookies.fixture([cookie('a')]); h.api.sessionOf(1).cookies.fixture([cookie('b')]);
  h.fail(true); await assert.rejects(h.api.keep(), /fixture write failed/);
  assert.equal(h.ctx.unsaved,true); assert.equal(h.disk.length,0);
  h.fail(false); await h.api.keep();
  assert.equal(h.ctx.unsaved,false); assert.equal(h.disk.at(-1)[2]['1'].cookies[0].value,'b');
});
test('storage writes flushed before lock', () => {
  const h = harness(); h.put(h.api.sessionOf(2), { text:'fixture' }); h.api.flushStorage();
  assert.deepEqual(h.disk.at(-1)[2]['2'].storage['https://example.test'].items, { text:'fixture' });
});
test('normal wipe empties local sessions, restored data stays separated', async () => {
  const h = harness(); const one=h.api.sessionOf(1); one.cookies.fixture([cookie('one')]); await h.api.keep();
  await h.api.wipe(); assert.equal((await one.cookies.get({})).length,0);
  assert.equal(h.api.idOf(one),-1); assert.equal(await h.api.bringBack(),true);
  assert.equal((await h.api.sessionOf(1).cookies.get({}))[0].value,'one');
  assert.equal((await h.api.sessionOf(2).cookies.get({})).length,0);
});
test('decoy and unknown workspace cannot open a dedicated partition', () => {
  const h = harness(); assert.equal(h.api.partitionFor('space:999'),'');
  h.ctx.mode='decoy'; assert.equal(h.api.partitionFor('space:1'),'');
  assert.equal(h.api.partitionFor('ordinary'),h.ctx.PARTITION);
});
test('retention disabled discards kept data in every workspace', async () => {
  const h = harness(); h.api.sessionOf(0).cookies.fixture([cookie('a')]); h.api.sessionOf(1).cookies.fixture([cookie('b')]); await h.api.keep();
  h.ctx.settings.keepSignedIn=false; await h.api.keep();
  assert.deepEqual(h.disk.at(-1), [[],{},{}]);
});
test('a space that could not be emptied is never given to another workspace', async () => {
  for (const how of ['removed', 'locked']) {
    const h = harness(), old = h.api.sessionOf(1);
    old.clearStorageData = async () => { throw Error('engine busy'); };
    if (how === 'locked') await h.api.wipe(); else { h.ctx.workspaceList = [{ id: 2, own: true }]; h.api.tidy(() => {}); h.runTimers(); await new Promise(setImmediate); h.runTimers(); await new Promise(setImmediate); }
    h.ctx.workspaceList = [{ id: 5, own: true }];
    assert.notEqual(h.api.sessionOf(5), old, how);
  }
});
test('nothing is forgotten or emptied when the change could not be saved', async () => {
  const h = harness(), one = h.api.sessionOf(1); one.cookies.fixture([cookie('one')]); await h.api.keep();
  h.ctx.workspaceList = [{ id: 2, own: true }];
  assert.throws(() => h.api.tidy(() => { throw Error('disk full'); }), /disk full/);
  h.ctx.workspaceList = [{ id: 1, own: true }, { id: 2, own: true }];
  assert.equal(h.ctx.spaceData[1].cookies[0].value, 'one'); assert.equal(h.api.idOf(one), 1);
  assert.equal((await one.cookies.get({}))[0].value, 'one');
});
test('a download is tried again with the account it began in, or not at all', async () => {
  const h = harness(), [a, b] = [0, 1].map((id) => h.api.sessionOf(id));
  h.api.noteDownload(7, b); h.api.noteDownload(8, a); // the same address in both
  assert.equal(h.api.downloadSession(7), b); assert.equal(h.api.downloadSession(8), a);
  await h.api.wipe(); assert.equal(h.api.downloadSession(7), h.api.sessionOf(1), 'after unlocking');
  h.ctx.workspaceList = []; h.api.tidy(() => {}); h.ctx.workspaceList = [{ id: 1, own: true }]; // a new one with the same number
  assert.equal(h.api.downloadSession(7), null); assert.equal(h.api.downloadSession(8), a);
});
