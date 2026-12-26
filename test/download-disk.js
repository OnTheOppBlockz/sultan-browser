'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {locationController,finished,act}=require('../download-actions');

test('disconnected download folder uses the chooser; reconnected folder and retry use the tracked destination logic',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-disconnect-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const folder=path.join(root,'removable');fs.mkdirSync(folder);
  const owner={}, controller=locationController({load:()=>({folder,ask:false})});
  const fixture=()=>Object.assign(new EventEmitter(),{setSaveDialogOptions(){},setSavePath(file){this.file=file;}});
  fs.renameSync(folder,folder+'-away');
  let item=fixture();controller.apply(owner,item,'dummy.bin');assert.equal(item.file,undefined);
  assert.equal((await controller.change(owner,'read')).available,false);
  const failed=finished({getURLChain:()=>['https://example.test/dummy.bin']},'interrupted');
  const rows=new Map([[1,failed]]);assert.equal(failed.getSavePath(),'');
  fs.renameSync(folder+'-away',folder);
  assert.equal((await controller.change(owner,'read')).available,true);
  assert.equal(await act(rows,1,'retry',{retry(url){assert.equal(url,'https://example.test/dummy.bin');item=fixture();controller.apply(owner,item,'dummy.bin');}}),true);
  assert.equal(item.file,path.join(folder,'dummy.bin'));item.emit('done');
});
