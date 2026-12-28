'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.SULTAN_346_ROOT||path.join(__dirname,'..');
const actions=require(path.join(root,'download-actions.js'));
const src=fs.readFileSync(path.join(root,'downloads-ui.js'),'utf8');
const ctx={SULTAN_LANG:'en',T:x=>x};vm.createContext(ctx);
vm.runInContext(src+'\nthis.view = {downloadDisplayRecord: typeof downloadDisplayRecord === "function" ? downloadDisplayRecord : d=>d,downloadTerminalMeta};',ctx);
const v=ctx.view;
test('mismatched completion cannot expose terminal completed state or path',()=>{
 const inRow={state:'completed',total:100,received:50,path:'fake.bin',check:'clean',retryable:true};
 const out=v.downloadDisplayRecord(inRow);
 assert.equal(out.state,'interrupted');assert.equal(out.path,'');assert.equal(out.check,'');
 assert.match(v.downloadTerminalMeta(out),/Download incomplete.*Try again/);assert.equal(inRow.state,'completed');
});
test('already-normalized interrupted row explains incomplete size and next action',()=>{
 const d={state:'interrupted',total:100,received:50,private:false,retryable:false};
 assert.match(v.downloadTerminalMeta(d),/Download incomplete.*Start a new download/);
});
test('whole or legitimate zero-byte file and private/stream completion are unchanged',()=>{
 for(const d of [{state:'completed',total:10,received:10},{state:'completed',total:0,received:0},{state:'completed',total:10,received:2,private:true},{state:'completed',total:10,received:2,stream:true}]){
 assert.equal(v.downloadDisplayRecord(d),d);assert.match(v.downloadTerminalMeta(d),/^Done/);
 }
});
test('resumable interrupted live transfer counts as active; terminal failure does not',()=>{
 const running=actions.running||(()=>false);
 assert.equal(running({getState:()=> 'interrupted',canResume:()=>true}),true);
 assert.equal(running({getState:()=> 'interrupted',canResume:()=>false}),false);
 assert.equal(running({getState:()=> 'completed'}),false);
 assert.equal(running({getState:()=> 'progressing'}),true);
});
test('renderer maps all rows before deriving controls and keeps risk choice',()=>{
 assert.match(src,/downloadsList\.values\(\)\]\.map\(downloadDisplayRecord\)/);
 assert.match(src,/Keep at my own risk/);
});
