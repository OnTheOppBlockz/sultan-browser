'use strict';
// Real temporary files and killed Node children; Electron extension loader is mocked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const DIR = '123456789abc', ID = 'a'.repeat(32), OTHER = 'abcdefabcdef', OTHER_ID = 'b'.repeat(32);
const manifest = version => ({ name: 'Synthetic extension', version, manifest_version: 3, optional_permissions: ['cookies'], action: {} });
function zipFor(version, extensionName = 'Synthetic extension') {
  const name = Buffer.from('manifest.json'), data = Buffer.from(JSON.stringify({ ...manifest(version), name: extensionName }));
  const crc = zlib.crc32(data);
  const local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20,4); local.writeUInt32LE(crc,14); local.writeUInt32LE(data.length,18); local.writeUInt32LE(data.length,22); local.writeUInt16LE(name.length,26);
  central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20,4); central.writeUInt16LE(20,6); central.writeUInt32LE(crc,16); central.writeUInt32LE(data.length,20); central.writeUInt32LE(data.length,24); central.writeUInt16LE(name.length,28);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1,8); end.writeUInt16LE(1,10); end.writeUInt32LE(central.length + name.length,12); end.writeUInt32LE(local.length + name.length + data.length,16);
  return Buffer.concat([local,name,data,central,name,end]);
}
function paths(dir) {
  const home = path.join(dir,'extensions');
  return { home, root: path.join(home,DIR), list: path.join(home,'list.json'), pkg: path.join(dir,'new.zip') };
}
function prepare(dir) {
  const p = paths(dir);
  fs.mkdirSync(p.root,{recursive:true}); fs.writeFileSync(path.join(p.root,'manifest.json'),JSON.stringify(manifest('1.0')));
  fs.writeFileSync(p.list,JSON.stringify({[DIR]:{on:true, id:ID, version:'1.0', allowed:['cookies'], installToken:'old'}}));
  fs.writeFileSync(p.pkg,zipFor('2.0'));
  return p;
}
function addHealthy(p) {
  const root = path.join(p.home, OTHER);
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root,'manifest.json'), JSON.stringify({...manifest('1.0'),name:'Healthy extension'}));
  const list = JSON.parse(fs.readFileSync(p.list));
  list[OTHER] = {on:true,id:OTHER_ID,version:'1.0',allowed:[]};
  fs.writeFileSync(p.list,JSON.stringify(list));
}
const saved = p => JSON.parse(fs.readFileSync(p.list));
const fault = () => Object.assign(new Error('unavailable'),{code:'EIO'});
function make(dir, crash) {
  const loaded = new Map(), p = paths(dir);
  const ses = { extensions: {
    async loadExtension(root) {
      const m = JSON.parse(fs.readFileSync(path.join(root,'manifest.json')));
      const id = m.name === 'Synthetic extension' ? ID : m.name === 'Healthy extension' ? OTHER_ID : 'c'.repeat(32);
      loaded.set(id,m.version);
      if (crash === 'loaded' && m.version === '2.0') process.kill(process.pid,'SIGKILL');
      return {id,name:m.name};
    }, removeExtension(id) { loaded.delete(id); },
  }, async clearStorageData(){}, registerPreloadScript(){}, serviceWorkers:{on(){}}, protocol:{handle(){}}, cookies:{on(){}} };
  const loader = Module._load; let ext;
  try {
    Module._load = function(name,...args) {return name==='electron'?{webContents:{fromId(){}}}:loader.call(this,name,...args)};
    delete require.cache[require.resolve('../extensions')];
    ext = require('../extensions')({app:{getPath:()=>dir,on(){}},ipcMain:{handle(){}},partition:'persist:test',session:()=>ses,win:()=>null,real:()=>true,T:s=>s,notify(){},dialog:{}});
  } finally { Module._load=loader; }
  ext.attach();
  return {ext,loaded,p};
}
function installCrash(dir, stage) {
  const {ext,p} = make(dir,stage);
  const rename = fs.renameSync, write = fs.writeFileSync, rm = fs.rmSync;
  // Install uses the actual ZIP parser and real journal/rename operations.
  return ext.start().then(async () => {
    fs.renameSync = function(from,to) {
      const result = rename.call(this,from,to);
      if ((stage==='journaled' && path.basename(to)==='journal.json') ||
          (stage==='target-named' && to===path.join(p.home,'.install-'+DIR)) ||
          (stage==='old-moved' && path.basename(to)==='previous') ||
          (stage==='new-moved' && path.basename(from)==='package') ||
          (stage==='list-committed' && to===p.list)) process.kill(process.pid,'SIGKILL');
      return result;
    };
    fs.writeFileSync = function(file,...args) {
      const result=write.call(this,file,...args);
      if ((stage==='unpacked' && typeof file==='string' && path.basename(file)==='manifest.json') ||
          (stage==='journal-written' && typeof file==='string' && path.basename(file)==='journal.tmp') ||
          (stage==='list-written' && file===p.list+'.tmp')) process.kill(process.pid,'SIGKILL');
      return result;
    };
    fs.rmSync = function(file,...args) {
      const result=rm.call(this,file,...args);
      if (stage==='cleanup' && path.basename(file).startsWith('.install-')) process.kill(process.pid,'SIGKILL');
      return result;
    };
    process.env.SULTAN_EXTENSION_PATH=p.pkg;
    await ext.install(); process.exitCode=4;
  });
}
async function temporary(work) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-ext-test-'));
  try { const p=prepare(dir); await work(dir,p); } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
function killed(dir,stage) {
  const child=spawnSync(process.execPath,[__filename,'--crash',dir,stage],{timeout:10000});
  assert.ok(child.signal==='SIGKILL' || (process.platform==='win32' && child.status!==0),child.stderr.toString());
}
if(process.argv[2]==='--crash') installCrash(process.argv[3],process.argv[4]).catch(e=>{console.error(e);process.exitCode=5;});
else {
  for(const stage of ['unpacked','journal-written','journaled','target-named','old-moved','new-moved','loaded','list-written','list-committed','cleanup']) {
    test('restart after '+stage,()=>temporary(async(dir,p)=>{
      killed(dir,stage);
      const {ext,loaded}=make(dir); await ext.start();
      const committed=['list-committed','cleanup'].includes(stage), version=committed?'2.0':'1.0';
      assert.deepEqual([...loaded.values()],[version]);
      assert.equal(ext.overview().length,1); assert.equal(ext.overview()[0].version,version); assert.equal(ext.overview()[0].on,true);
      const entry=JSON.parse(fs.readFileSync(p.list))[DIR];
      assert.equal(entry.version,version); assert.deepEqual(entry.allowed,committed?[]:['cookies']);
      assert.deepEqual(fs.readdirSync(p.home).filter(n=>n.startsWith('.install-')),[]);
      // Repeat recovery to establish idempotence.
      ext.stop(); const next=make(dir); await next.ext.start(); assert.deepEqual([...next.loaded.values()],[version]);
    }));
  }
  test('recovery failure does not start an unresolved installation',()=>temporary(async(dir,p)=>{
    killed(dir,'new-moved');
    const rm=fs.rmSync; const {ext,loaded}=make(dir);
    try {
      fs.rmSync=function(file,...args){if(file===p.root)throw Object.assign(new Error('unavailable'),{code:'EIO'});return rm.call(this,file,...args);};
      await ext.start();
      assert.equal(loaded.size,0);
    } finally {fs.rmSync=rm;}
    await ext.start(); assert.deepEqual([...loaded.values()],['1.0']);
  }));

  test('recovery of one package leaves other packages usable and saved state intact',()=>temporary(async(dir,p)=>{
    addHealthy(p); killed(dir,'new-moved');
    const before = saved(p)[DIR], rm=fs.rmSync; const {ext,loaded}=make(dir);
    try {
      fs.rmSync=function(file,...args){if(file===p.root)throw fault();return rm.call(this,file,...args);};
      await ext.start();
      assert.deepEqual([...loaded.keys()],[OTHER_ID]);
      await ext.set(DIR,'on'); assert(!loaded.has(ID));
      assert.deepEqual(saved(p)[DIR],before);
      await ext.set(OTHER,'off'); assert.equal(loaded.size,0);
      await ext.set(OTHER,'on'); assert(loaded.has(OTHER_ID));
      const newFile=path.join(dir,'other.zip');
      fs.writeFileSync(newFile,zipFor('1.0','New extension'));
      process.env.SULTAN_EXTENSION_PATH=newFile;
      const installed=await ext.install(); assert(installed.ok,installed.error);
      assert(loaded.has('c'.repeat(32)));
      await ext.set(OTHER,'remove'); assert(!saved(p)[OTHER]);
      assert.deepEqual(saved(p)[DIR],before);
      process.env.SULTAN_EXTENSION_PATH=p.pkg;
      const same=await ext.install(); assert(!same.ok);
      assert.deepEqual(saved(p)[DIR],before);
      await ext.set(DIR,'remove'); assert(!saved(p)[DIR]);
    } finally {fs.rmSync=rm;delete process.env.SULTAN_EXTENSION_PATH;}
    ext.stop(); const next=make(dir); await next.ext.start();
    assert(!next.loaded.has(ID));
    assert(next.loaded.has('c'.repeat(32)));
  }));
  test('journal read failure is isolated using the target name',()=>temporary(async(dir,p)=>{
    addHealthy(p); killed(dir,'new-moved');
    const journal=path.join(p.home,fs.readdirSync(p.home).find(n=>/^\.install-[a-f0-9]{12}$/.test(n)),'journal.json');
    const read=fs.readFileSync; const {ext,loaded}=make(dir);
    try {
      fs.readFileSync=function(file,...args){if(file===journal)throw fault();return read.call(this,file,...args);};
      await ext.start();
      assert.deepEqual([...loaded.keys()],[OTHER_ID]);
      assert.equal(saved(p)[DIR].version,'1.0');
      await ext.set(DIR,'on'); assert(!loaded.has(ID));
    } finally {fs.readFileSync=read;}
    ext.stop(); const next=make(dir); await next.ext.start(); assert.equal(next.loaded.get(ID),'1.0'); assert(next.loaded.has(OTHER_ID));
  }));
  test('a locked staging leftover with no published journal never disables an installed package',()=>temporary(async(dir,p)=>{
    addHealthy(p);
    const folder=path.join(p.home,'.install-'+DIR);
    fs.mkdirSync(folder);
    const rm=fs.rmSync; const {ext,loaded}=make(dir);
    try {
      fs.rmSync=function(file,...args){if(file===folder)throw fault();return rm.call(this,file,...args);};
      await ext.start(); assert(loaded.has(ID)&&loaded.has(OTHER_ID));
      await ext.set(OTHER,'off'); assert(loaded.has(ID)&&!loaded.has(OTHER_ID));
    } finally {fs.rmSync=rm;}
    ext.stop(); const next=make(dir); await next.ext.start(); assert(next.loaded.has(ID));
    assert(!fs.existsSync(folder));
  }));
  test('legacy damaged journal with a different version stays off',()=>temporary(async(dir,p)=>{
    addHealthy(p); killed(dir,'new-moved');
    const entries=fs.readdirSync(p.home);
    const folder=entries.find(n=>/^\.install-[a-f0-9]{12}$/.test(n));
    const journal=JSON.parse(fs.readFileSync(path.join(p.home,folder,'journal.json')));
    const legacy=path.join(p.home,'.install-'+journal.token);
    fs.renameSync(path.join(p.home,folder),legacy);
    fs.writeFileSync(path.join(legacy,'journal.json'),'{bad');
    const {ext,loaded}=make(dir); await ext.start();
    assert.deepEqual([...loaded.keys()],[OTHER_ID]);
    assert.equal(saved(p)[DIR].version,'1.0');
    await ext.set(OTHER,'off'); assert.deepEqual(saved(p)[DIR].allowed,['cookies']);
  }));
  test('a locked removal folder does not prevent explicit removal',()=>temporary(async(dir,p)=>{
    addHealthy(p); const removed=path.join(p.home,'.removed-'+DIR);
    fs.renameSync(p.root,removed);
    const rename=fs.renameSync;const {ext,loaded}=make(dir);const before=saved(p)[DIR];
    try {
      fs.renameSync=function(from,to){if(from===removed)throw fault();return rename.call(this,from,to);};
      await ext.start(); assert.deepEqual([...loaded.keys()],[OTHER_ID]);
      assert.deepEqual(saved(p)[DIR],before); await ext.set(DIR,'remove'); await ext.set(OTHER,'off');
      assert(!saved(p)[DIR]);
    } finally {fs.renameSync=rename;}
    ext.stop();const next=make(dir);await next.ext.start();assert(!next.loaded.has(ID)); assert(!fs.existsSync(removed));
  }));
  test('a missing package does not vanish from the list when another package changes',()=>temporary(async(dir,p)=>{
    addHealthy(p);fs.renameSync(p.root,path.join(dir,'offline'));const before=saved(p)[DIR];
    const {ext,loaded}=make(dir);await ext.start();assert.deepEqual([...loaded.keys()],[OTHER_ID]);
    await ext.set(OTHER,'off');assert.deepEqual(saved(p)[DIR],before);
    await ext.set(DIR,'remove');assert(!saved(p)[DIR]);
    fs.renameSync(path.join(dir,'offline'),p.root);ext.stop();const next=make(dir);await next.ext.start();assert(!next.loaded.has(ID));assert(!fs.existsSync(p.root));
  }));
  test('locked root removal commits the entry now and cleans the directory on restart',()=>temporary(async(dir,p)=>{
    addHealthy(p); const {ext,loaded}=make(dir); await ext.start();
    const rename=fs.renameSync, rm=fs.rmSync;
    try {
      fs.renameSync=(from,to)=>{if(from===p.root)throw fault();return rename(from,to)};
      fs.rmSync=(file,...args)=>{if(file===p.root)throw fault();return rm(file,...args)};
      await ext.set(DIR,'remove'); assert(!saved(p)[DIR]); assert(!loaded.has(ID)); assert(loaded.has(OTHER_ID));
      assert(fs.existsSync(p.root));
    } finally {fs.renameSync=rename;fs.rmSync=rm;}
    ext.stop();const next=make(dir);await next.ext.start();assert(!next.loaded.has(ID));assert(next.loaded.has(OTHER_ID));assert(!fs.existsSync(p.root));
  }));
  test('an unreadable journal of a same-version update isolates exactly its package',()=>temporary(async(dir,p)=>{
    addHealthy(p); fs.writeFileSync(p.pkg,zipFor('1.0'));
    killed(dir,'old-moved');
    const folder=path.join(p.home,'.install-'+DIR); fs.writeFileSync(path.join(folder,'journal.json'),'{bad');
    // Simulate the new package placed at the root before the journal became unreadable.
    fs.renameSync(path.join(folder,'package'),p.root);
    const {ext,loaded}=make(dir); await ext.start(); assert.deepEqual([...loaded.keys()],[OTHER_ID]);
    await ext.set(DIR,'on'); assert(!loaded.has(ID)); await ext.set(DIR,'remove'); assert(!saved(p)[DIR]);
    ext.stop();const next=make(dir); await next.ext.start();assert(!next.loaded.has(ID));assert(next.loaded.has(OTHER_ID));
  }));
  test('unlisted directory without an explicit deletion marker is not swept',()=>temporary(async(dir,p)=>{
    fs.rmSync(p.list); const {ext,loaded}=make(dir); await ext.start();
    assert.equal(loaded.size,0); assert(fs.existsSync(p.root));
  }));
  test('failed list commit does not turn a deletion marker into a removal',()=>temporary(async(dir,p)=>{
    addHealthy(p); const {ext,loaded}=make(dir); await ext.start(); const before=saved(p)[DIR], rename=fs.renameSync;
    try {
      fs.renameSync=(from,to)=>{if(from===p.root || to===p.list)throw fault();return rename(from,to)};
      await ext.set(DIR,'remove'); assert.deepEqual(saved(p)[DIR],before); assert(fs.existsSync(p.root)); assert(loaded.has(ID));
    } finally {fs.renameSync=rename;}
    ext.stop(); const next=make(dir); await next.ext.start(); assert(next.loaded.has(ID)); assert(next.loaded.has(OTHER_ID));
    assert(!fs.existsSync(path.join(p.home,'.discard-'+DIR)));
  }));

  test('legacy broken journal with same-version previous manifest identifies one package',()=>temporary(async(dir,p)=>{
    addHealthy(p); fs.writeFileSync(p.pkg,zipFor('1.0')); killed(dir,'old-moved');
    const folder=path.join(p.home,'.install-'+DIR), j=JSON.parse(fs.readFileSync(path.join(folder,'journal.json')));
    fs.renameSync(path.join(folder,'package'),p.root);
    const legacy=path.join(p.home,'.install-'+j.token); fs.renameSync(folder,legacy); fs.writeFileSync(path.join(legacy,'journal.json'),'{bad');
    const {ext,loaded}=make(dir); await ext.start(); assert.deepEqual([...loaded.keys()],[OTHER_ID]);
    await ext.set(DIR,'remove'); assert(!saved(p)[DIR]); assert(loaded.has(OTHER_ID));
  }));

}
