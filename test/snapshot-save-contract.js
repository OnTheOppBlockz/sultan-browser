// node --test test/snapshot-save-contract.js
// Actual snapshot IPC handler, real temporary files, synthetic PNGs.
// Electron dialog/nativeImage and guest/session identity are injected doubles;
// this does not assert native file dialog selection or actual Electron decoding.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { install } = require('../snapshot');

const input = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQDewHAAF0APbQfZZeAAAAAElFTkSuQmCC','base64');
const output = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgP6EBAAHRAPgsuESjAAAAAElFTkSuQmCC','base64');

async function fixture(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'sultan-snapshot-contract-'));
  t.after(() => fs.rm(folder, { recursive:true, force:true }));
  const target = path.join(folder, 'snapshot.png');
  let handler;
  const event = {};
  const hostWindow = {};
  const state = { allowed:true, url:'https://example.test/fixture', destroyed:false, guestType:'webview', empty:false };
  const guest = { getURL:()=>state.url, getType:()=>state.guestType, isDestroyed:()=>state.destroyed };
  state.guest = guest;
  state.choose = async () => ({ canceled:false, filePath:target });
  const calls = { dialogs:[], decoded:[] };
  install({
    ipcMain:{handle(name,fn){assert.equal(name,'page:snapshot');handler=fn;}},
    nativeImage:{createFromBuffer(bytes){calls.decoded.push(Buffer.from(bytes));return {isEmpty:()=>state.empty,toPNG:()=>output};}},
    dialog:{showSaveDialog(win,options){assert.equal(win,hostWindow);calls.dialogs.push(options);return state.choose();}},
    window:()=>hostWindow, allowed:e=>e===event && state.allowed,
    tabContents:(e,id)=>e===event && id===17 ? state.guest : null,
  });
  const save = (data=input,id=17,e=event)=>handler(e,id,'save',data);
  return {state,guest,calls,save,target,folder,event};
}
const absent = async file => assert.rejects(fs.stat(file), {code:'ENOENT'});
const deferred = () => {let resolve;const promise=new Promise(ok=>{resolve=ok;});return {promise,resolve};};

test('the actual handler writes nativeImage re-encoded bytes to the chosen PNG path',async t=>{
  const f=await fixture(t);
  const wrapped=Buffer.concat([Buffer.from([1,2,3]),input,Buffer.from([4,5])]);
  assert.equal(await f.save(wrapped.subarray(3,3+input.length)),true);
  assert.deepEqual(f.calls.decoded,[input]); // Respect the Uint8Array view bounds.
  assert.deepEqual(await fs.readFile(f.target),output);
  assert.deepEqual(f.calls.dialogs[0].filters,[{name:'PNG',extensions:['png']}]);
  assert.match(f.calls.dialogs[0].defaultPath,/^example\.test-\d{4}-\d{2}-\d{2}\.png$/);
});

test('native Cancel result returns false and leaves chosen target untouched',async t=>{
  const f=await fixture(t);
  await fs.writeFile(f.target, input);
  f.state.choose=async()=>({canceled:true,filePath:f.target});
  assert.equal(await f.save(),false);
  assert.deepEqual(await fs.readFile(f.target),input);
  f.state.choose=async()=>({canceled:false,filePath:f.target});
  assert.equal(await f.save(),true);
  assert.deepEqual(await fs.readFile(f.target),output);
});

test('concurrent Save is refused while the first dialog is pending, then retry works',async t=>{
  const f=await fixture(t), gate=deferred();
  f.state.choose=()=>gate.promise;
  const pending=f.save();
  assert.equal(await f.save(),null);
  assert.equal(f.calls.dialogs.length,1);
  gate.resolve({canceled:true});
  assert.equal(await pending,false);
  await absent(f.target);
  f.state.choose=async()=>({canceled:false,filePath:f.target});
  assert.equal(await f.save(),true);
  assert.equal(f.calls.dialogs.length,2);
});

for (const [label,invalidate] of [
  ['different URL',f=>{f.state.url='https://other.test/';}],
  ['guest replaced',f=>{f.state.guest={...f.guest};}],
  ['guest destroyed',f=>{f.state.destroyed=true;}],
  ['authorization revoked',f=>{f.state.allowed=false;}],
]) test('no stale PNG writes after '+label,async t=>{
  const f=await fixture(t),gate=deferred();
  f.state.choose=()=>gate.promise;
  const pending=f.save();
  invalidate(f);
  gate.resolve({canceled:false,filePath:f.target});
  assert.equal(await pending,null);
  await absent(f.target);
});

test('rejects unauthorized events, wrong targets, non-webview and local-file pages',async t=>{
  const f=await fixture(t);
  assert.equal(await f.save(input,17,{}),null);
  assert.equal(await f.save(input,18),null);
  assert.equal(await f.save(input,17.1),null);
  f.state.guestType='window';
  assert.equal(await f.save(),null);
  f.state.guestType='webview'; f.state.url='file:///example.html';
  assert.equal(await f.save(),null);
  assert.equal(f.calls.dialogs.length,0);
  assert.equal(f.calls.decoded.length,0);
  await absent(f.target);
});

test('rejects non-PNG, malformed and oversized headers before opening dialog',async t=>{
  const f=await fixture(t);
  const huge=Buffer.from(input); huge.writeUInt32BE(20001,16); huge.writeUInt32BE(20001,20);
  for (const data of ['png',new Uint8Array(20),Buffer.alloc(32),huge]) assert.equal(await f.save(data),null);
  f.state.empty=true;
  assert.equal(await f.save(),null);
  assert.equal(f.calls.decoded.length,1);
  assert.equal(f.calls.dialogs.length,0);
  await absent(f.target);
});

test('refuses non-PNG output names; upper-case PNG is accepted',async t=>{
  const f=await fixture(t), wrong=path.join(f.folder,'snapshot.txt'), upper=path.join(f.folder,'SNAPSHOT.PNG');
  f.state.choose=async()=>({canceled:false,filePath:wrong});
  assert.equal(await f.save(),null);
  await absent(wrong);
  f.state.choose=async()=>({canceled:false,filePath:upper});
  assert.equal(await f.save(),true);
  assert.deepEqual(await fs.readFile(upper),output);
});

test('dialog or filesystem error returns null and always releases the save lock',async t=>{
  const f=await fixture(t);
  f.state.choose=async()=>{throw new Error('dialog test failure');};
  assert.equal(await f.save(),null);
  f.state.choose=async()=>({canceled:false,filePath:path.join(f.folder,'missing','file.png')});
  assert.equal(await f.save(),null);
  f.state.choose=async()=>({canceled:false,filePath:f.target});
  assert.equal(await f.save(),true);
  assert.deepEqual(await fs.readFile(f.target),output);
});
