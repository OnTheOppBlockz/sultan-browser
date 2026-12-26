'use strict';
// Actual encryption and sparse files, simulated Electron protocol/dialogs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const unfinished = require('../unfinished');
const PIECE = 1024 * 1024;
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-stream-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const handlers = {};
  let handle;
  const ctx = { userFile: name => path.join(root, name), unfinished: unfinished(() => path.join(root, 'unfinished.json')),
    fromUI: () => true, mode: 'real', vaultKey: crypto.randomBytes(32), privateVideos: [],
    unlocked: {}, T: s => s, mainWin: null, saveVault() {} };
  const dialog = { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) };
  const electron = { app: { getPath: () => root }, dialog,
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    session: { fromPartition: () => ({ protocol: { handle: (name, fn) => { handle = fn; } } }) } };
  const original = Module._load;
  try {
    Module._load = function (name, ...args) { return name === 'electron' ? electron : original.call(this, name, ...args); };
    delete require.cache[require.resolve('../private-videos')];
    require('../private-videos')(ctx).registerVideoProtocol();
  } finally { Module._load = original; }
  fs.mkdirSync(path.join(root, 'videos'), { recursive: true });
  function stored(id, size, pieces) {
    ctx.privateVideos.push({ id, size, title: 'video', mime: 'video/mp4' });
    const fd = fs.openSync(path.join(root, 'videos', id + '.svid'), 'w');
    const key = Buffer.from(crypto.hkdfSync('sha256', ctx.vaultKey, Buffer.from(id), Buffer.from('sultan-video'), 32));
    try {
      for (const [n, data] of pieces) {
        const iv = crypto.randomBytes(12);
        const enc = crypto.createCipheriv('aes-256-gcm', key, iv);
        enc.setAAD(Buffer.from(id + ':' + n));
        const cipher = Buffer.concat([iv, enc.update(data), enc.final(), enc.getAuthTag()]);
        fs.writeSync(fd, cipher, 0, cipher.length, n * (PIECE + 28));
      }
    } finally { key.fill(0); fs.closeSync(fd); }
  }
  const get = (id, range) => handle(new Request('sultan-video://local/' + id + '/data', { headers: range ? { Range: range } : {} }));
  return { ctx, dialog, handlers, root, stored, get };
}

test('4 GiB+ sparse encrypted video opens without buffering its full contents and supports a high-offset seek', async t => {
  const f = fixture(t), size = 2 ** 32 + 79;
  const first = Buffer.alloc(PIECE, 17), last = Buffer.alloc(79, 91);
  f.stored('large', size, [[0, first], [4096, last]]);
  const r = await f.get('large');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-length'), String(size));
  const reader = r.body.getReader();
  try {
    const { value, done } = await reader.read();
    assert.equal(done, false);
    assert.deepEqual(Buffer.from(value), first);
  } finally { await reader.cancel(); }
  const seek = await f.get('large', 'bytes=' + (2 ** 32 + 60) + '-');
  assert.equal(seek.status, 206);
  assert.equal(seek.headers.get('content-range'), 'bytes ' + (2 ** 32 + 60) + '-' + (size - 1) + '/' + size);
  assert.deepEqual(Buffer.from(await seek.arrayBuffer()), last.subarray(60));
});

test('full stream and boundary seek return original bytes', async t => {
  const f = fixture(t), a = crypto.randomBytes(PIECE), b = crypto.randomBytes(37);
  f.stored('small', a.length + b.length, [[0, a], [1,b]]);
  const r = await f.get('small');
  assert.equal(r.status, 200);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), Buffer.concat([a,b]));
  const range = await f.get('small', 'bytes=' + (PIECE - 11) + '-' + (PIECE + 8));
  assert.equal(range.status, 206);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), Buffer.concat([a.subarray(PIECE - 11), b.subarray(0,9)]));
});

test('cancelling the file chooser leaves stored files and list unchanged', async t => {
  const f = fixture(t);
  assert.deepEqual(await f.handlers['videos:import']({}), { cancelled: true });
  assert.equal(f.ctx.privateVideos.length, 0);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'videos')), []);
});

test('same-named video inputs are independent and preserve both originals', async t => {
  const f = fixture(t);
  const a = path.join(f.root, 'a'), b = path.join(f.root, 'b');
  fs.mkdirSync(a); fs.mkdirSync(b);
  const aFile = path.join(a, 'same.mp4'), bFile = path.join(b, 'same.mp4');
  fs.writeFileSync(aFile, 'first'); fs.writeFileSync(bFile, 'second');
  f.dialog.showOpenDialog = async () => ({ filePaths: [aFile, bFile] });
  assert.deepEqual(await f.handlers['videos:import']({}), { ok: true, added: 2 });
  assert.equal(new Set(f.ctx.privateVideos.map(x => x.id)).size, 2);
  assert.equal(fs.readFileSync(aFile, 'utf8'), 'first');
  assert.equal(fs.readFileSync(bFile, 'utf8'), 'second');
});

test('simulated full disk during vault save rolls back import and preserves source', async t => {
  const f = fixture(t), file = path.join(f.root, 'sample.mp4');
  fs.writeFileSync(file, 'original');
  f.dialog.showOpenDialog = async () => ({ filePaths: [file] });
  f.ctx.saveVault = () => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); };
  assert.match((await f.handlers['videos:import']({})).error, /space/i);
  assert.equal(fs.readFileSync(file, 'utf8'), 'original');
  assert.deepEqual(f.ctx.privateVideos, []);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'videos')), []);
});

test('500 video entries: list, open, search metadata, rename and delete confirmed selections', async t => {
  const f = fixture(t), start = performance.now(), bytes = Buffer.from('synthetic payload');
  const ids = Array.from({length:500}, (_, i) => i.toString(16).padStart(24, '0'));
  for (let i=0; i<ids.length; i++) {
    f.stored(ids[i], bytes.length, [[0, bytes]]);
    const v = f.ctx.privateVideos.at(-1);
    v.title = 'Fixture ' + i; v.people = i % 10 === 0 ? ['Sample'] : [];
  }
  let saves = 0;
  f.ctx.saveVault = () => { saves++; };
  const list = () => f.handlers['videos:list']({});
  assert.equal(list().length, 500);
  // Same title/people search fields used by the panel; no renderer timing claim.
  const search = q => list().filter(v => (v.title + ' ' + v.people.join(' ')).toLowerCase().includes(q));
  assert.equal(search('sample').length, 50);
  assert.equal(search('fixture 499')[0].id, ids[499]);
  for (const i of [0,249,499]) {
    const r = await f.get(ids[i], 'bytes=0-8');
    assert.equal(r.status, 206); assert.deepEqual(Buffer.from(await r.arrayBuffer()), bytes.subarray(0,9));
  }
  const rename = (id, name) => f.handlers['videos:rename']({}, id, name);
  rename(ids[499], 'Renamed fixture');
  assert.equal(search('renamed')[0].id, ids[499]);
  rename(ids[499], 'Renamed fixture');
  assert.equal(saves, 1, 'unchanged title need not rewrite the vault');
  f.ctx.saveVault = () => { throw new Error('test disk failure'); };
  assert.throws(() => rename(ids[499], 'Not persisted'));
  assert.equal(search('renamed').length, 1);
  f.ctx.saveVault = () => { saves++; };
  for (const i of [0,17,249,499]) {
    f.handlers['videos:remove']({}, ids[i]);
    assert.equal(fs.existsSync(path.join(f.root, 'videos', ids[i] + '.svid')), false);
    assert.equal((await f.get(ids[i])).status, 404);
  }
  assert.equal(list().length, 496);
  assert.equal(fs.readdirSync(path.join(f.root,'videos')).length,496);
  assert.equal(saves,5);
  t.diagnostic('500 tiny encrypted file fixtures, list/data reads and mutations took ' + Math.round(performance.now()-start) + ' ms; no actual video decoding');
});
