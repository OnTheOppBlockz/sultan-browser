'use strict';
// Node component tests with real filesystem and crypto; not an Electron or physical power-loss test.
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto'), Module=require('node:module');
const vm=require('node:vm');
const replaceFile=require('../replace-file'), keyFile=require('../key-file'), sync=require('../sync'), unfinished=require('../unfinished'), passwords=require('../password');
const fault=code=>Object.assign(new Error('simulated storage failure'),{code});
const root=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-storage-350-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
// Exercise real shared file writer without starting Electron or the password UI.
const main=fs.readFileSync(require.resolve('../main.js'),'utf8');
const start=main.indexOf('function writeFileSafe(file, data) {');
const end=main.indexOf('\n}',start)+2;
assert.ok(start>=0&&end>start);
const writeSafe=vm.runInNewContext('('+main.slice(start,end)+')',{fs,replaceFile});
function storage(t){
  const dir=root(t), file=path.join(dir,'backup.sultanbackup'), folder=path.join(dir,'cloud');
  fs.mkdirSync(folder);
  const pw='synthetic-password', salt='9'.repeat(32);
  const auth={salt,hash:crypto.scryptSync(pw,Buffer.from(salt,'hex'),64,{N:16384,r:8,p:1,maxmem:256*1024*1024}).toString('hex')};
  const ctx={unlocked:{},mode:'real',vaultKey:crypto.randomBytes(32),vaultBroken:false,fromUI:()=>true,T:s=>s,
    userFile:n=>path.join(dir,n),readAuth:()=>auth,writeFileSafe:writeSafe,settings:{filterLists:[]},favorites:[],
    logins:[],watchLater:[],ownRules:[],videoPrefs:{},autofillData:{addresses:[],cards:[]},sidePanels:[],pinnedTabs:[],workspaceList:[],savedTabs:[],
    syncData:null,privateVideos:[],loginsAllowed:()=>true,unfinished:unfinished(()=>path.join(dir,'unfinished.json')),saveVault(){writeSafe(path.join(dir,'fixture-state.json'),JSON.stringify({favorites:ctx.favorites,syncData:ctx.syncData}))},takeFilters(){}};
  const handlers={},electron={ipcMain:{handle:(n,fn)=>handlers[n]=fn},dialog:{showSaveDialog:async()=>({filePath:file}),showOpenDialog:async()=>({filePaths:[folder]})},app:{getPath:()=>dir}};
  const load=Module._load; let api;
  try {
    Module._load=function(n,...args){if(n==='electron')return electron;if(n==='./extension-host')return ()=>({startExtensions(){}});return load.call(this,n,...args)};
    delete require.cache[require.resolve('../backup-sync')];delete require.cache[require.resolve('../folder-sync')];
    api=require('../backup-sync')(ctx);
    delete require.cache[require.resolve('../saved-logins')];
    require('../saved-logins')(ctx);
    delete require.cache[require.resolve('../private-videos')];
    require('../private-videos')(ctx);
  } finally {Module._load=load}
  return {dir,file,folder,pw,ctx,handlers,api,export:()=>handlers['backup:export']({},pw)};
}

const old=[{title:'old',url:'https://old.invalid/'}];
const newer=[...old,{title:'new',url:'https://new.invalid/'}];
const expected=(code, external)=>code==='EROFS'
  ? (external ? 'Sultan can’t save there. Choose another folder or name.' : 'Sultan can’t save its data here. Check the folder permissions and try again.')
  : 'There isn’t enough free space.';
for (const code of ['ENOSPC','EDQUOT','EROFS']) {
  test('backup preserves old file, explains '+code+', retries',async t=>{
    const f=storage(t);f.ctx.favorites=old;assert.equal((await f.export()).ok,true);
    const bytes=fs.readFileSync(f.file);f.ctx.favorites=newer;
    const open=fs.openSync;let result;
    try{fs.openSync=function(p,...args){if(typeof p==='string'&&p.startsWith(f.file+'.'))throw fault(code);return open.call(this,p,...args)};result=await f.export()}finally{fs.openSync=open}
    assert.deepEqual(fs.readFileSync(f.file),bytes);
    assert.equal(result.error,expected(code,true));
    assert.equal((await f.export()).ok,true);assert.equal(passwords.openBackup(f.pw,fs.readFileSync(f.file)).favorites.length,2);
  });
  test('sync preserves published snapshot, explains '+code+', retries',async t=>{
    const f=storage(t);f.ctx.favorites=old;
    assert.equal((await f.handlers['sync:start']({})).ok,true);
    const target=path.join(f.folder,'sultan-'+f.ctx.syncData.id+'.sultansync'),bytes=fs.readFileSync(target);
    f.ctx.favorites=newer;
    const open=fs.promises.open;let result;
    try{fs.promises.open=async function(p,...args){if(typeof p==='string'&&p.startsWith(target+'.'))throw fault(code);return open.call(this,p,...args)};result=await f.api.syncNow()}finally{fs.promises.open=open}
    assert.deepEqual(fs.readFileSync(target),bytes);
    assert.equal(result.error,expected(code,true));
    assert.equal((await f.api.syncNow()).ok,true);assert.notDeepEqual(fs.readFileSync(target),bytes);
  });
  test('favorite save + retry after '+code, t=>{
    const f=storage(t),c=f.ctx;c.favorites=old;
    const keep=c.saveVault;c.saveVault=()=>{throw fault(code)};
    const action={op:'folder',title:'New folder'};
    assert.equal(f.handlers['bookmarks:change']({},action).error,expected(code,false));
    assert.strictEqual(c.favorites,old);
    c.saveVault=keep;assert.equal(f.handlers['bookmarks:change']({},action).ok,true);assert.equal(c.favorites.length,2);
  });
  test('private video import destination error '+code+' and retry',async t=>{
    const f=storage(t),c=f.ctx;
    const input=path.join(f.folder,'source.mp4');fs.writeFileSync(input,'synthetic video');
    // storage fixture dialog normally selects the sync folder; use a direct module
    // file operation to verify the error mapping and actual encrypted sink retry.
    const api=require('../private-video-files')(c),sinkOpen=fs.openSync;
    const target=path.join(f.dir,'videos','fixture.svid');
    let thrown;
    try{fs.openSync=function(p,...args){if(typeof p==='string'&&path.basename(p).startsWith('.sultan-part-'))throw fault(code);return sinkOpen.call(this,p,...args)};new api.VaultSink('fixture')}catch(e){thrown=e}finally{fs.openSync=sinkOpen}
    assert.equal(api.fileError(thrown,false).error,expected(code,false));
    assert.equal(fs.existsSync(target),false);
    const sink=new api.VaultSink('fixture');sink.append(Buffer.from('synthetic video'));await sink.close();
    const tx=await api.commitStages([{sink,before:null}],c.unlocked);tx.finish();sink.abort();
    assert.ok(fs.statSync(target).size>0);
  });
}
test('video position save failure cannot escape timer; a new position retries',t=>{
  const f=storage(t), c=f.ctx;c.privateVideos=[{id:'one'}];let work,attempts=0;
  let fail=true;c.saveVault=()=>{attempts++;if(fail)throw fault('ENOSPC')};
  const timer=setTimeout;
  try{
    global.setTimeout=fn=>{work=fn;return 0};
    f.handlers['videos:position']({}, {id:'one',t:3});
    assert.doesNotThrow(()=>work());
    fail=false;f.handlers['videos:position']({}, {id:'one',t:4});assert.doesNotThrow(()=>work());assert.equal(attempts,2);
  }finally{global.setTimeout=timer}
});
