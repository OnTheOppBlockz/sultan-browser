'use strict';
// Run actual UI handlers with synthetic deferred results; no real profile or authentication.
const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.WAIT_SETTINGS||path.join(__dirname,'../ui-settings.js'),'utf8');
const sync=src.slice(src.indexOf('const start = async (typed) => {'),src.indexOf('first.addEventListener',src.indexOf('const start = async (typed) => {')));
const backup=src.slice(src.indexOf('const runBackup = async (restore) => {'),src.indexOf('bkSave.addEventListener',src.indexOf('const runBackup = async (restore) => {')));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}}
const button=()=>({disabled:false});
async function check(kind){
 let d=deferred(),redraw=0;const first=button(),join=button(),note={textContent:'Earlier result'},bkPw={value:'synthetic'};
 const ctx=vm.createContext({first,join,note,bkSave:first,bkLoad:join,bkNote:note,bkPw,T:x=>x,window:{sultan:{syncStart:()=>d.promise,syncCode:async()=>'',backupImport:()=>d.promise,backupExport:()=>d.promise}},drawSync:async()=>{redraw++}});
 const handler=vm.runInContext(kind==='sync'?sync+';start':backup+';runBackup',ctx);
 const r=handler(kind==='sync'?'fictional':false);assert.equal(note.textContent,'Loading…');assert.ok(first.disabled&&join.disabled);
 d.resolve({cancelled:true});await r;assert.equal(note.textContent,'Earlier result');assert.ok(!first.disabled&&!join.disabled);
 d=deferred();const failure=handler(false);d.reject(Error('synthetic'));await failure;assert.equal(note.textContent,'Try again');assert.ok(!first.disabled&&!join.disabled);
 d=deferred();const rejected=handler(false);d.resolve({ok:false,error:'Reported error'});await rejected;assert.equal(note.textContent,'Reported error');assert.ok(!first.disabled&&!join.disabled);
 if(kind==='sync'){d=deferred();const success=handler('fictional');d.resolve({ok:true});await success;assert.equal(redraw,1);assert.ok(!first.disabled&&!join.disabled);}
}
(async()=>{
 await check('sync');await check('backup');
 console.log('PASS pending, cancelled, rejected, reported error, retry, sync handoff');
})().catch(err=>{console.error(err.stack);process.exitCode=1;});
