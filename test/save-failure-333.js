'use strict';
// Actual registered IPC handlers with a faulting vault writer; no Electron GUI required.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm');
const Module = require('node:module');
const handlers = new Map(), load = Module._load;
Module._load = function (id, ...args) {
  if (id === 'electron') return { ipcMain: { handle: (name, fn) => handlers.set(name, fn) } };
  return load.call(this, id, ...args);
};
let loginsModule, tabsModule;
try { loginsModule = require('../saved-logins'); tabsModule = require('../saved-tabs'); }
finally { Module._load = load; }
// saved-tabs requires electron when installed rather than at load.
const clone = v => JSON.parse(JSON.stringify(v));
let fail = true, disk;
const ctx = {
  fromUI: () => true, loginsAllowed: () => true, mode: 'real', vaultKey: Buffer.alloc(32), unlocked: {},
  T: s => s, vaultBroken: false,
  favorites: [{ url: 'https://a.test/', title: 'A' }, { url: 'https://b.test/', title: 'B' }],
  logins: [{ origin: 'https://a.test', username: 'test', password: 'old', updated: 1 }],
  savedTabs: [{ name: 'Old', tabs: [{url:'https://a.test/'}], at: 1 }],
  saveVault() { if (fail) throw Object.assign(Error('disk full'), {code:'ENOSPC'}); disk = clone([this.favorites,this.logins,this.savedTabs]); }
};
const {storeBookmarks} = loginsModule(ctx);
Module._load = function(id,...args){ return id === 'electron' ? {ipcMain:{handle:(name,fn)=>handlers.set(name,fn)}} : load.call(this,id,...args); };
try { tabsModule(ctx); } finally { Module._load = load; }
const call = (name,...args)=>handlers.get(name)({},...args);
const snapshot = () => clone([ctx.favorites,ctx.logins,ctx.savedTabs]);
function retry(name, fn, check, throws = true) {
  fail = false; ctx.saveVault(); const before=snapshot(); fail=true;
  if (throws) assert.throws(fn,/disk full/); else check(fn(),false);
  assert.deepEqual(snapshot(),before,name+' memory rollback');
  assert.deepEqual(disk,before,name+' disk');
  fail=false; const result=fn(); check(result,true);
  assert.deepEqual(disk,snapshot(),name+' committed retry');
  console.log('PASS',name);
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'sultan-save-333-'));
(async()=>{
  retry('bookmark rename',()=>call('vault:rename','https://a.test/','A2'),r=>assert.equal(r[0].title,'A2'));
  retry('bookmark order',()=>call('vault:order',['https://b.test/']),r=>assert.equal(r[0].url,'https://b.test/'));
  retry('bookmark store',()=>storeBookmarks([...ctx.favorites,{url:'https://c.test/',title:'C'}]),(r,ok)=>assert.equal(!!r.ok,ok),false);
  retry('login edit',()=>call('logins:save',{origin:'https://a.test',username:'test',password:'new'}),()=>assert.equal(ctx.logins[0].password,'new'));
  retry('login remove',()=>call('logins:remove',{origin:'https://a.test',username:'test'}),r=>assert.equal(r.length,0));
  const csv=path.join(temp,'logins.csv');
  fs.writeFileSync(csv,'url,username,password\nhttps://c.test,fixture,fixture-password\n');
  process.env.SULTAN_DIALOG_PATH=csv;
  fail=true;const before=snapshot();assert.equal((await call('logins:import')).error,'There isn’t enough free space.');
  assert.deepEqual(snapshot(),before);assert.equal(call('logins:delete-csv'),false);assert(fs.existsSync(csv));
  fail=false;assert.equal((await call('logins:import')).added,1);assert.deepEqual(disk,snapshot());
  console.log('PASS CSV retry and deletion safeguard');
  ctx.vaultBroken=true;const broken=snapshot();assert.throws(()=>call('logins:save',{origin:'https://c.test',username:'fixture',password:'bad'}),/Could not save/);
  assert.throws(()=>call('logins:remove',{origin:'https://c.test',username:'fixture'}),/Could not save/);
  assert.equal((await call('logins:import')).error,'Could not save');assert.deepEqual(snapshot(),broken);ctx.vaultBroken=false;
  console.log('PASS damaged vault rejects mutations and duplicate-only import');
  retry('saved tabs save',()=>call('savedtabs:save',{name:'New',tabs:[{url:'https://b.test/'}]},false),(r,ok)=>assert.equal(r,ok?'saved':'failed'),false);
  retry('saved tabs rename',()=>call('savedtabs:save',{renameFrom:'Old',renameAt:1,name:'Renamed'},false),(r,ok)=>assert.equal(r,ok?'saved':'failed'),false);
  retry('saved tabs remove',()=>call('savedtabs:remove','Renamed'),(r,ok)=>assert.equal(r,ok),false);
  // Execute the actual savebar event handler in a minimal DOM: retry retains offer.
  const source=fs.readFileSync(path.join(__dirname,'../ui-logins.js'),'utf8').split('// Two-step sign-ins:')[0];
  const elements={}, messages=[];
  let rejected=true; const login={origin:'https://a.test',username:'fixture',password:'test'};
  const sandbox={mode:'real',settings:{saveLogins:true},document:{getElementById:id=>elements[id]??=( {hidden:true,disabled:false,addEventListener:(event,fn)=>{elements[id][event]=fn;}} )},
    window:{sultan:{loginsFor:async()=>[],loginsSave:async()=>{if(rejected)throw Error('ENOSPC');return [{origin:login.origin,username:login.username}];}}},
    toast:s=>messages.push(s),T:s=>s,URL,setTimeout:()=>0,clearTimeout:()=>{}};
  vm.createContext(sandbox);vm.runInContext(source,sandbox);
  await sandbox.offerSave(login);await elements['savebar-save'].click();
  assert.equal(messages.at(-1),'Could not save');assert.equal(elements.savebar.hidden,false);
  rejected=false;await elements['savebar-save'].click();
  assert.equal(messages.at(-1),'Login saved');assert.equal(elements.savebar.hidden,true);
  console.log('PASS savebar failed save then retry');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{delete process.env.SULTAN_DIALOG_PATH;fs.rmSync(temp,{recursive:true,force:true});});
