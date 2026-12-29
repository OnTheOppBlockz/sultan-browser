// Source-model tests only; native Sultan updater not run. No network, executable or real account data.
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {EventEmitter}=require('node:events');
const root=path.join(__dirname,'..'),source=fs.readFileSync(path.join(root,'updates.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(outcomes){
  const calls=new Map(),u=new EventEmitter(),asked=[],notices=[];let current=-1,release,clock=1000,allow=true;
  u.setFeedURL=()=>{current++;asked.push(current)};
  u.verifySignature=async()=>null;
  u.checkForUpdates=async()=>{
    const result=outcomes[current];
    if(result==='unavailable')throw Error('fixture unavailable');
    if(result==='current')return {isUpdateAvailable:false};
    const downloadPromise=(async()=>{
      await new Promise(r=>{release=r});
      if(result==='interrupted')throw Error('fixture interrupted');
      const verified=await u.verifySignature('fictional file');
      if(verified)throw Error('fixture verification decision');
      u.emit('update-downloaded',{version:'9.0.0',decision:result});
    })();downloadPromise.catch(()=>{});return {isUpdateAvailable:true,downloadPromise};
  };
  const ctx={settings:{autoUpdate:true},fromUI:()=>allow,mode:'real',vaultKey:'fixture',userFile:n=>n,mainWin:{isDestroyed:()=>false,webContents:{send:(...a)=>notices.push(a)}}};
  const parts={electron:{app:{isPackaged:true},ipcMain:{handle:(n,f)=>calls.set(n,f)}},fs:{rm(){}},'electron-updater':{autoUpdater:u},'./package.json':{updateKeys:['fixture']},'./update-check':{guard:()=>{u.verifySignature=async()=>outcomes[current]==='refused'?'synthetic refusal':null;return async info=>info.decision!=='not verified'}}};
  const module={exports:{}};vm.runInNewContext(source,{module,require:n=>parts[n],process:{env:{},versions:process.versions},setTimeout:()=>0,setInterval:()=>0,clearInterval(){},Date:{now:()=>clock},setImmediate});module.exports(ctx).setupUpdater();
  const status=async wait=>JSON.parse(JSON.stringify(await calls.get('update:status')({},wait)));
  return {status,check:()=>calls.get('update:check')({}),asked,notices,ctx,deny:()=>{allow=false},time:n=>{clock=n},finish:()=>release()};
}
async function nextTurn(){await tick();await tick();}
test('idle status reads are passive and use no made-up timestamp',async()=>{const f=fixture(['current','current']);assert.deepEqual(await f.status(),{state:'idle',checkedAt:null});assert.deepEqual(f.asked,[]);f.time(2222);assert.equal(await f.check(),'newest');assert.deepEqual(await f.status(true),{state:'newest',checkedAt:2222});});
test('partial response is distinct from a wholly unavailable check',async()=>{const a=fixture(['unavailable','current']);await a.check();assert.equal((await a.status(true)).state,'partial');const b=fixture(['unavailable','unavailable']);await b.check();assert.equal((await b.status(true)).state,'failed');});
test('a verification refusal is shown only after the actual guard result',async()=>{const f=fixture(['refused','current']);assert.equal(await f.check(),'found');assert.deepEqual(await f.status(),{state:'found',checkedAt:null});const waiting=f.status(true);f.time(3333);f.finish();assert.deepEqual(await waiting,{state:'refused',checkedAt:3333});assert.deepEqual(f.notices,[]);});
test('a later successful source yields ready, not a stale refusal',async()=>{const f=fixture(['refused','good']);await f.check();f.finish();await nextTurn();assert.deepEqual(f.asked,[0,1]);f.time(4444);f.finish();assert.deepEqual(await f.status(true),{state:'ready',checkedAt:4444});assert.equal(f.notices.length,1);});
test('post-download verification refusal is distinct from a transfer interruption',async()=>{const f=fixture(['not verified','current']);await f.check();f.finish();assert.equal((await f.status(true)).state,'refused');const g=fixture(['interrupted','current']);await g.check();g.finish();assert.equal((await g.status(true)).state,'partial');});
test('status wait does not grant access after its caller is no longer authorized',async()=>{const f=fixture(['good','current']);await f.check();const p=f.status(true);f.deny();f.finish();assert.equal(await p,null);assert.equal(await f.status(),null);});
test('status remains private to the ordinary unlocked shell',async()=>{const f=fixture(['current','current']);f.ctx.mode='decoy';assert.equal(await f.status(),null);f.ctx.mode='real';f.ctx.vaultKey=null;assert.equal(await f.status(),null);assert.deepEqual(f.asked,[]);});
