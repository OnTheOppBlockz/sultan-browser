'use strict';
// Real folder I/O and encryption, simulated Electron and local vault commit.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),Module=require('node:module');
const sync=require('../sync');
test('retry a partially copied cloud conflict; ignore staging and unrelated names',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-sync-conflict-350-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const cloud=path.join(dir,'cloud');fs.mkdirSync(cloud);
  const c={unlocked:{},mode:'real',vaultKey:crypto.randomBytes(32),fromUI:()=>true,T:s=>s,settings:{filterLists:[]},favorites:[],logins:[],watchLater:[],ownRules:[],videoPrefs:{},autofillData:{addresses:[],cards:[]},sidePanels:[],pinnedTabs:[],workspaceList:[],savedTabs:[],syncData:null,
    userFile:n=>path.join(dir,n),writeFileSafe:(p,b)=>fs.writeFileSync(p,b),saveVault(){},takeFilters(){}};
  const handlers={},electron={ipcMain:{handle:(n,f)=>handlers[n]=f},dialog:{showOpenDialog:async()=>({filePaths:[cloud]})}};
  const load=Module._load;let api;
  try{Module._load=function(n,...a){if(n==='electron')return electron;if(n==='./extension-host')return()=>({startExtensions(){}});return load.call(this,n,...a)};delete require.cache[require.resolve('../backup-sync')];delete require.cache[require.resolve('../folder-sync')];api=require('../backup-sync')(c)}finally{Module._load=load}
  assert.equal((await handlers['sync:start']({})).ok,true);
  const make=(title)=>sync.seal(c.syncData.code,sync.stamp({}, {favorites:[{url:'https://'+title+'.invalid/',title}],logins:[],watchLater:[],savedTabs:[],ownRules:[],ownLists:[]},Date.now()));
  const bytes=make('conflict'),conflict=path.join(cloud,'sultan-peer.sultansync (conflicted copy 2026-12-31)');
  fs.writeFileSync(conflict,bytes.subarray(0,Math.floor(bytes.length/2)));
  fs.writeFileSync(path.join(cloud,'sultan-other.sultansync (conflicted copy 2026-12-31).tmp'),make('stage'));
  fs.writeFileSync(path.join(cloud,'sultan-other.sultansync (unrelated)'),make('unrelated'));
  const stopped=await api.syncNow();assert.equal(stopped.ok,true);assert.match(stopped.status.error,/sync folder/);assert.equal(c.favorites.length,0);
  fs.writeFileSync(conflict,bytes);
  const result=await api.syncNow();assert.equal(result.ok,true);assert.equal(result.status.error,'');
  assert.deepEqual(c.favorites.map(x=>x.title),['conflict']);
  // A conflict filename inserted before the extension is already supported.
  fs.writeFileSync(path.join(cloud,'sultan-peer (conflicted copy).sultansync'),bytes);
  assert.equal((await api.syncNow()).ok,true);assert.deepEqual(c.favorites.map(x=>x.title),['conflict']);
});
