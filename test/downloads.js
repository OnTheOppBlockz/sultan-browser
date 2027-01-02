const test = require('node:test');
const assert = require('node:assert/strict');
const { finished, act } = require('../download-actions');

test('only failed or cancelled HTTP(S) downloads have a retry URL', async () => {
  const calls = [];
  for (const state of ['cancelled', 'interrupted']) {
    for (const url of ['https://example.org/a', 'blob:https://example.org/id', 'file:///local', 'https://user:pass@example.org']) {
      const row = finished({ getURLChain: () => [url] }, state);
      assert.equal(await act(new Map([[1, row]]), 1, 'retry', { retry: u => calls.push(u) }), url === 'https://example.org/a');
    }
  }
  assert.deepEqual(calls, ['https://example.org/a', 'https://example.org/a']);
});

test('a resumable interruption stays live until done and accepts cancel or resume', async () => {
  const calls = [];
  const item = { getState:() => 'interrupted', canResume:() => true,
    resume:() => calls.push('resume'), cancel:() => calls.push('cancel') };
  const rows = new Map([[7,item]]);
  assert.equal(await act(rows,7,'forget'),false);
  assert.equal(await act(rows,7,'retry',{ retry:assert.fail }),false);
  assert.equal(await act(rows,7,'resume'),true);
  assert.equal(await act(rows,7,'cancel'),true);
  assert.deepEqual(calls,['resume','cancel']);
  assert.equal(rows.get(7),item);
  rows.set(7,finished(item,'interrupted'));
  assert.equal(await act(rows,7,'cancel'),false);
  assert.equal(await act(rows,7,'forget'),true);
});

test('cancel revokes automatic opening before a racing completion callback', async () => {
  const { requestOpen, requested } = require('../download-actions');
  let state = 'progressing';
  const observed = [];
  const makeItem = () => ({ getState:() => state, getURL:() => 'https://example.test/a.png',
    getFilename:() => 'a.png', getSavePath:() => '/a.png', getMimeType:() => 'image/png',
    canResume:() => true, cancel:() => observed.push(requested(item)) });
  let item;
  for (const phase of ['progressing','interrupted']) {
    item = makeItem();
    const rows = new Map([[1,item]]);
    state = 'progressing';
    assert(requestOpen(item,true));
    state = phase;
    assert.equal(await act(rows,1,'cancel'),true);
    assert.equal(requested(item),false);
  }
  assert.deepEqual(observed,[false,false]);
  item = makeItem();
  state = 'progressing';
  assert(requestOpen(item,true));
  state = 'interrupted';
  assert(requestOpen(item,false));
  assert(!requested(item));
  assert(!requestOpen(item,true));
});

test('a late checkbox request after cancel cannot reopen the item or affect a retry', async t => {
  const { requestOpen, requested, eligibleImage, openCompletedImage } = require('../download-actions');
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sultan-cancel-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const file = path.join(dir,'photo.png');
  fs.writeFileSync(file, Buffer.from('89504e470d0a1a0a','hex'));
  const makeItem = () => ({
    getState:() => 'progressing', getURL:() => 'https://example.test/photo.png',
    getFilename:() => 'photo.png', getSavePath:() => file, getMimeType:() => 'image/png',
    cancel() {}, // The done notification has not reached the app yet.
  });
  const calls = [];
  const done = item => openCompletedImage(item,'completed',() => true,async name => { calls.push(name); });
  for (const optedIn of [false,true]) {
    const item = makeItem();
    if (optedIn) assert(requestOpen(item,true));
    assert(await act(new Map([[1,item]]),1,'cancel'));
    assert.equal(requestOpen(item,true),false);
    assert.equal(requested(item),false);
    assert.equal(eligibleImage(item),false);
    await done(item);
    assert.deepEqual(calls,[]);
  }
  const retry = makeItem();
  assert.equal(requested(retry),false);
  assert(requestOpen(retry,true));
  await done(retry);
  assert.deepEqual(calls,[file]);
});

test('open, reveal and drag only use a tracked, completed file', async () => {
  const events = [];
  const services = Object.fromEntries(['drag', 'show', 'open'].map(key => [key, file => { events.push([key, file]); }]));
  const rows = new Map([[1, finished({ getSavePath: () => '/saved' }, 'completed')],
    [2, { getState: () => 'completed', getSavePath: () => '' }], [3, { getState: () => 'progressing' }]]);
  for (const key of ['drag', 'show', 'open']) {
    for (const id of [1, 2, 3, 4]) assert.equal(await act(rows, id, key, services), id === 1);
  }
  assert.equal(await act(rows, 1, 'forget'), true);
  assert.equal(await act(rows, 1, 'forget'), false);
  assert.equal(await act(rows, 1, 'drag', services), false);
  assert.equal(await act(rows, 3, 'forget'), false);
  assert.deepEqual([...rows.keys()], [2,3]);
  assert.deepEqual(events, [['drag', '/saved'], ['show', '/saved'], ['open', '/saved']]);
});

test('unknown, forgotten, active and concurrent retries never cause extra dispatches', async () => {
  const url = 'https://downloads.test/one';
  const record = finished({ getURLChain: () => [url] }, 'interrupted');
  const items = new Map([[2, record], [3, { getState: () => 'progressing' }]]);
  const calls = [];
  let release;
  const services = { retry: u => { calls.push(u); return new Promise(resolve => { release = resolve; }); } };
  const retry = id => act(items, id, 'retry', services);
  assert.equal(await retry(1), false);
  assert.equal(await retry('2'), false);
  assert.equal(await retry(3), false);
  const first = retry(2);
  assert.equal(await retry(2), false);
  assert.deepEqual(calls, [url]);
  release();
  assert.equal(await first, true);
  await assert.rejects(act(items, 2, 'retry', { retry: async () => { throw Error('offline'); } }), /offline/);
  const afterFailure = retry(2);
  release();
  assert.equal(await afterFailure, true);
  assert.equal(await act(items, 2, 'forget', services), true);
  assert.equal(await retry(2), false);
  assert.deepEqual(calls, [url, url]);
});

test('retry eligibility requires a replayable ordinary download throughout the URL chain', async () => {
  const url = 'https://downloads.test/a';
  for (const data of [{ stream:true }, { private:true }, { getURLChain:undefined },
    { getURL: () => 'blob:https://downloads.test/a' },
    { getURLChain: () => [url,'file:///not-web'] },
    { getURLChain: () => ['blob:https://downloads.test/a',url] }]) {
    const row = finished({ getURLChain: () => [url], ...data }, 'failed');
    assert.equal(row.retry, '');
    assert.equal(await act(new Map([[1,row]]), 1, 'retry', { retry: assert.fail }), false);
  }
  for (const state of ['cancelled','interrupted','failed']) {
    assert.equal(finished({ getURLChain: () => [], getURL: () => url }, state).retry, url);
  }
});

test('actual retry IPC uses the tracked id and re-enters the normal will-download path', async () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const path = require('node:path');
  const { EventEmitter } = require('node:events');
  const source = require('./source')('main.js');
  const listener = source.indexOf("ses.on('will-download'");
  const ipc = source.indexOf("ipcMain.handle('download:action'");
  const ses = new EventEmitter(), frame = {}, sender = { senderFrame: frame, sender:{ mainFrame:frame } };
  const downloads = new Map(), urls = [];
  const original = 'https://files.test/one';
  let invoke, blocked = 0;
  const spaces = { noteDownload() {}, downloadSession: () => ses };
  const sandbox = { ses, spaces, ctx: undefined, path, downloads, awayDownloads:new Map(), downloadNews:new Map(), mode:'real', downloadActions:require('../download-actions'), PARTITION:'test',
    session:{fromPartition: () => ses}, bossActive:false, fromUI:e => e === sender,
    ipcMain:{handle: (key, fn) => { invoke = fn; }}, settings:{downloadGuard:true},
    RISKY_EXT:new Set(['.exe']), notify() {}, mainWin:null, process:{env:{}},
    wanted:[], videoNames:new Map(), downloadSeq:20, keptPrograms:new Set(), refusedPrograms:new Set(), taskbarProgress() {} };
  vm.runInNewContext(source.slice(listener, source.indexOf('\n}', listener)), sandbox);
  vm.runInNewContext(source.slice(ipc, source.indexOf('\n});',ipc) + 4), sandbox);
  ses.downloadURL = url => {
    urls.push(url);
    const item = Object.assign(new EventEmitter(), { getFilename:() => 'sample.txt', getURL:() => url, getCurrentBytesPerSecond:() => 0,
      isPaused:() => false, getReceivedBytes:() => 0, getTotalBytes:() => 0, getSavePath:() => '', getMimeType:() => '' });
    ses.emit('will-download', {}, item);
  };
  downloads.set(1, finished({ getURLChain: () => [original] }, 'cancelled'));
  const opts = { id:1, action:'retry', url:'https://ignored.test/' };
  assert.equal(await invoke(sender, { ...opts, id:999 }), false);
  // The actual service returns void. A second message in the same batch
  // can arrive after the first handler has already yielded a microtask.
  const first = invoke(sender, opts);
  await Promise.resolve();
  assert.deepEqual(await Promise.all([first, invoke(sender,opts)]), [true,false]);
  assert.deepEqual(urls, [original]);
  assert.equal(downloads.get(21).getURL(), original);
  ses.emit('will-download', {}, { getFilename:() => 'blocked.exe', getURL:() => 'https://files.test/blocked.exe', cancel:() => { blocked++; } });
  assert.equal(blocked, 1);
  assert.equal(downloads.size, 2);
  downloads.delete(1);
  assert.equal(await invoke(sender, opts), false);
});

test('folder chooser cancellation, stale dialogs, reset and window isolation', async t => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sultan-chooser-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const { change } = require('../download-actions').locationController();
  const owner = {};
  const initial = { folder:'', ask:true, available:false };
  const choose = () => ({ filePaths:[dir] });
  assert.deepEqual(await change(owner, 'read'), initial);
  assert.equal(await change(owner, 'automatic'), null);
  assert.equal(await change(owner, 'choose', choose, () => false), null);
  assert.deepEqual(await change(owner, 'choose', choose, () => true), { folder:dir, ask:true, available:true });
  const selected = await change(owner, 'automatic');
  assert.deepEqual(await change(owner, 'choose', () => ({ canceled:true }), () => true), selected);
  assert.deepEqual(await change({}, 'read'), initial);
  const pending = change(owner, 'choose', choose, () => true);
  assert.deepEqual(await change(owner, 'reset'), initial);
  assert.equal(await pending, null);
  assert.deepEqual(await change(owner, 'read'), initial);
});

test('automatic saving never overwrites, numbers taken names and asks for unusual ones', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { EventEmitter } = require('node:events');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sultan-save-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const owner = {};
  const { change, apply } = require('../download-actions').locationController();
  const item = name => {
    const row = new EventEmitter();
    row.setSavePath = file => { row.file = file; };
    row.setSaveDialogOptions = opts => { row.suggestion = opts.defaultPath; };
    apply(owner, row, name);
    return row;
  };
  await change(owner, 'choose', () => ({ filePaths:[dir] }), () => true);
  assert.equal(item('a.pdf').suggestion, path.join(dir,'a.pdf'));
  assert.equal(item('a.pdf').file, undefined);
  await change(owner,'automatic');
  // A failed automatic save falls back to the dialog. Cancelling it
  // later must not release a newer download's reservation.
  const fallback = new EventEmitter();
  fallback.setSaveDialogOptions = () => {};
  fallback.setSavePath = () => { throw Error('Unavailable'); };
  apply(owner, fallback, 'retry.pdf');
  const retry = item('retry.pdf');
  assert.equal(retry.file, path.join(dir,'retry.pdf'));
  fallback.emit('done', {}, 'cancelled');
  assert.equal(item('RETRY.pdf').file, path.join(dir,'RETRY (1).pdf'));
  retry.emit('done', {}, 'cancelled');
  assert.equal(item('retry.pdf').file, path.join(dir,'retry.pdf'));

  const first = item('a.pdf');
  assert.equal(first.file,path.join(dir,'a.pdf'));
  assert.equal(item('A.pdf').file,path.join(dir,'A (1).pdf'));
  first.emit('done');
  fs.writeFileSync(first.file,'keep');
  for (const name of ['../a.pdf','CON.txt','NUL','file.','file ','sub/file.pdf','.hidden','odd\u202etxt.exe','odd\u200fname','a'.repeat(250) + '.txt']) {
    assert.equal(item(name).file,undefined);
  }
  assert.equal(item('a.pdf').file,path.join(dir,'a (2).pdf'));
  fs.writeFileSync(path.join(dir,'b.tar.gz'),'');
  assert.equal(item('b.tar.gz').file,path.join(dir,'b (1).tar.gz'));
  assert.equal(item('test.exe').file,path.join(dir,'test.exe'));
  assert.equal(fs.readFileSync(first.file,'utf8'),'keep');
  assert.equal(item('fresh.png').file,path.join(dir,'fresh.png'));
  await change(owner,'ask');
  assert.equal(item('other.txt').file,undefined);
});

test('open on completion is opt-in, single-use, and limited to matching local images', async t => {
  const { requestOpen, openCompletedImage, requested } = require('../download-actions');
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'sultan-image-'));
  t.after(() => fs.rmSync(dir,{ recursive:true, force:true }));
  const file = path.join(dir,'sample.png');
  const item = {
    getState:() => 'progressing', getURL:() => 'https://example.test/sample.png',
    getSavePath:() => file, getFilename:() => 'sample.png', getMimeType:() => 'image/png'
  };
  const calls = [];
  const done = (state = 'completed', current = () => true) =>
    openCompletedImage(item, state, current, async f => { calls.push(f); });
  fs.writeFileSync(file, Buffer.from('89504e470d0a1a0a','hex'));
  await done();
  for (const change of [{ getFilename:() => 'sample.exe' }, { getSavePath:() => file + '.exe' },
    { getURL:() => 'http://example.test/sample.png' }, { getMimeType:() => 'text/html' },
    { getState:() => 'completed' }]) assert.equal(requestOpen({ ...item, ...change },true),false);
  assert(requestOpen(item,true));
  assert(requested(item));
  assert(requestOpen(item,false));
  await done();
  for (const state of ['cancelled','interrupted']) {
    requestOpen(item,true);
    await done(state);
    assert(!requested(item));
  }
  requestOpen(item,true);
  await done('completed', () => false);
  requestOpen(item,true);
  fs.writeFileSync(file,'Not a PNG');
  await done();
  assert.deepEqual(calls,[]);
  fs.writeFileSync(file, Buffer.from('89504e470d0a1a0a','hex'));
  const alternate = path.join(dir,'other.png');
  fs.copyFileSync(file, alternate);
  assert(requestOpen(item,true));
  item.getSavePath = () => alternate;
  await done();
  assert.deepEqual(calls,[]);
  assert(!requested(item));
  item.getSavePath = () => file;
  requestOpen(item,true);
  await done();
  await done();
  assert.deepEqual(calls,[file]);
});

test('cancelling the latest folder picker invalidates earlier pending choices for that window', async t => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sultan-chooser-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const originalDir = path.join(dir,'original'), otherDir = path.join(dir,'other'), staleDir = path.join(dir,'stale');
  for (const folder of [originalDir,otherDir,staleDir]) fs.mkdirSync(folder);
  const { change } = require('../download-actions').locationController();
  const owner = {};
  const current = () => true;
  await change(owner, 'choose', () => ({ filePaths:[originalDir] }), current);
  const original = await change(owner, 'automatic');
  let finish;
  const older = change(owner, 'choose', () => new Promise(resolve => { finish = resolve; }), current);
  const other = change({}, 'choose', () => ({ filePaths:[otherDir] }), current);
  assert.deepEqual(await change(owner, 'choose', () => ({ canceled:true }), current), original);
  finish({ filePaths:[staleDir] });
  assert.equal(await older, null);
  assert.deepEqual(await change(owner, 'read'), original);
  assert.deepEqual(await other, { folder:otherDir, ask:true, available:true });
});

test('queued controls cannot revive or forget a download after native cancellation was requested', async () => {
  const calls = [];
  const item = { getState:() => 'interrupted', canResume:() => true,
    cancel:() => calls.push('cancel'), resume:() => calls.push('resume'),
    getURLChain:() => ['https://example.test/large-file'] };
  const rows = new Map([[1,item]]);
  assert.equal(await act(rows,1,'cancel'),true);
  // Native notification is still queued; the old handle can still report a resumable state.
  for (const action of ['resume','cancel','forget','retry']) {
    assert.equal(await act(rows,1,action,{ retry:assert.fail }),false,action);
  }
  assert.deepEqual(calls,['cancel']);
  assert.equal(rows.get(1),item);
  rows.set(1,finished(item,'cancelled'));
  assert.equal(await act(rows,1,'retry',{ retry: url => calls.push(url) }),true);
  assert.equal(await act(rows,1,'forget'),true);
  assert.deepEqual(calls,['cancel','https://example.test/large-file']);
});

test('a rejected native cancel can be attempted again but never restores image auto-open consent', async () => {
  const { requestOpen, requested } = require('../download-actions');
  let attempts = 0;
  const item = { getState:() => 'progressing', getURL:() => 'https://example.test/a.png',
    getFilename:() => 'a.png', getSavePath:() => '/a.png', getMimeType:() => 'image/png',
    cancel:() => { if (++attempts === 1) throw Error('native cancellation failed'); } };
  const rows = new Map([[1,item]]);
  assert.equal(requestOpen(item,true),true);
  await assert.rejects(act(rows,1,'cancel'), /native cancellation failed/);
  assert.equal(requested(item),false);
  assert.equal(requestOpen(item,true),false);
  assert.equal(await act(rows,1,'cancel'),true);
  assert.equal(await act(rows,1,'cancel'),false);
  assert.equal(attempts,2);
});
