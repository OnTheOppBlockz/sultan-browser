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

test('open, reveal and drag only use a tracked, completed file', async () => {
  const events = [];
  const services = Object.fromEntries(['drag', 'show', 'open'].map(key => [key, file => { events.push([key, file]); }]));
  const rows = new Map([[1, finished({ getSavePath: () => '/saved' }, 'completed')],
    [2, { getState: () => 'completed', getSavePath: () => '' }], [3, { getState: () => 'progressing' }]]);
  for (const key of ['drag', 'show', 'open']) {
    for (const id of [1, 2, 3, 4]) assert.equal(await act(rows, id, key, services), id === 1);
  }
  assert.equal(await act(rows, 1, 'forget'), true);
  assert.equal(await act(rows, 1, 'drag', services), false);
  assert.equal(await act(rows, 3, 'forget'), false);
  assert.deepEqual(events, [['drag', '/saved'], ['show', '/saved'], ['open', '/saved']]);
});

test('folder chooser cancellation, stale dialogs, reset and window isolation', async () => {
  const { change } = require('../download-actions').locationController();
  const owner = {};
  const initial = { folder:'', ask:true };
  const choose = () => ({ filePaths:['/selected'] });
  assert.deepEqual(await change(owner, 'read'), initial);
  assert.equal(await change(owner, 'automatic'), null);
  assert.equal(await change(owner, 'choose', choose, () => false), null);
  assert.deepEqual(await change(owner, 'choose', choose, () => true), { folder:'/selected', ask:true });
  const selected = await change(owner, 'automatic');
  assert.deepEqual(await change(owner, 'choose', () => ({ canceled:true }), () => true), selected);
  assert.deepEqual(await change({}, 'read'), initial);
  const pending = change(owner, 'choose', choose, () => true);
  assert.deepEqual(await change(owner, 'reset'), initial);
  assert.equal(await pending, null);
  assert.deepEqual(await change(owner, 'read'), initial);
});

test('automatic saving requires opt-in and prompts on existing, pending or unsupported names', async t => {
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
  const first = item('a.pdf');
  assert.equal(first.file,path.join(dir,'a.pdf'));
  assert.equal(item('A.pdf').file,undefined);
  first.emit('done');
  fs.writeFileSync(first.file,'keep');
  for (const name of ['a.pdf','../a.pdf','CON.txt','test.exe','test.html','file.zip','sub/file.pdf']) {
    assert.equal(item(name).file,undefined);
  }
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
  requestOpen(item,true);
  await done();
  await done();
  assert.deepEqual(calls,[file]);
});
