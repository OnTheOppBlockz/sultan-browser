'use strict';
// Exercise the real scoped Settings block with a fake bridge, no network/installer.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.argv[2]||path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'ui-settings.js'),'utf8');
const start=source.indexOf("  const checked = el('div', { className: 'label', role: 'status'");
const end=source.indexOf('  // The licenses',start);
assert(start>=0&&end>start,'About update section');
const block=source.slice(start,end);
const settle=()=>new Promise(r=>setImmediate(r));
const now=Date.now()-1000;
function fixture(bridge) {
  const values=[], calls={check:0, status:0};
  function el(tag,props={},...children) {
    const n={tag,...props,children,listeners:{},addEventListener(k,v){this.listeners[k]=v;}};
    values.push(n);return n;
  }
  const pages={about:{append(){}}};
  const sultan={updateCheck(){calls.check++;return bridge.check();}};
  if(bridge.status)sultan.updateStatus=()=>{calls.status++;return bridge.status();};
  vm.runInNewContext(block,{el,pages,window:{sultan},T:v=>v,Date,Number,Object,Promise});
  const status=values.find(e=>e.role==='status');
  const last=values.find(e=>e.className==='hint');
  const button=values.find(e=>e.tag==='button');
  return {status,last,button,calls,click:()=>button.listeners.click()};
}
(async()=>{
  let n=0; const check=async(name,test)=>{await test();n++;console.log('PASS',name);};
  for(const [state,text] of [['newest','No newer version was reported.'],['found','A new version is downloading.'],['ready','An update is ready to install.'],['refused','Sultan refused an update it could not verify.'],['partial','Some update sources could not be checked.'],['failed','Couldn’t check for updates. Try again later.']])await check(state,async()=>{
    const f=fixture({check:()=>Promise.resolve({state,checkedAt:now})});await f.click();
    assert.equal(f.status.textContent,text);assert(f.last.textContent.includes(new Date(now).toLocaleString()));assert.equal(f.button.disabled,false);
  });
  await check('legacy result without fabricated timestamp',async()=>{
    const f=fixture({check:()=>Promise.resolve('found')});await f.click();assert.equal(f.status.textContent,'A new version is downloading.');assert.equal(f.last.textContent,'');
  });
  await check('initial automatic status is shown with real timestamp',async()=>{
    const f=fixture({status:()=>Promise.resolve({state:'refused',checkedAt:now}),check:()=>Promise.resolve('found')});await settle();assert.equal(f.calls.check,0);assert.equal(f.status.textContent,'Sultan refused an update it could not verify.');assert.match(f.last.textContent,/Last checked:/);
  });
  await check('late automatic result does not replace newer manual answer',async()=>{
    let later;const f=fixture({status:()=>new Promise(r=>later=r),check:()=>Promise.resolve({state:'ready',checkedAt:now})});await settle();await f.click();later({state:'failed',checkedAt:now-1000});await settle();assert.equal(f.status.textContent,'An update is ready to install.');
  });
  await check('bridge rejection restores button and does not blame internet',async()=>{
    const f=fixture({check:()=>Promise.reject(Error('not available'))});await f.click();assert.match(f.status.textContent,/Try again later/);assert.equal(f.button.disabled,false);assert.equal(f.last.textContent,'');
  });
  await check('unknown state and invalid timestamp are not presented as success',async()=>{
    const f=fixture({check:()=>Promise.resolve({state:'__proto__',checkedAt:Infinity})});await f.click();assert.equal(f.status.textContent,'');assert.equal(f.last.textContent,'');
  });
  await check('click provides progress while bridge is pending',async()=>{
    let resolve;const f=fixture({check:()=>new Promise(r=>resolve=r)});const p=f.click();assert.equal(f.status.textContent,'Checking for updates…');assert.equal(f.button.disabled,true);resolve('ready');await p;assert.equal(f.button.disabled,false);
  });
  console.log(n+' About display model checks passed; native updater not run');
})().catch(e=>{console.error(e);process.exitCode=1;});
