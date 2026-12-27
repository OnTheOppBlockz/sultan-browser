'use strict';
// Synthetic files and a mocked IPC/protocol boundary; no real user profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const makeJournal = require('../unfinished');
const failure = (code) => Object.assign(new Error(code), { code });
const plain = Buffer.alloc(1024 * 1024 + 97, 0x53);
function fixture(dir, existing = false) {
  const handlers = {}, note = () => path.join(dir, 'unfinished.json');
  const source = path.join(dir, 'source.mp4'), dest = path.join(dir, 'out.mp4');
  if (!existing) fs.writeFileSync(source, plain);
  let protocol;
  const electron = {
    app: { getPath: () => dir },
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    dialog: { showOpenDialog: async () => ({ filePaths: [source] }), showSaveDialog: async () => ({ filePath: dest }) },
    session: { fromPartition: () => ({ protocol: { handle: (_, fn) => { protocol = fn; } } }) },
  };
  const ctx = { userFile: (name) => path.join(dir, name), vaultKey: Buffer.alloc(32, 0x22), unlocked: {},
    mode: 'real', privateVideos: [], saveVault() {}, fromUI: () => true, T: (s) => s, unfinished: makeJournal(note) };
  const load = Module._load;
  try {
    Module._load = function (name, ...args) { return name === 'electron' ? electron : load.call(this, name, ...args); };
    delete require.cache[require.resolve('../private-videos')];
    require('../private-videos')(ctx).registerVideoProtocol();
  } finally { Module._load = load; }
  const call = (action, ...args) => handlers['videos:' + action]({}, ...args);
  const read = (id, range) => protocol({ url: 'sultan-video://local/' + id + '/data', headers: new Headers(range ? { range } : {}) });
  const leftovers = () => [dir, path.join(dir, 'videos')].flatMap(d => fs.existsSync(d) ? fs.readdirSync(d).filter(n => n.startsWith('.sultan-part-')) : []);
  return { ctx, call, read, source, dest, note, leftovers };
}
async function withFixture(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-video-test-'));
  try { await fn(fixture(dir), dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function withFault(obj, name, replacement, work) {
  const previous = obj[name]; obj[name] = replacement(previous);
  try { return await work(); } finally { obj[name] = previous; }
}
async function imported(f) {
  assert.deepEqual(await f.call('import'), { ok: true, added: 1 });
  return f.ctx.privateVideos[0].id;
}
function noLeftovers(f) { assert.deepEqual(f.leftovers(), []); assert.equal(fs.existsSync(f.note()), false); }
if (process.argv[2] === '--crash') {
  (async () => {
    const dir = process.argv[3], stage = process.argv[4], f = fixture(dir, true);
    const id = await imported(f);
    if (stage === 'stage-write' || stage === 'stage-sync') {
      const original = stage === 'stage-write' ? fs.writeFileSync : fs.fsync;
      if (stage === 'stage-write') fs.writeFileSync = function(fd, data, ...rest) {
        const result = original.call(this, fd, data, ...rest);
        if (Buffer.isBuffer(data) && data.length === 1024 * 1024 && data[0] === 0x53) process.kill(process.pid, 'SIGKILL');
        return result;
      };
      else fs.fsync = function(fd, callback) {
        return original.call(this, fd, err => { if (!err) process.kill(process.pid, 'SIGKILL'); callback(err); });
      };
    }
    await f.call('export', id);
    process.exitCode = 4;
  })().catch(() => { process.exitCode = 5; });
} else {
  test('import, stream, range and export preserve original bytes', () => withFixture(async f => {
    const id = await imported(f);
    assert.deepEqual(fs.readFileSync(f.source), plain);
    const stored = fs.readFileSync(f.ctx.userFile('videos/' + id + '.svid'));
    assert.equal(stored.includes(plain.subarray(0, 100)), false);
    const stream = await f.read(id);
    assert.equal(stream.status, 200); assert.deepEqual(Buffer.from(await stream.arrayBuffer()), plain);
    const range = await f.read(id, 'bytes=1048570-1048580');
    assert.equal(range.status, 206); assert.deepEqual(Buffer.from(await range.arrayBuffer()), plain.subarray(1048570, 1048581));
    assert.equal((await f.call('export', id)).ok, true); assert.deepEqual(fs.readFileSync(f.dest), plain);
    noLeftovers(f);
  }));
  test('import write ENOSPC, fsync ENOSPC, source gone and vault save ENOSPC report failure', () => withFixture(async f => {
    for (const [obj, method, replacement] of [
      [fs, 'writeFileSync', orig => function(fd, data, ...args) { if (typeof fd === 'number' && Buffer.isBuffer(data)) throw failure('ENOSPC'); return orig.call(this, fd, data, ...args); }],
      [fs, 'fsync', () => (_, cb) => cb(failure('ENOSPC'))],
      [f.ctx, 'saveVault', () => () => { throw failure('ENOSPC'); }],
    ]) {
      const result = await withFault(obj, method, replacement, () => f.call('import'));
      assert.ok(result.error); assert.deepEqual(f.ctx.privateVideos, []); assert.deepEqual(fs.readFileSync(f.source), plain); noLeftovers(f);
      assert.deepEqual(fs.readdirSync(f.ctx.userFile('videos')), []);
    }
    fs.unlinkSync(f.source);
    assert.ok((await f.call('import')).error); noLeftovers(f);
  }));
  test('import refuses a source shortened during copying rather than saving a truncated video', () => withFixture(async f => {
    const original = fs.writeFileSync;
    const result = await withFault(fs, 'writeFileSync', () => function(fd, data, ...rest) {
      const out = original.call(this, fd, data, ...rest);
      if (typeof fd === 'number' && Buffer.isBuffer(data) && data.length === 1024 * 1024 + 28) fs.truncateSync(f.source, 1024 * 1024);
      return out;
    }, () => f.call('import'));
    assert.ok(result.error); assert.deepEqual(f.ctx.privateVideos, []); noLeftovers(f);
  }));
  test('export write, fsync and rename faults leave existing destination unchanged', () => withFixture(async f => {
    const id = await imported(f); const old = Buffer.from('old normal file'); fs.writeFileSync(f.dest, old);
    for (const [obj, method, replacement] of [
      [fs, 'writeFileSync', orig => function(fd, data, ...args) { if (typeof fd === 'number' && Buffer.isBuffer(data)) throw failure('ENOSPC'); return orig.call(this, fd, data, ...args); }],
      [fs, 'fsync', () => (_, cb) => cb(failure('EIO'))],
      [fs, 'renameSync', orig => function(from, to) { if (path.basename(from).startsWith('.sultan-part-') && to === f.dest) throw failure('ENODEV'); return orig.call(this, from, to); }],
    ]) {
      const result = await withFault(obj, method, replacement, () => f.call('export', id));
      assert.ok(result.error); assert.deepEqual(fs.readFileSync(f.dest), old); noLeftovers(f); assert.deepEqual(fs.readFileSync(f.source), plain);
    }
    const encrypted = f.ctx.userFile('videos/' + id + '.svid'); fs.truncateSync(encrypted, 20);
    assert.equal((await f.read(id, 'bytes=0-100')).status, 404);
    assert.ok((await f.call('export', id)).error); assert.deepEqual(fs.readFileSync(f.dest), old); noLeftovers(f);
    fs.unlinkSync(encrypted);
    assert.equal((await f.read(id,'bytes=0-100')).status, 404); assert.ok((await f.call('export', id)).error); noLeftovers(f);
  }));
  test('read/stream fails when session closes or stored bytes are damaged', () => withFixture(async f => {
    const id = await imported(f);
    const read = await f.read(id); const reader = read.body.getReader();
    await reader.read(); f.ctx.unlocked = null;
    await reader.cancel();
    assert.equal((await f.read(id, 'bytes=0-100')).status, 404);
    f.ctx.unlocked = {}; fs.truncateSync(f.ctx.userFile('videos/' + id + '.svid'), 20);
    const broken = await f.read(id); await assert.rejects(broken.arrayBuffer());
  }));
  test('process killed while writing or flushing export: restart removes only its stage', () => withFixture(async (f, dir) => {
    for (const stage of ['stage-write', 'stage-sync']) {
      const child = spawnSync(process.execPath, [__filename, '--crash', dir, stage], { timeout: 10000 });
      assert.ok(child.signal === 'SIGKILL' || (process.platform === 'win32' && child.status !== 0), child.stderr.toString()); // (Windows names no signal) assert.ok(f.leftovers().length);
      // A new instance has no in-memory state.
      makeJournal(f.note).clean(); noLeftovers(f);
      assert.equal(fs.existsSync(f.dest), false); assert.deepEqual(fs.readFileSync(f.source), plain);
    }
  }));
}
