'use strict';
// Local fixtures only; Electron interfaces are mocked.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { EventEmitter } = require('node:events');
const { unpack, PackageError } = require('../extension-files');
const createExtensions = require('../extensions');
const manifest = (name, version, extra = {}) => ({ manifest_version: 3, name, version, action: {}, ...extra });
function zip(entries, deflate = false) {
  const local = [], central = [];
  let offset = 0;
  for (const [name, value] of entries) {
    const n = Buffer.from(name), data = Buffer.from(value), crc = zlib.crc32(data);
    const packed = deflate ? zlib.deflateRawSync(data) : data;
    const l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50); l.writeUInt16LE(20, 4); l.writeUInt16LE(deflate ? 8 : 0, 8);
    l.writeUInt32LE(crc, 14); l.writeUInt32LE(packed.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(deflate ? 8 : 0, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    local.push(l, n, packed); central.push(c, n); offset += l.length + n.length + packed.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}
const pack = (name, version, extra) => zip([['manifest.json', JSON.stringify(manifest(name, version, extra))], ['page.html', 'local fixture']]);
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-extension-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('stored and compressed packages unpack, including wrapper folders', t => {
  for (const compressed of [false, true]) {
    const root = fixture(t);
    unpack(zip([['wrapper/manifest.json', JSON.stringify(manifest('Test', '1'))], ['wrapper/page.html', 'hello'], ['wrapper/empty.txt', '']], compressed), root);
    assert.equal(fs.readFileSync(path.join(root, 'page.html'), 'utf8'), 'hello');
    assert.equal(fs.statSync(path.join(root, 'empty.txt')).size, 0);
  }
});
test('damaged ZIP bytes and truncated packages are rejected', t => {
  const root = fixture(t), data = pack('Test', '1');
  const corrupt = Buffer.from(data); corrupt[40 + 10] ^= 1;
  for (const bad of [Buffer.alloc(1), data.subarray(0, -3), corrupt]) assert.throws(() => unpack(bad, root), PackageError);
});
test('ambiguous and unsupported filenames are rejected before extraction', t => {
  const root = fixture(t);
  for (const names of [['Readme', 'README'], ['Some Folder./readme'], ['folder', 'folder/file']]) {
    assert.throws(() => unpack(zip([['manifest.json', JSON.stringify(manifest('Test', '1'))], ...names.map(n => [n, 'x'])]), root), PackageError);
  }
  assert.deepEqual(fs.readdirSync(root), []);
});
function host(t, root = fixture(t)) {
  const home = path.join(root, 'extensions'), loaded = new Map(), notices = [], windows = [];
  const next = [];
  let loadHook = null, running = 0, max = 0, id = 0;
  class Window extends EventEmitter {
    constructor() { super(); this.dead = false; this.webContents = new EventEmitter(); this.webContents.id = ++id; this.webContents.setWindowOpenHandler = () => {}; this.webContents.loadURL = async () => {}; this.webContents.send = () => {}; windows.push(this); }
    isDestroyed() { return this.dead; }
    destroy() { this.dead = true; this.emit('closed'); }
  }
  const top = { isDestroyed: () => false, webContents: { send() {} } };
  const writes = [], session = {
    extensions: {
      async loadExtension(p) {
        running++; max = Math.max(max, running);
        try {
          const m = JSON.parse(fs.readFileSync(path.join(p, 'manifest.json')));
          if (loadHook) await loadHook(m);
          if (m.version === 'broken') throw new Error('test native load failure');
          const ext = { name: m.name, id: require('node:crypto').createHash('sha256').update(p).digest('hex').slice(0, 32).replace(/[0-9]/g, 'a') };
          loaded.set(ext.id, { ext, version: m.version }); return ext;
        } finally { running--; }
      },
      removeExtension(id) { loaded.delete(id); },
    },
    cookies: new EventEmitter(), serviceWorkers: Object.assign(new EventEmitter(), { startWorkerForScope: async () => {} }),
    protocol: { handle() {} }, registerPreloadScript() {}, clearStorageData: async (o) => writes.push(o),
  };
  const Module = require('node:module'), original = Module._load;
  Module._load = function (request, ...args) { return request === 'electron' ? { webContents: { fromId: () => null } } : original.call(this, request, ...args); };
  let h;
  try { h = createExtensions({
    app: Object.assign(new EventEmitter(), { getPath: () => root }), ipcMain: { handle() {} },
    BrowserWindow: Window, dialog: { showOpenDialog: async () => ({ filePaths: [next.shift()] }), showMessageBox: async () => ({ response: 0 }) },
    partition: 'persist:test', session: () => session, win: () => top, real: () => true, T: s => s, openTab() {},
    notify: e => notices.push(e), adopt() {}, protect() {}, icon() {}, isInternal: () => false, sameSite: () => false,
  }); } finally { Module._load = original; }
  h.attach();
  const file = (data) => { const p = path.join(root, 'pkg-' + (++id) + '.zip'); fs.writeFileSync(p, data); return p; };
  const install = (data) => { next.push(file(data)); return h.install(); };
  return { h, install, root, home, loaded, notices, windows, writes, max: () => max, hook: fn => { loadHook = fn; }, file };
}
const list = f => JSON.parse(fs.readFileSync(path.join(f.home, 'list.json'), 'utf8'));
const residue = f => fs.readdirSync(f.home).filter(n => n.startsWith('.'));
test('failed update restores the previous version and leaves no staging folder', async t => {
  const f = host(t); await f.h.start();
  assert.equal((await f.install(pack('Test', '1'))).ok, true);
  const old = f.h.overview()[0];
  assert.equal((await f.install(pack('Test', 'broken'))).ok, false);
  assert.deepEqual(f.h.overview(), [old]);
  assert.equal([...f.loaded.values()][0].version, '1');
  assert.equal(list(f)[old.dir].version, '1');
  assert.deepEqual(residue(f), []);
});
test('successful update keeps stable directory and commits the new version', async t => {
  const f = host(t); await f.h.start();
  await f.install(pack('Test', '1')); const dir = f.h.overview()[0].dir;
  assert.equal((await f.install(pack('Test', '2'))).ok, true);
  assert.equal(f.h.overview()[0].dir, dir);
  assert.equal(f.h.overview()[0].version, '2');
  assert.deepEqual(residue(f), []);
});
test('failed new install and rejected package do not leave installed entries', async t => {
  const f = host(t); await f.h.start();
  assert.equal((await f.install(pack('Test', 'broken'))).ok, false);
  assert.equal((await f.install(Buffer.from('not a package'))).ok, false);
  assert.deepEqual(f.h.overview(), []);
  assert.deepEqual(f.loaded.size, 0);
  assert.deepEqual(fs.readdirSync(f.home).filter(n => n !== 'list.json'), []);
});
test('startup rolls back an interrupted update using the old directory', async t => {
  const f = host(t); await f.h.start(); await f.install(pack('Test', '1'));
  const dir = f.h.overview()[0].dir; f.h.stop();
  const token = '111111111111', txn = path.join(f.home, '.install-' + token);
  fs.mkdirSync(txn); fs.writeFileSync(path.join(txn, 'journal.json'), JSON.stringify({ dir, token, update: true }));
  fs.renameSync(path.join(f.home, dir), path.join(txn, 'previous'));
  fs.mkdirSync(path.join(f.home, dir)); fs.writeFileSync(path.join(f.home, dir, 'manifest.json'), JSON.stringify(manifest('Test', '2')));
  await f.h.start();
  assert.equal(f.h.overview()[0].version, '1');
  assert.deepEqual(residue(f), []);
});
test('startup cleans a committed transaction without reverting the active version', async t => {
  const f = host(t); await f.h.start(); await f.install(pack('Test', '1')); await f.install(pack('Test', '2'));
  const dir = f.h.overview()[0].dir, token = list(f)[dir].installToken; f.h.stop();
  assert.ok(token);
  const txn = path.join(f.home, '.install-' + token); fs.mkdirSync(txn);
  fs.writeFileSync(path.join(txn, 'journal.json'), JSON.stringify({ dir, token, update: true }));
  fs.mkdirSync(path.join(txn, 'previous'));
  await f.h.start();
  assert.equal(f.h.overview()[0].version, '2');
  assert.deepEqual(residue(f), []);
});
test('concurrent enables are serialized and a bad extension does not block nine others', async t => {
  const f = host(t); await f.h.start();
  for (let i=0; i<10; i++) await f.install(pack('Test ' + i, '1'));
  const rows = f.h.overview(); f.h.stop();
  f.hook(async m => { if (m.name === 'Test 3') throw new Error('bad startup'); await new Promise(r => setTimeout(r, 1)); });
  await f.h.start();
  assert.equal(f.h.buttons().length, 9);
  const row = rows.find(x => x.name === 'Test 3');
  assert.equal(f.h.overview().find(x => x.dir === row.dir).on, false);
  f.hook(async () => { await new Promise(r => setTimeout(r, 5)); });
  await Promise.all([f.h.set(row.dir, 'on'), f.h.set(row.dir, 'on')]);
  assert.equal(f.max(), 1);
  assert.equal(f.h.buttons().length, 10);
});
test('removing an extension closes its open options window; disabled removal clears its storage', async t => {
  const f = host(t); await f.h.start();
  await f.install(pack('Options', '1', { options_page: 'page.html' }));
  const dir = f.h.overview()[0].dir;
  await f.h.set(dir, 'options'); assert.equal(f.windows.length, 1);
  await f.h.set(dir, 'off'); assert.equal(f.windows[0].dead, true);
  await f.h.set(dir, 'remove');
  assert.equal(f.writes.length, 1);
  assert.deepEqual(f.h.overview(), []);
  assert.deepEqual(residue(f), []);
});
test('lock during native load does not resurrect the extension', async t => {
  const f = host(t); await f.h.start();
  let resolve, entered;
  const waiting = new Promise(r => { entered = r; }), suspend = new Promise(r => { resolve = r; });
  f.hook(async () => { entered(); await suspend; });
  const result = f.install(pack('Test', '1'));
  await waiting; f.h.stop(); resolve();
  assert.equal((await result).ok, false);
  assert.equal(f.loaded.size, 0);
  assert.deepEqual(f.h.overview(), []);
});
test('list write failure preserves a previous working update', async t => {
  const f = host(t); await f.h.start(); await f.install(pack('Test', '1'));
  const rename = fs.renameSync; let fail = true;
  fs.renameSync = (a, b) => { if (fail && b === path.join(f.home, 'list.json')) { fail = false; throw new Error('test disk error'); } return rename(a,b); };
  try { assert.equal((await f.install(pack('Test', '2'))).ok, false); } finally { fs.renameSync = rename; }
  assert.equal(f.h.overview()[0].version, '1');
  assert.equal([...f.loaded.values()][0].version, '1');
  assert.deepEqual(residue(f), []);
});

test('two simultaneous installations commit in queue order', async t => {
  const f = host(t); await f.h.start();
  f.hook(async () => { await new Promise(r => setTimeout(r, 5)); });
  const result = await Promise.all([f.install(pack('Test', '1')), f.install(pack('Test', '2'))]);
  assert.ok(result.every(x => x.ok));
  assert.equal(f.h.overview().length, 1);
  assert.equal(f.h.overview()[0].version, '2');
  assert.equal(f.max(), 1);
});
test('oversize file is declined without reading its contents', async t => {
  const f = host(t); await f.h.start();
  const file = f.file(Buffer.alloc(1)); fs.truncateSync(file, 201 * 1024 * 1024);
  const old = process.env.SULTAN_EXTENSION_PATH; process.env.SULTAN_EXTENSION_PATH = file;
  try { assert.equal((await f.h.install()).ok, false); } finally { if (old === undefined) delete process.env.SULTAN_EXTENSION_PATH; else process.env.SULTAN_EXTENSION_PATH = old; }
  assert.deepEqual(f.h.overview(), []);
});
test('a package read interrupted before staging finishes preserves existing installs', async t => {
  const f = host(t); await f.h.start(); await f.install(pack('Test', '1'));
  const read = fs.promises.readFile;
  fs.promises.readFile = async (p, ...args) => { if (String(p).endsWith('.zip')) throw new Error('test interrupted read'); return read(p, ...args); };
  try { assert.equal((await f.install(pack('Test', '2'))).ok, false); } finally { fs.promises.readFile = read; }
  assert.equal(f.h.overview()[0].version, '1');
  assert.equal([...f.loaded.values()][0].version, '1');
  assert.deepEqual(residue(f), []);
});
test('failed enable leaves a disabled extension disabled on disk', async t => {
  const f = host(t); await f.h.start(); await f.install(pack('Test', '1'));
  const dir = f.h.overview()[0].dir;
  await f.h.set(dir, 'off');
  f.hook(async () => { throw new Error('test native enable failed'); });
  await f.h.set(dir, 'on');
  assert.equal(list(f)[dir].on, false);
  assert.equal(f.h.overview()[0].on, false);
  assert.equal(f.loaded.size, 0);
});
