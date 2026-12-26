'use strict';
// Synthetic web addresses, encrypted temporary sync files, no real profiles.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const sync = require('../sync');
const { sameName, cleanSet, MOST } = require('../saved-tabs');

const lists = (...savedTabs) => ({ favorites: [], logins: [], watchLater: [], ownRules: [], ownLists: [], savedTabs });
const set = (name, at, suffix = 'a') => ({name, at, tabs: [
  {url:'https://' + suffix + '.example.invalid/', title: suffix, active:true, tabMuted:true, group:{id:3,name:'group',color:1,folded:true}},
  {url:'https://' + suffix + '.example.invalid/second', title:'Second'}
]});
const visible = state => sync.apply(state, lists()).savedTabs;
const start = (...rows) => sync.stamp({}, lists(...rows), 100);
const marker = 'v:saved-tabs';
const code = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const transferred = state => sync.open(code, sync.seal(code, state));

test('three PCs offline by turns: later collection wins whole, deletion does not revive', () => {
  const first = set('Work', 100, 'first');
  let a = start(first), b = transferred(a), c = transferred(a);
  // A replaces while B is offline; B replaces later but syncs much later.
  a = sync.stamp(a, lists(set('WORK', 200, 'a')), 9000);
  const winning = set('work', 300, 'b');
  b = sync.stamp(b, lists(winning), 10000);
  a = sync.merge(a, transferred(b), false);
  assert.deepEqual(visible(a), [winning]);
  b = sync.merge(b, transferred(a), false);
  assert.deepEqual(visible(b), [winning]);
  // C still has the original set and makes an unrelated addition.
  c = sync.stamp(c, lists(first, set('Travel', 150, 'c')), 11000);
  a = sync.merge(a, c, false);
  assert.deepEqual(visible(a).map(x => x.name), ['work','Travel']);
  // A deletes work, B is offline, C receives deletion before B returns.
  a = sync.stamp(a, lists(set('Travel',150,'c')), 12000);
  c = sync.merge(c, transferred(a), false);
  b = sync.merge(b, transferred(c), false);
  a = sync.merge(a, transferred(b), false);
  for (const pc of [a,b,c]) {
    assert.deepEqual(visible(pc), [set('Travel',150,'c')]);
    assert.deepEqual(pc['s:work'], [12000,null]);
  }
  // An old snapshot on a joining PC cannot revive the deleted set.
  assert.deepEqual(visible(sync.mergePeers(start(first), [b,c], true)), [set('Travel',150,'c')]);
});
test('sameName and cleanSet normalization, whole-record tie and valid fields', () => {
  const old = set('Café  ', 100, 'one'), updated = set('CAFE\u0301', 200, 'two');
  assert.ok(sameName(cleanSet(old).name, cleanSet(updated).name));
  const a = start(old), b = start(updated), win = cleanSet(updated);
  assert.deepEqual(visible(sync.merge(a,b,false)),[win]);
  assert.deepEqual(visible(sync.merge(b,a,false)),[win]);
  const x = start(set('Case',100,'x')), y = start(set('case',100,'y'));
  assert.deepEqual(visible(sync.merge(x,y,false)),visible(sync.merge(y,x,false)));
  assert.equal(visible(sync.merge(x,y,false)).length,1);
});
test('unsupported or downgraded peers cannot manufacture saved-tab deletions', () => {
  const local = start(set('Work',100));
  const legacy = { 'b:https://old.example.invalid/':[200,{url:'https://old.example.invalid/',title:'old',folderId:''}] };
  assert.deepEqual(visible(sync.merge(local,legacy,false)),visible(local));
  // Older stamp() treats unknown keys in a restored local state as absent.
  const downgraded = { ...legacy, [marker]:[10000,null], 's:work':[10000,null] };
  assert.deepEqual(visible(sync.merge(local,downgraded,false)),visible(local));
  // Upgrading that same PC must not republish a bogus deletion.
  const upgraded = sync.stamp(downgraded,lists(),11000);
  assert.equal(upgraded['s:work'],undefined);
  assert.deepEqual(visible(sync.merge(local,upgraded,false)),visible(local));
  const noSavedField = {favorites:[],logins:[],watchLater:[]};
  const noSupport = sync.stamp(local,noSavedField,10000);
  assert.deepEqual(visible(noSupport),visible(local));
  assert.equal(Object.hasOwn(sync.apply(local,noSavedField),'savedTabs'),false);
});
test('invalid collections are rejected without mixing tabs or inventing a time', () => {
  const bad = [
    { ...set('bad',100), at:undefined },
    { ...set('bad',100), at:Infinity },
    { ...set('bad',100), at:8640000000000001 },
    { ...set('bad',100), tabs:[] },
    { ...set('bad',100), tabs:[{url:'file:///synthetic'}] },
    { ...set('bad',100), tabs:Array.from({length:1001},()=>({url:'https://example.invalid/'})) }
  ];
  for (const value of bad) assert.deepEqual(visible(sync.merge({}, {[marker]:[1,true], 's:bad':[100,value]},false)),[]);
  assert.deepEqual(visible(sync.merge({}, {[marker]:[1,true], 's:wrong':[100,set('Good',100)]},false)),[]);
  assert.deepEqual(visible(sync.merge({}, {[marker]:[1,true], 's:good':[101,set('Good',100)]},false)),[]);
});
test('full saved-tabs list defers remote sets, not deletions; freed slot restores newest', () => {
  const local = Array.from({length:MOST},(_,i)=>set('Set '+i,i+1));
  let state = sync.merge(start(...local), start(set('Extra',1000)),false);
  let got = sync.apply(state,lists(...local));
  assert.equal(got.savedTabs.length,MOST);
  assert.deepEqual(got.deferred,['s:extra']);
  state = sync.stamp(state,got,1001);
  assert.ok(state['s:extra'][1]);
  got.savedTabs = got.savedTabs.filter(x=>x.name !== 'Set 0');
  state = sync.stamp(state,got,1002);
  got = sync.apply(state,got);
  assert.deepEqual(got.deferred,[]);
  assert.equal(got.savedTabs[0].name,'Extra');
  assert.deepEqual(state['s:set 0'],[1002,null]);
});
test('a later deliberate save can replace a tombstone; a stale or equal timestamp cannot',()=>{
  let state=sync.stamp(start(set('Name',100)),lists(),200);
  for (const time of [100,200]) assert.deepEqual(visible(sync.merge(state,start(set('name',time)),false)),[]);
  state=sync.stamp(state,lists(set('Name',201,'new')),202);
  assert.deepEqual(visible(state),[set('Name',201,'new')]);
});

function fixture(t, folder, initial) {
  const handlers={}, ctx={ mode:'real', vaultKey:Buffer.alloc(32,42), unlocked:{}, vaultBroken:false,
    fromUI:()=>true, ...lists(...initial), settings:{filterLists:[]},videoPrefs:{}, autofillData:{addresses:[],cards:[]},
    sidePanels:[],pinnedTabs:[],workspaceList:[],syncData:null,T:s=>s,mainWin:null,
    userFile:name=>path.join(folder,name),writeFileSafe(){},saveVault(){},takeFilters(){}, };
  const load=Module._load;
  let host;
  try {
    Module._load=function(name,...args){ return name==='electron'?{app:{},dialog:{showOpenDialog:async()=>({filePaths:[folder]})},
      ipcMain:{handle:(name,fn)=>{handlers[name]=fn;},on(){}}}:load.call(this,name,...args); };
    for(const f of ['../backup-sync','../folder-sync','../extension-host']) delete require.cache[require.resolve(f)];
    host=require('../backup-sync')(ctx);
  } finally { Module._load=load; }
  return {ctx,host,start:code=>handlers['sync:start']({},code)};
}
test('real folder-sync and backup-sync transaction persists imported sets and rolls back a failed save',async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-saved-sync-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const a=fixture(t,folder,[set('A',100)]), b=fixture(t,folder,[set('B',200)]);
  assert.equal((await a.start()).ok,true);
  assert.equal((await b.start(a.ctx.syncData.code)).ok,true);
  assert.deepEqual(b.ctx.savedTabs,[set('B',200),set('A',100)]);
  const prior=structuredClone(a.ctx.syncData);
  a.ctx.saveVault=()=>{throw new Error('test disk full');};
  assert.equal((await a.host.syncNow()).ok,false);
  assert.deepEqual(a.ctx.savedTabs,[set('A',100)]);
  assert.deepEqual(a.ctx.syncData,prior);
  a.ctx.saveVault=()=>{};
  assert.equal((await a.host.syncNow()).ok,true);
  assert.deepEqual(a.ctx.savedTabs,[set('B',200),set('A',100)]);
  a.ctx.savedTabs=a.ctx.savedTabs.filter(x=>x.name!=='A');
  assert.equal((await a.host.syncNow()).ok,true);
  assert.equal((await b.host.syncNow()).ok,true);
  assert.deepEqual(b.ctx.savedTabs,[set('B',200)]);
});
