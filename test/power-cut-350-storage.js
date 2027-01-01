'use strict';
// Node component tests with real filesystem and crypto; not an Electron or physical power-loss test.
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto'), Module=require('node:module');
const vm=require('node:vm');
const replaceFile=require('../replace-file'), keyFile=require('../key-file'), sync=require('../sync'), unfinished=require('../unfinished'), passwords=require('../password');
const err=Object.assign(new Error('interrupted'),{code:'ENOSPC'});
const root=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-storage-350-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
// Exercise real shared file writer without starting Electron or the password UI.
const main=fs.readFileSync(require.resolve('../main.js'),'utf8');
const start=main.indexOf('function writeFileSafe(file, data) {');
const end=main.indexOf('\n}',start)+2;
assert.ok(start>=0&&end>start);
const writeSafe=vm.runInNewContext('('+main.slice(start,end)+')',{fs,replaceFile});
const oldAuth={salt:'1'.repeat(32),hash:'a'.repeat(128)},newAuth={salt:'2'.repeat(32),hash:'b'.repeat(128)};
for(const cut of ['before','during','flushed','published','copy']){
  test('key-file transaction '+cut,t=>{
    const f=path.join(root(t),'auth.json'); keyFile.write(f,oldAuth,writeSafe);
    let writes=0;
    const save=(file,data)=>{
      if(++writes===2&&cut==='copy')throw err;
      if(writes===1){
        if(cut==='before')throw err;
        if(cut==='during'){fs.writeFileSync(file+'.tmp',data.slice(0,20));throw err}
        if(cut==='flushed'){const fd=fs.openSync(file+'.tmp','w');try{fs.writeFileSync(fd,data);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}throw err}
        if(cut==='published'){writeSafe(file,data);throw err}
      }
      writeSafe(file,data);
    };
    try{keyFile.write(f,newAuth,save)}catch(e){assert.equal(e,err)}
    const expected=['published','copy'].includes(cut)?newAuth:oldAuth;
    assert.deepEqual(keyFile.read(f),expected);
    keyFile.repair(f,writeSafe);
    assert.deepEqual(keyFile.read(f),expected);
    assert.equal(fs.readFileSync(f,'utf8'),fs.readFileSync(f.replace('.json','.copy.json'),'utf8'));
  })
}
function storage(t){
  const dir=root(t), file=path.join(dir,'backup.sultanbackup'), folder=path.join(dir,'cloud');
  fs.mkdirSync(folder);
  const pw='synthetic-password', salt='9'.repeat(32);
  const auth={salt,hash:crypto.scryptSync(pw,Buffer.from(salt,'hex'),64,{N:16384,r:8,p:1,maxmem:256*1024*1024}).toString('hex')};
  const ctx={unlocked:{},mode:'real',vaultKey:crypto.randomBytes(32),vaultBroken:false,fromUI:()=>true,T:s=>s,
    userFile:n=>path.join(dir,n),readAuth:()=>auth,writeFileSafe:writeSafe,settings:{filterLists:[]},favorites:[],
    logins:[],watchLater:[],ownRules:[],videoPrefs:{},autofillData:{addresses:[],cards:[]},sidePanels:[],pinnedTabs:[],workspaceList:[],savedTabs:[],
    syncData:null,saveVault(){writeSafe(path.join(dir,'fixture-state.json'),JSON.stringify({favorites:ctx.favorites,syncData:ctx.syncData}))},takeFilters(){}};
  const handlers={},electron={ipcMain:{handle:(n,fn)=>handlers[n]=fn},dialog:{showSaveDialog:async()=>({filePath:file}),showOpenDialog:async()=>({filePaths:[folder]})},app:{getPath:()=>dir}};
  const load=Module._load; let api;
  try {
    Module._load=function(n,...args){if(n==='electron')return electron;if(n==='./extension-host')return ()=>({startExtensions(){}});return load.call(this,n,...args)};
    delete require.cache[require.resolve('../backup-sync')];delete require.cache[require.resolve('../folder-sync')];
    api=require('../backup-sync')(ctx);
  } finally {Module._load=load}
  return {dir,file,folder,pw,ctx,handlers,api,export:()=>handlers['backup:export']({},pw)};
}
for(const cut of ['open','write','flush','rename','published']){
  test('backup publication interruption '+cut,async t=>{
    const f=storage(t);
    f.ctx.favorites=[{url:'https://old.invalid/', title:'old'}];assert.equal((await f.export()).ok,true);
    const old=fs.readFileSync(f.file);
    f.ctx.favorites=[{url:'https://new.invalid/',title:'new'}];
    const open=fs.openSync,write=fs.writeFileSync,flush=fs.fsyncSync,rename=fs.renameSync;
    let stageFd;
    try{
      fs.openSync=function(file,...args){if(typeof file==='string'&&file.startsWith(f.file+'.')){if(cut==='open')throw err;stageFd=open.call(this,file,...args);return stageFd}return open.call(this,file,...args)};
      fs.writeFileSync=function(file,data,...args){if(file===stageFd&&cut==='write'){write.call(this,file,data.subarray(0,19),...args);throw err}return write.call(this,file,data,...args)};
      fs.fsyncSync=function(fd){if(fd===stageFd&&cut==='flush')throw err;return flush.call(this,fd)};
      fs.renameSync=function(from,to){if(to===f.file&&cut==='rename')throw err;const result=rename.call(this,from,to);if(to===f.file&&cut==='published')throw err;return result};
      await f.export();
    } finally {fs.openSync=open;fs.writeFileSync=write;fs.fsyncSync=flush;fs.renameSync=rename}
    const raw=fs.readFileSync(f.file), data=passwords.openBackup(f.pw,raw);
    if(cut==='published')assert.equal(data.favorites[0].title,'new');
    else{assert.deepEqual(raw,old);assert.equal(data.favorites[0].title,'old')}
    assert.ok(!fs.readdirSync(f.dir).some(n=>n.startsWith('backup.sultanbackup.')));
    assert.equal((await f.export()).ok,true);assert.equal(passwords.openBackup(f.pw,fs.readFileSync(f.file)).favorites[0].title,'new');
  })
}
for(const cut of ['open','write','flush','rename','published']){
  test('folder sync publication interruption '+cut,async t=>{
    const f=storage(t), c=f.ctx;
    c.favorites=[{url:'https://old.invalid/',title:'old'}];
    const first=await f.handlers['sync:start']({});assert.equal(first.ok,true,JSON.stringify(first));
    const file=path.join(f.folder,'sultan-'+c.syncData.id+'.sultansync'), old=fs.readFileSync(file);
    c.favorites=[...c.favorites,{url:'https://new.invalid/',title:'new'}];
    // An IPC start is not used for an existing enrollment. Load the real module
    // API from the storage fixture by capturing its return, see below.
    const open=fs.promises.open,rename=fs.renameSync;
    try {
      fs.promises.open=async function(p,...args){
        if(typeof p==='string'&&p.startsWith(file+'.')){
          if(cut==='open')throw err;
          const h=await open.call(this,p,...args);
          if(cut==='write')h.writeFile=async data=>{await h.write(data.subarray(0,19));throw err};
          if(cut==='flush')h.sync=async()=>{throw err};
          return h;
        }
        return open.call(this,p,...args);
      };
      fs.renameSync=function(from,to){if(to===file&&cut==='rename')throw err;const result=rename.call(this,from,to);if(to===file&&cut==='published')throw err;return result};
      await f.api.syncNow();
    } finally {fs.promises.open=open;fs.renameSync=rename}
    const raw=fs.readFileSync(file),data=sync.open(c.syncData.code,raw);
    assert.ok(data);
    if(cut==='published')assert.notDeepEqual(raw,old);
    else assert.deepEqual(raw,old);
    assert.ok(!fs.readdirSync(f.folder).some(n=>n.endsWith('.tmp')));
    assert.equal((await f.api.syncNow()).ok,true);
    const state=sync.open(c.syncData.code,fs.readFileSync(file));
    assert.deepEqual(sync.apply(state,{favorites:[],logins:[],watchLater:[],ownRules:[],ownLists:[],savedTabs:[]}).favorites.map(x=>x.title).sort(),['new','old']);
  })
}
