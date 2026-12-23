'use strict';
// Regression-only audit of asynchronous export invalidation. Uses real temporary
// filesystem paths and synthetic Electron events; not a native-dialog test.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { test, mock } = require('node:test');
const { install } = require('../page-export');

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sultan-export-stages-'));
  t.after(() => fs.rm(dir, {recursive:true, force:true}));
  let session = Symbol(), owner = {}, guest, allowed = true, handler;
  let reached, release, choice;
  const wc = new EventEmitter(), event = {};
  let url = 'https://fixture.test/page';
  const pdf = path.join(dir,'out.pdf'), html = path.join(dir,'out.html');
  await fs.writeFile(pdf,'original');
  await fs.writeFile(html,'original');
  guest = wc;
  Object.assign(wc, {
    getType: () => 'webview', getURL: () => url, isDestroyed: () => false,
    printToPDF: async () => Buffer.from('%PDF-fixture'),
    savePage: async file => fs.writeFile(file,'<p>fixture</p>'),
  });
  install({session:()=>session, owner:()=>owner,
    allowed:e=>e===event && allowed, tabContents:(_,id)=>id===1?guest:null,
    ipcMain:{handle(name,fn){assert.equal(name,'page:export');handler=fn;}},
    dialog:{showSaveDialog:async()=>({filePath:choice})},
  });
  return {dir,wc,event,pdf,html,
    export(format='pdf') {choice=format==='pdf'?pdf:html;return handler(event,1,format,{});},
    pause(object, method, after = false) {
      reached = deferred(); release = deferred();
      const original = object[method].bind(object);
      let paused = false;
      const m = mock.method(object,method, async (...args) => {
        if (paused) return original(...args);
        paused = true;
        let result;
        if (after) result = await original(...args);
        reached.resolve(); await release.promise;
        return after ? result : original(...args);
      });
      return { reached:reached.promise, resume:()=>release.resolve(), restore:()=>m.mock.restore() };
    },
    lockAndUnlock() { session=null; allowed=false; session=Symbol(); allowed=true; },
    bossRoundTrip() { session=Symbol(); allowed=false; allowed=true; },
    replaceOwner() { owner={}; }, replaceGuest() { guest=new EventEmitter(); },
    navigate() {url='https://fixture.test/next'; wc.emit('did-start-navigation',{isMainFrame:true});},
    async original(format) {assert.equal(await fs.readFile(format==='pdf'?pdf:html,'utf8'),'original');},
    async clean() {assert.deepEqual((await fs.readdir(dir)).sort(),['out.html','out.pdf']);assert.equal(wc.listenerCount('did-start-navigation'),0);},
  };
}

// Delay each operation at the time its async result becomes available. The
// write/HTML/lstat cases ensure staged bytes never replace the original.
for (const [label, target, method, format, after] of [
  ['temporary directory creation','fs','mkdtemp','pdf',true],
  ['PDF generation','wc','printToPDF','pdf',true],
  ['PDF stage write','fs','writeFile','pdf',true],
  ['HTML stage write','wc','savePage','html',true],
  ['final stat','fs','lstat','pdf',true],
]) {
  for (const transition of ['lockAndUnlock','bossRoundTrip']) {
    test(`${label}: ${transition} rejects stale output and allows retry`, {timeout:3000}, async t => {
      const f=await fixture(t);
      const hold=f.pause(target==='fs'?fs:f.wc, method, after);
      try {
        const pending=f.export(format);
        await hold.reached;
        f[transition](); hold.resume();
        assert.equal(await pending,false);
      } finally {hold.resume();hold.restore();}
      await f.original(format); await f.clean();
      assert.equal(await f.export(format),true);
      assert.equal(await fs.readFile(format==='pdf'?f.pdf:f.html,'utf8'),format==='pdf'?'%PDF-fixture':'<p>fixture</p>');
      await f.clean();
    });
  }
}

for (const transition of ['replaceOwner','replaceGuest','navigate']) {
  test(`final stat: ${transition} prevents commit`, {timeout:3000}, async t => {
    const f=await fixture(t), hold=f.pause(fs,'lstat',true);
    try {
      const pending=f.export(); await hold.reached;
      f[transition](); hold.resume(); assert.equal(await pending,false);
    } finally {hold.resume();hold.restore();}
    await f.original('pdf'); await f.clean();
  });
}

// The original contract explicitly excludes an OS rename already submitted.
// This case documents the boundary instead of pretending it is cancellable.
test('already submitted rename may complete after invalidation', {timeout:3000}, async t=>{
  const f=await fixture(t), hold=f.pause(fs,'rename',true);
  try {
    const pending=f.export(); await hold.reached;
    f.lockAndUnlock(); hold.resume(); assert.equal(await pending,true);
  } finally {hold.resume();hold.restore();}
  assert.equal(await fs.readFile(f.pdf,'utf8'),'%PDF-fixture'); await f.clean();
});
