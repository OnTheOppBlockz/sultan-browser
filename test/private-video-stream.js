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
