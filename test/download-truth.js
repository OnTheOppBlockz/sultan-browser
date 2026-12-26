'use strict';
// Node tests with disposable files, not a real Windows Defender run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const { EventEmitter } = require('node:events');
const { locationController, finished, act } = require('../download-actions');
const { verdict } = require('../virus-check');
function root(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-download-truth-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true})); return dir;
}
const fileItem = () => Object.assign(new EventEmitter(),{
  setSaveDialogOptions(options){this.suggestion=options.defaultPath;},
  setSavePath(file){this.file=file;},
});
test('failed save and a late cancelled chooser keep the last durable preference',async t=>{
  const dir=root(t), old=path.join(dir,'old'), chosen=path.join(dir,'chosen');
  fs.mkdirSync(old); fs.mkdirSync(chosen);
  const owner={}; let durable={folder:old,ask:true}, failure=true, calls=0;
  const {change,apply}=locationController({load:()=>durable,save(next){calls++;if(failure) throw Error('disk full');durable=next;}});
  assert.equal(await change(owner,'choose',()=>({filePaths:[chosen]})),null);
  assert.deepEqual(await change(owner,'read'),{folder:old,ask:true,available:true});
  assert.deepEqual(durable,{folder:old,ask:true});
  assert.equal(await change(owner,'automatic'),null);
  const item=fileItem(); apply(owner,item,'a.pdf');
  assert.equal(item.suggestion,path.join(old,'a.pdf')); assert.equal(item.file,undefined);
  failure=false;
  let finish;
  const pending=change(owner,'choose',()=>new Promise(r=>{finish=r;}));
  assert.deepEqual(await change(owner,'automatic'),{folder:old,ask:false,available:true});
  finish({filePaths:[chosen]});
  assert.equal(await pending,null); assert.deepEqual(durable,{folder:old,ask:false});
  assert.equal(calls,3);
});
test('controller also rejects explicit persistence refusal and missing selection',async t=>{
  const dir=root(t), old=path.join(dir,'old'), missing=path.join(dir,'missing');
  fs.mkdirSync(old); let calls=0;
  const owner={}, {change}=locationController({load:()=>({folder:old,ask:true}),save(){calls++;return false;}});
  assert.equal(await change(owner,'choose',()=>({filePaths:[missing]})),null);
  assert.equal(calls,0);
  assert.equal(await change(owner,'automatic'),null);
  assert.deepEqual(await change(owner,'read'),{folder:old,ask:true,available:true});
  assert.equal(calls,1);
});
test('deleted/unplugged folder and inaccessible destination stay on the normal save dialog',async t=>{
  const dir=root(t), chosen=path.join(dir,'usb'); fs.mkdirSync(chosen);
  const owner={}, {change,apply}=locationController({load:()=>({folder:chosen,ask:false})});
  fs.rmdirSync(chosen);
  assert.deepEqual(await change(owner,'read'),{folder:chosen,ask:false,available:false});
  const first=fileItem(); apply(owner,first,'x.pdf'); assert.equal(first.file,undefined);
  fs.mkdirSync(chosen);
  const access=fs.accessSync;
  fs.accessSync=()=>{throw Object.assign(Error('no access'),{code:'EACCES'});};
  try { const denied=fileItem(); apply(owner,denied,'x.pdf'); assert.equal(denied.file,undefined); }
  finally {fs.accessSync=access;}
  const back=fileItem(); apply(owner,back,'x.pdf'); assert.equal(back.file,path.join(chosen,'x.pdf'));
});
test('long automatic paths fall back and many equal names do not collide',t=>{
  const dir=root(t);
  const owner={}, {apply}=locationController({load:()=>({folder:dir,ask:false})});
  const long=fileItem(); apply(owner,long,'x'.repeat(260)+'.pdf');
  assert.equal(long.file,undefined); assert.equal(long.suggestion,dir);
  const files=[];
  for(let i=0;i<80;i++){const item=fileItem();apply(owner,item,'same.pdf');files.push(item.file);}
  assert.equal(new Set(files).size,80); assert.equal(files[0],path.join(dir,'same.pdf'));
  assert.equal(files[79],path.join(dir,'same (79).pdf'));
});
test('a failed retry releases its guard and retries only the tracked address',async()=>{
  const row=finished({getURLChain:()=>['https://example.test/a']},'failed'), items=new Map([[1,row]]);
  await assert.rejects(act(items,1,'retry',{retry:()=>{throw Error('offline');}}));
  const calls=[];
  assert.equal(await act(items,1,'retry',{retry:url=>calls.push(url)}),true);
  assert.deepEqual(calls,['https://example.test/a']);
});
const sample='C:\\Dummy\\test-file.txt';
const output=(result,file=sample)=>'Scan starting...\r\nScan finished.\r\nScanning '+file+' found '+result+'.\r\n';
test('scanner requires a complete path-bound clean transcript',()=>{
  assert.equal(verdict(0,output('no threats'),sample),'clean');
  assert.equal(verdict(0,output('no threats','"'+sample+'"'),sample),'clean');
  assert.equal(verdict(0,output('no threats','C:\\Dummy\\other.txt'),sample),'unchecked');
  assert.equal(verdict(0,'Scan finished.',sample),'unchecked');
  assert.equal(verdict(0,output('no threats')+'Skipped another resource',sample),'unchecked');
  assert.equal(verdict(0,output('no threats'),sample,'warning'),'unchecked');
  assert.equal(verdict(2,output('no threats'),sample),'unchecked');
});
test('ambiguous and localized samples are not a clean result; explicit detection stays a threat',()=>{
  for(const sampleText of ['','skipped','0x80070005','Übersprungen','Ignoré','Omitido','Пропущено','スキップ','تم التخطي','Analyse terminée','Scan finished.'])
    for(const code of [0,2]) assert.equal(verdict(code,sampleText,sample),'unchecked');
  assert.equal(verdict(2,output('1 threats')+'Threat information',sample),'threat');
  assert.equal(verdict(0,output('2 threats'),sample),'threat');
  assert.equal(verdict(2,'Überprüfung beendet.\r\n'+sample+': 1 Bedrohung gefunden.',sample),'threat');
  assert.equal(verdict(2,'CmdTool: Failed with hr = 0x80070005. '+sample,sample),'unchecked');
});
test('a changed file after the scanner returns is not advertised as clean',async t=>{
  const dir=root(t), file=path.join(dir,'test.txt'); fs.writeFileSync(file,'original');
  const original=Module._load; let mutate=false;
  try {
    Module._load=function(name,...args){
      if(name==='child_process') return { execFile(_exe,argv,_opts,done){
        assert.ok(argv.includes('-DisableRemediation')); assert.ok(argv.includes(file));
        if(mutate) fs.writeFileSync(file,'changed bytes');
        done(null,output('no threats',file),'');
      }};
      return original.call(this,name,...args);
    };
    delete require.cache[require.resolve('../virus-check')];
    const {scan}=require('../virus-check');
    assert.equal(await scan('stub-only',file),'clean');
    mutate=true;
    assert.equal(await scan('stub-only',file),'unchecked');
    assert.equal(await scan('stub-only',path.join(dir,'absent')),'unchecked');
  } finally { Module._load=original; delete require.cache[require.resolve('../virus-check')]; }
});
test('renderer keeps the confirmed path and checkbox after refusal',async()=>{
  let group, calls=0;
  const nodes=[];
  const doc={activeElement:null,hasFocus:()=>true,querySelector:()=>group};
  const el=(tag,attrs,...children)=>{
    const node={tag,...attrs,children,style:{},isConnected:true,append(...x){this.children.push(...x);},
      setAttribute(k,v){this[k]=v;},focus(){doc.activeElement=this;}};
    nodes.push(node); if(attrs.className==='download-location')group=node; return node;
  };
  const sandbox={el,T:s=>s,document:doc,window:{sultan:{downloadLocation:async cmd=>{
    calls++; if(cmd==='read')return {folder:'confirmed',ask:true,standard:false,available:true};
    return null;
  }}}};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../download-folder-ui.js'),'utf8')+'\ndownloadLocationControls();',sandbox);
  await new Promise(r=>setImmediate(r));
  const ask=nodes.find(n=>n.tag==='input'), status=nodes.find(n=>n.role==='status');
  assert.equal(status.textContent,'confirmed'); assert.equal(ask.checked,true);
  ask.checked=false; await ask.onchange();
  assert.equal(ask.checked,true); assert.match(status.textContent,/confirmed.*could not save/i); assert.equal(calls,2);
});
