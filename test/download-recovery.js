'use strict';
// Mock DownloadItem tests. HTTP fixture behavior is covered separately;
// native Electron checks are documented in download-network-fixture.js.
const test=require('node:test');
const assert=require('node:assert/strict');
const {act,finished,progressPaused,requestOpen,openCompletedImage}=require('../download-actions');

test('existing Resume action handles resumable native interruption without a second URL request',async()=>{
  let state='progressing', paused=false, resumable=true;
  const calls=[];
  const item={getState:()=>state,isPaused:()=>paused,canResume:()=>resumable,
    getURLChain:()=>['https://example.test/a'],resume(){calls.push('resume');},cancel(){calls.push('cancel');}};
  const items=new Map([[1,item]]);
  assert.equal(progressPaused(item,state),false);
  state='interrupted';
  assert.equal(progressPaused(item,state),true);
  assert.equal(await act(items,1,'resume',{retry:assert.fail}),true);
  assert.deepEqual(calls,['resume']);
  state='progressing'; assert.equal(progressPaused(item,state),false);
  paused=true; assert.equal(progressPaused(item,state),true);
  paused=false; state='interrupted'; resumable=false;
  assert.equal(progressPaused(item,state),false);
  assert.equal(await act(items,1,'forget'),false);
  assert.equal(await act(items,1,'retry',{retry:assert.fail}),false);
  const terminal=finished(item,state);items.set(1,terminal);
  assert.equal(await act(items,1,'retry',{retry(url){calls.push(url);}}),true);
  assert.deepEqual(calls,['resume','https://example.test/a']);
});
test('a known mismatched length never yields an openable completed record',async()=>{
  const base={getSavePath:()=>'/filename',getURLChain:()=>['https://example.test/a']};
  for(const length of [0,5,11]){
    const row=finished({...base,getTotalBytes:()=>10,getReceivedBytes:()=>length},'completed');
    assert.equal(row.getState(),'interrupted');assert.equal(row.getSavePath(),'');
    for(const action of ['open','show','drag']) assert.equal(await act(new Map([[1,row]]),1,action,{}),false);
    assert.equal(row.retry,'https://example.test/a');
  }
  for(const [total,received] of [[10,10],[0,0],[0,10],[2**32+4096,2**32+4096]]){
    const row=finished({...base,getTotalBytes:()=>total,getReceivedBytes:()=>received},'completed');
    assert.equal(row.getState(),'completed');assert.equal(row.getSavePath(),'/filename');
  }
});
test('opt-in auto-open is revoked on a mismatched native completion',async()=>{
  const item={getState:()=> 'progressing',getURL:()=> 'https://example.test/p.png',getFilename:()=> 'p.png',
    getSavePath:()=>'/never-open.png',getMimeType:()=> 'image/png',getTotalBytes:()=>100,getReceivedBytes:()=>8};
  assert.equal(requestOpen(item,true),true);
  await openCompletedImage(item,'completed',()=>true,assert.fail);
});
