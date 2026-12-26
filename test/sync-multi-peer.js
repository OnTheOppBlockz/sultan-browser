'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const sync = require('../sync');
const code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // Synthetic test code, never a user's code.
const link = (name, title = name) => ({title, url:'https://' + name + '.test/',folderId:''});
const lists = (...favorites) => ({favorites,logins:[],watchLater:[]});
const key = 'b:https://old.test/';
const old = { [key]:[1000,link('old')] }, deleted = { [key]:[2000,null] };
function fixture(t, initial, peers) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-sync-three-')), handlers={};
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const [name,state] of peers) fs.writeFileSync(path.join(root,name+'.sultansync'),sync.seal(code,state));
  const ctx={mode:'real',vaultKey:Buffer.alloc(32,42),unlocked:{},vaultBroken:false,fromUI:()=>true,
    ...lists(...initial),ownRules:[],settings:{filterLists:[]},videoPrefs:{},autofillData:{addresses:[],cards:[]},
    sidePanels:[],pinnedTabs:[],workspaceList:[], savedTabs: [],syncData:null,T:s=>s,
    userFile:name=>path.join(root,name),writeFileSafe:(p,b)=>fs.writeFileSync(p,b),saveVault(){},takeFilters(){}};
  const load=Module._load;
  try { Module._load=function(name,...args){ return name==='electron'?{app:{},dialog:{showOpenDialog:async()=>({filePaths:[root]})},ipcMain:{handle:(name,fn)=>{handlers[name]=fn;},on(){}}}:load.call(this,name,...args); };
    for (const f of ['../backup-sync', '../folder-sync', '../extension-host']) delete require.cache[require.resolve(f)]; require('../backup-sync')(ctx);
  } finally { Module._load=load; }
  return {ctx,start:()=>handlers['sync:start']({},code)};
}
test('joining with two existing peer files resolves them consistently before merging the local list',async t=>{
  const a=fixture(t,[],[['sultan-a',old],['sultan-b',deleted]]);
  const b=fixture(t,[],[['sultan-a',deleted],['sultan-b',old]]);
  for(const f of [a,b]) {
    assert.equal((await f.start()).ok,true);
    assert.deepEqual(f.ctx.favorites,[]);
    assert.deepEqual(f.ctx.syncData.state[key],deleted[key]);
  }
});
test('a joining PC still retains its own existing entry and independent peer additions',async t=>{
  const peerExtra={...old,'b:https://new.test/':[1600,link('new')]};
  const f=fixture(t,[link('old','Local choice')],[['sultan-a',peerExtra],['sultan-b',deleted]]);
  assert.equal((await f.start()).ok,true);
  assert.deepEqual(f.ctx.favorites.map(x=>x.title).sort(),['Local choice','new']);
  assert.ok(f.ctx.syncData.state[key][0]>deleted[key][0]);
});
test('three PCs converge when a long-absent peer returns with a stale snapshot and the clock goes backward',()=>{
  const base=sync.stamp({},lists(link('old')),1000);
  // A removes the link while C is offline. B sees the deletion, clock later goes backward.
  let a=sync.stamp(base,lists(),8e12);
  let b=sync.merge(base,a,false);
  b=sync.stamp(b,lists(link('new')),1);
  // C still has the old snapshot, but adds an independent link with a skewed clock.
  let c=sync.stamp(base,lists(link('old'),link('c')),5);
  a=sync.merge(sync.merge(a,b,false),c,false);
  b=sync.merge(sync.merge(b,c,false),a,false);
  c=sync.merge(sync.merge(c,a,false),b,false);
  for(const state of [a,b,c]) assert.deepEqual(sync.apply(state,lists()).favorites.map(x=>x.title).sort(),['c','new']);
  assert.deepEqual(a[key],b[key]); assert.deepEqual(b[key],c[key]);
});
