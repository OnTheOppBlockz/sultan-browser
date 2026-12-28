// Download controller regression using real files in a disposable directory, not Electron.
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),dl=require('../download-actions');
class Item extends EventEmitter{
 constructor(name='file.bin'){super();this.name=name;this.state='progressing';this.received=3;this.total=6;this.path='';this.resumable=true;this.paused=false}
 getState(){return this.state}getTotalBytes(){return this.total}getReceivedBytes(){return this.received}getSavePath(){return this.path}getURLChain(){return ['http://127.0.0.1/fixture']}getURL(){return this.getURLChain()[0]}
 canResume(){return this.resumable}isPaused(){return this.paused}resume(){this.resumed=true}cancel(){this.cancelled=true}setSaveDialogOptions(x){this.dialog=x}setSavePath(x){this.path=x}
}
test('incomplete known length is not completed; empty file is valid',()=>{
 const i=new Item();i.path='/synthetic/file.bin';
 const bad=dl.finished(i,'completed');assert.equal(bad.getState(),'interrupted');assert.equal(bad.getSavePath(),'');assert(bad.retry);
 i.total=i.received=0;const empty=dl.finished(i,'completed');assert.equal(empty.getState(),'completed');assert.equal(empty.getSavePath(),i.path);
});
test('resume uses the live handle and terminal retry uses its original URL',async()=>{
 const i=new Item();i.state='interrupted';const list=new Map([[1,i]]);
 assert.equal(dl.progressPaused(i,i.state),true);assert.equal(await dl.act(list,1,'resume',{}),true);assert(i.resumed);
 i.resumable=false;list.set(1,dl.finished(i,'interrupted'));let replay='';
 assert.equal(await dl.act(list,1,'retry',{retry:async u=>{replay=u}}),true);assert.equal(replay,i.getURL());
});
test('20 simultaneous same-name downloads reserve distinct paths, existing file stays intact',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-dlmodel344-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const existing=path.join(dir,'same.bin');fs.writeFileSync(existing,'keep');
 const c=dl.locationController({load:()=>({folder:dir,ask:false})}),owner={};const items=Array.from({length:20},()=>new Item('same.bin'));
 for(const i of items)c.apply(owner,i,i.name);
 assert.equal(new Set(items.map(i=>i.path)).size,20);assert(items.every(i=>i.path&&i.path!==existing));
 for(let n=0;n<items.length;n++){fs.writeFileSync(items[n].path,'payload-'+n);items[n].emit('done');}
 assert.equal(fs.readFileSync(existing,'utf8'),'keep');assert.equal(fs.readdirSync(dir).length,21);
});
test('odd or overlong filenames and unavailable folder defer to chooser',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-dlmodel344-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const owner={},c=dl.locationController({load:()=>({folder:dir,ask:false})});
 for(const name of ['bad\u202e.bin','../bad.bin','CON.txt','a'.repeat(250)+'.txt']){const i=new Item(name);c.apply(owner,i,name);assert.equal(i.path,'');}
 fs.rmSync(dir,{recursive:true,force:true});const i=new Item();c.apply(owner,i,i.name);assert.equal(i.path,'');assert.equal((await c.change(owner,'read')).available,false);
});
test('failure to persist location choice does not promote it',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-dlmodel344-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const owner={},c=dl.locationController({load:()=>({folder:dir,ask:true}),save:()=>{const e=Error('simulated disk full');e.code='ENOSPC';throw e;}});
 assert.equal(await c.change(owner,'automatic'),null);assert.equal((await c.change(owner,'read')).ask,true);
 const i=new Item();c.apply(owner,i,i.name);assert.equal(i.path,'');
});
