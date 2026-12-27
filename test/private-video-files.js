'use strict';
// Run with node --test test/private-video-files.js. Real temporary files and
// native crypto; only Electron dialogs/IPC, session state and failures are simulated.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const unfinished = require('../unfinished');
const PIECE = 1024 * 1024;
const err = (code) => Object.assign(new Error(code), { code });

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-video-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const handlers = {}, dialog = {
    showOpenDialog: async () => ({ filePaths: [] }),
    showSaveDialog: async () => ({ canceled: true }),
    showMessageBox: async () => ({ response: 1 }),
  };
  const ctx = {
    userFile: (name) => path.join(root, name),
    unfinished: unfinished(() => path.join(root, 'unfinished.json')),
    fromUI: () => true, mode: 'real', vaultKey: crypto.randomBytes(32),
    privateVideos: [], unlocked: {}, T: (s) => s, mainWin: null, saveVault() {},
  };
  const electron = { app: { getPath: () => root }, dialog, ipcMain: { handle: (name, fn) => { handlers[name] = fn; } } };
  const original = Module._load;
  try {
    Module._load = function (name, ...args) { return name === 'electron' ? electron : original.call(this, name, ...args); };
    delete require.cache[require.resolve('../private-videos')];
    require('../private-videos')(ctx);
  } finally { Module._load = original; }
  const input = (name, bytes) => { const f = path.join(root, name); fs.writeFileSync(f, bytes); return f; };
  const select = (...files) => { dialog.showOpenDialog = async () => ({ filePaths: files }); };
  const choose = (file) => { dialog.showSaveDialog = async () => ({ filePath: file }); };
  const importVideo = (...files) => { select(...files); return handlers['videos:import']({}); };
  const exportVideo = (id, file) => { choose(file); return handlers['videos:export']({}, id); };
  const audio = (id, bytes) => {
    // Fixture uses the unchanged encrypted piece format, including the sound ID.
    const soundId = id + '-a', key = Buffer.from(crypto.hkdfSync('sha256', ctx.vaultKey, Buffer.from(soundId), Buffer.from('sultan-video'), 32));
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
    c.setAAD(Buffer.from(soundId + ':0'));
    fs.writeFileSync(path.join(root, 'videos', soundId + '.svid'), Buffer.concat([iv, c.update(bytes), c.final(), c.getAuthTag()]));
    ctx.privateVideos.find((v) => v.id === id).sound = { size: bytes.length };
  };
  const stages = () => fs.readdirSync(root).filter((f) => f.startsWith('.sultan-part-') || f.startsWith('.sultan-recovery-'));
  return { root, ctx, handlers, dialog, input, select, choose, importVideo, exportVideo, audio, stages };
}
function replace(t, object, name, fn) {
  const old = object[name]; object[name] = fn(old);
  t.after(() => { object[name] = old; });
}

test('encrypted multi-piece import and ordinary export round trip', async (t) => {
  const f = fixture(t), bytes = crypto.randomBytes(PIECE + 17), src = f.input('video.mp4', bytes);
  assert.deepEqual(await f.importVideo(src), { ok: true, added: 1 });
  const v = f.ctx.privateVideos[0], dest = path.join(f.root, 'out.mp4');
  assert.equal(v.size, bytes.length);
  const stored = fs.readFileSync(path.join(f.root, 'videos', v.id + '.svid'));
  assert.equal(stored.length, bytes.length + 56);
  assert.notDeepEqual(stored.subarray(0, bytes.length), bytes);
  assert.equal((await f.exportVideo(v.id, dest)).ok, true);
  assert.deepEqual(fs.readFileSync(dest), bytes);
  assert.deepEqual(fs.readFileSync(src), bytes);
  assert.deepEqual(f.stages(), []);
});
test('failed vault save rolls back the complete import and retains originals', async (t) => {
  const f = fixture(t), a = f.input('a.mp4', 'one'), b = f.input('b.mov', 'two');
  const previous = f.ctx.privateVideos;
  f.ctx.saveVault = () => { throw err('ENOSPC'); };
  const result = await f.importVideo(a,b);
  assert.match(result.error, /space/i);
  assert.strictEqual(f.ctx.privateVideos, previous);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'videos')), []);
  assert.equal(fs.readFileSync(a, 'utf8'), 'one');
  assert.equal(fs.readFileSync(b, 'utf8'), 'two');
});
test('an unavailable vault is reported rather than silently accepting a new item', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'dummy');
  f.ctx.vaultBroken = true;
  const result = await f.importVideo(src);
  assert.match(result.error, /could not save/i);
  assert.deepEqual(f.ctx.privateVideos, []);
});
test('paired export asks before replacing sound; cancelling leaves both files intact', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'new video');
  await f.importVideo(src); const { id } = f.ctx.privateVideos[0];
  f.audio(id, Buffer.from('new sound'));
  const dest = f.input('out.mp4', 'old video'), sound = f.input('out (sound).m4a', 'old sound');
  let asked = 0;
  f.dialog.showMessageBox = async (window, options) => {
    asked++; assert.equal(options.detail, sound); assert.equal(options.defaultId, 1); return { response: 1 };
  };
  assert.deepEqual(await f.exportVideo(id,dest), { cancelled: true });
  assert.equal(asked,1);
  assert.equal(fs.readFileSync(dest,'utf8'),'old video');
  assert.equal(fs.readFileSync(sound,'utf8'),'old sound');
  f.dialog.showMessageBox = async () => ({ response: 0 });
  assert.equal((await f.exportVideo(id,dest)).ok,true);
  assert.equal(fs.readFileSync(dest,'utf8'),'new video');
  assert.equal(fs.readFileSync(sound,'utf8'),'new sound');
  assert.deepEqual(f.stages(), []);
});
test('failed second publication rolls back both chosen files', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'new video');
  await f.importVideo(src); const { id } = f.ctx.privateVideos[0];
  f.audio(id, Buffer.from('new sound'));
  const dest = f.input('out.mp4', 'old video'), sound = f.input('out (sound).m4a', 'old sound');
  f.dialog.showMessageBox = async () => ({ response: 0 });
  replace(t, fs, 'renameSync', (old) => function (a,b) {
    if (path.basename(a).startsWith('.sultan-part-') && b === sound) throw err('ENOSPC');
    return old.call(this,a,b);
  });
  const result = await f.exportVideo(id,dest);
  assert.match(result.error,/space/i);
  assert.equal(fs.readFileSync(dest,'utf8'),'old video');
  assert.equal(fs.readFileSync(sound,'utf8'),'old sound');
  assert.deepEqual(f.stages(), []);
});
test('a write failure does not replace the chosen file or a nearby unrelated file', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'new payload');
  await f.importVideo(src); const { id } = f.ctx.privateVideos[0];
  const dest = f.input('out.mp4', 'old'), unrelated = f.input('out.mp4.sultan-part', 'unrelated');
  replace(t, fs, 'writeFileSync', (old) => function (file,data,...args) {
    if (typeof file === 'number' && Buffer.isBuffer(data) && data.toString() === 'new payload') throw err('ENOSPC');
    return old.call(this,file,data,...args);
  });
  const result = await f.exportVideo(id,dest);
  assert.match(result.error,/space/i);
  assert.equal(fs.readFileSync(dest,'utf8'),'old');
  assert.equal(fs.readFileSync(unrelated,'utf8'),'unrelated');
  assert.deepEqual(f.stages(), []);
});
test('overlapping exports cannot publish twice to the same destination', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'video');
  await f.importVideo(src); const { id } = f.ctx.privateVideos[0];
  const dest = path.join(f.root,'out.mp4');
  let release, reached;
  const gate = new Promise((resolve) => { release = resolve; });
  const arrived = new Promise((resolve) => { reached = resolve; });
  replace(t, fs.promises, 'open', (old) => async function (file,...args) {
    const fd = await old.call(this,file,...args);
    if (file.endsWith('.svid')) { reached(); await gate; }
    return fd;
  });
  const first = f.exportVideo(id,dest);
  await arrived;
  const second = await f.exportVideo(id,dest);
  assert.ok(second.error);
  release();
  assert.equal((await first).ok,true);
  assert.equal(fs.readFileSync(dest,'utf8'),'video');
  assert.deepEqual(f.stages(), []);
});
test('a session ending during a pending read leaves the chosen destination unchanged', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'video');
  await f.importVideo(src); const { id } = f.ctx.privateVideos[0];
  const dest = f.input('out.mp4','old');
  replace(t, fs.promises, 'open', (old) => async function (file,...args) {
    const fd = await old.call(this,file,...args), read = fd.read.bind(fd);
    if (file.endsWith('.svid')) fd.read = async (...params) => {
      const result = await read(...params);
      f.ctx.unlocked = null; f.ctx.mode = 'locked'; f.ctx.vaultKey = null; return result;
    };
    return fd;
  });
  assert.equal((await f.exportVideo(id,dest)).error,'Not available.');
  assert.equal(fs.readFileSync(dest,'utf8'),'old');
  assert.deepEqual(f.stages(), []);
});
test('verified journal removes what Sultan made, not a later replacement', (t) => {
  const f = fixture(t), a = f.input('.sultan-part-' + 'a'.repeat(32),'owned');
  const b = f.input('.sultan-part-' + 'b'.repeat(32),'original');
  const dir = fs.mkdtempSync(path.join(f.root,'.sultan-export-'));
  f.ctx.unfinished.begin(a); f.ctx.unfinished.begin(b); f.ctx.unfinished.begin(dir);
  fs.renameSync(b,b+'.moved'); fs.mkdirSync(b); fs.writeFileSync(path.join(b,'keep'),'dummy');
  fs.writeFileSync(path.join(dir,'not-registered'),'dummy');
  unfinished(() => path.join(f.root,'unfinished.json')).clean();
  assert.equal(fs.existsSync(a),false);
  assert.equal(fs.readFileSync(path.join(b,'keep'),'utf8'),'dummy');
  assert.equal(fs.existsSync(dir),false,'the readable page in our own folder goes with it');
  assert.equal(fs.readFileSync(b+'.moved','utf8'),'original');
});
test('leftovers noted by 2.8.5 are removed, other names are not', (t) => {
  const f = fixture(t), a = f.input('out.mp4.sultan-part','keep');
  const note = path.join(f.root,'unfinished.json');
  fs.writeFileSync(note,JSON.stringify([a]));
  unfinished(() => note).clean();
  assert.equal(fs.existsSync(a),false);
  const other = f.input('mine.mp4','keep'); fs.writeFileSync(note,JSON.stringify([other]));
  unfinished(() => note).clean();
  assert.equal(fs.readFileSync(other,'utf8'),'keep');
});
test('session ending during import leaves the source, stored files and list untouched', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'video');
  replace(t, fs.promises, 'open', (old) => async function (file, ...args) {
    const handle = await old.call(this, file, ...args);
    if (file === src) handle.createReadStream = () => (async function* () {
      yield Buffer.alloc(PIECE, 7);
      f.ctx.unlocked = null; f.ctx.mode = 'locked'; f.ctx.vaultKey = null;
      yield Buffer.from('later');
    })();
    return handle;
  });
  assert.equal((await f.importVideo(src)).error,'Not available.');
  assert.deepEqual(f.ctx.privateVideos, []);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'videos')), []);
  assert.equal(fs.readFileSync(src,'utf8'),'video');
});
test('a file appearing while an export is staged is not replaced', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'video');
  await f.importVideo(src); const { id } = f.ctx.privateVideos[0];
  const dest = path.join(f.root,'out.mp4');
  replace(t, fs.promises, 'open', (old) => async function (file,...args) {
    const fd = await old.call(this,file,...args);
    if (file.endsWith('.svid')) fs.writeFileSync(dest,'new unrelated file',{flag:'wx'});
    return fd;
  });
  const result = await f.exportVideo(id,dest);
  assert.match(result.error,/another folder or name/i);
  assert.equal(fs.readFileSync(dest,'utf8'),'new unrelated file');
  assert.deepEqual(f.stages(), []);
});
test('journal persistence failure prevents writing the export', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'video');
  await f.importVideo(src); const { id } = f.ctx.privateVideos[0];
  const dest = f.input('out.mp4','old');
  replace(t, fs, 'renameSync', (old) => function (a,b) {
    if (b === path.join(f.root, 'unfinished.json')) throw err('ENOSPC');
    return old.call(this,a,b);
  });
  const result = await f.exportVideo(id,dest);
  assert.match(result.error,/space/i);
  assert.equal(fs.readFileSync(dest,'utf8'),'old');
  assert.deepEqual(f.stages(), []);
});
test('an empty verified page-export directory is removed, unmatched paths are retained', (t) => {
  const f = fixture(t), dir = fs.mkdtempSync(path.join(f.root,'.sultan-export-'));
  f.ctx.unfinished.begin(dir);
  const a = f.input('.sultan-part-' + 'd'.repeat(32),'owned');
  f.ctx.unfinished.begin(a);
  fs.renameSync(a,a+'.moved'); fs.writeFileSync(a,'replacement');
  unfinished(() => path.join(f.root,'unfinished.json')).clean();
  assert.equal(fs.existsSync(dir),false);
  assert.equal(fs.readFileSync(a,'utf8'),'replacement');
});
test('a chosen destination inside the stored video directory cannot replace a stored video', async (t) => {
  const f = fixture(t), src = f.input('a.mp4', 'video');
  await f.importVideo(src); const { id } = f.ctx.privateVideos[0];
  const stored = path.join(f.root,'videos',id+'.svid'), before = fs.readFileSync(stored);
  assert.match((await f.exportVideo(id,stored)).error,/another folder or name/i);
  assert.deepEqual(fs.readFileSync(stored),before);
  assert.equal(f.ctx.privateVideos.length,1);
});


test('missing export folder tells the user to choose another folder and allows a retry',async t=>{
  const f=fixture(t), src=f.input('dummy.mp4','benign fixture');
  await f.importVideo(src);const id=f.ctx.privateVideos[0].id;
  const dir=path.join(f.root,'removable'), file=path.join(dir,'out.mp4');
  fs.mkdirSync(dir);fs.renameSync(dir,dir+'-away');
  const result=await f.exportVideo(id,file);
  assert.match(result.error,/another folder/i);
  assert.equal(f.ctx.privateVideos.length,1);
  fs.renameSync(dir+'-away',dir);
  assert.equal((await f.exportVideo(id,file)).ok,true);
  assert.equal(fs.readFileSync(file,'utf8'),'benign fixture');
});
