'use strict';
// Node: node test/saved-tabs-rename.js. Native UI: --native (disposable profile).
const assert=require('node:assert/strict');
const Module=require('node:module');
const register=require('../saved-tabs');
const {stamp,merge,apply}=require('../sync');
let passed=0;
function check(name,fn){fn();passed++;console.log('PASS '+name)}
const oldDate=Date.now()-10000;
const entry=(name,at=oldDate)=>({name,at,tabs:[{url:'https://example.test/one',title:'One',active:true,tabMuted:true,group:{id:1,name:'Group',color:1,folded:false}},{url:'https://example.test/two',title:'Two'}]});
const clean=x=>register.cleanSet(x);
const make=(rows=[clean(entry('Old')),clean(entry('Taken'))])=>{
 const handles=new Map(),orig=Module._load;
 Module._load=function(id,...args){if(id==='electron')return {ipcMain:{handle:(k,v)=>handles.set(k,v)}};return orig.call(this,id,...args)};
 let writes=0,fail=false;
 const ctx={savedTabs:rows,unlocked:true,mode:'real',vaultKey:true,vaultBroken:false,fromUI:e=>e===1,saveVault(){writes++;if(fail)throw Error('disk')}};
 try{register(ctx)}finally{Module._load=orig}
 return {ctx,rename:(newName,replace=false,opts={})=>handles.get('savedtabs:save')(opts.sender??1,{name:newName,renameFrom:opts.from??'Old',renameAt:opts.at??oldDate,tabs:[{url:'https://wrong.test'}]},replace),save:name=>handles.get('savedtabs:save')(1,{name,tabs:[{url:'https://example.test/new'}]},false),writes:()=>writes,fail:()=>fail=true};
};
check('rename preserves tabs and changes name in one write',()=>{let m=make(),tabs=m.ctx.savedTabs[0].tabs;assert.equal(m.rename('New'),'saved');assert.deepEqual(m.ctx.savedTabs.map(x=>x.name),['New','Taken']);assert.deepEqual(m.ctx.savedTabs[0].tabs,tabs);assert.equal(m.writes(),1)});
check('taken name asks first, case insensitive',()=>{let m=make();assert.equal(m.rename('taken'),'exists');assert.equal(m.writes(),0);assert.deepEqual(m.ctx.savedTabs.map(x=>x.name),['Old','Taken'])});
check('confirmed replacement keeps original tabs, not destination tabs',()=>{let target=entry('Taken');target.tabs=[{url:'https://different.test'}];let m=make([clean(entry('Old')),clean(target)]);let source=m.ctx.savedTabs[0].tabs;assert.equal(m.rename('taken',true),'saved');assert.equal(m.ctx.savedTabs.length,1);assert.deepEqual(m.ctx.savedTabs[0].tabs,source)});
check('blank name rejected',()=>{let m=make();assert.equal(m.rename('  '),'failed');assert.equal(m.writes(),0)});
check('normalization and maximum length',()=>{let m=make();assert.equal(m.rename('  Café   '+ 'x'.repeat(80)),'saved');assert.equal(m.ctx.savedTabs[0].name.length,60);assert(m.ctx.savedTabs[0].name.startsWith('Café x'))});
check('same exact name is harmless no-op',()=>{let m=make();assert.equal(m.rename('Old'),'saved');assert.equal(m.writes(),0)});
check('case-only change does not require confirmation',()=>{let m=make();assert.equal(m.rename('old'),'saved');assert.deepEqual(m.ctx.savedTabs.map(x=>x.name),['old','Taken'])});
check('missing or stale source rejected',()=>{let m=make();assert.equal(m.rename('New',false,{from:'Gone'}),'failed');assert.equal(m.rename('New',false,{at:oldDate-1}),'failed');assert.equal(m.writes(),0)});
check('failed disk write rolls back both names',()=>{let m=make();let before=m.ctx.savedTabs;m.fail();assert.equal(m.rename('Taken',true),'failed');assert.equal(m.ctx.savedTabs,before)});
check('capacity stays at 100 when renaming',()=>{let m=make([clean(entry('Old')),...Array.from({length:99},(_,i)=>clean(entry('Set '+i)))]);assert.equal(m.rename('New'),'saved');assert.equal(m.ctx.savedTabs.length,100)});
check('saved or renamed again after a deletion by a PC whose clock is ahead',()=>{
  const lists=savedTabs=>({favorites:[],logins:[],watchLater:[],savedTabs}),ahead=Date.now()+365*864e5;
  const state=stamp({},lists([clean(entry('Other'))]),1);state['s:work']=[ahead,null];
  for(const row of ['Old','Work']){const m=make([clean(entry('Old'))]);m.ctx.syncData={state};
    assert.equal(row==='Old'?m.rename('Work'):m.save('Work'),'saved');
    const next=stamp(state,lists(m.ctx.savedTabs),Date.now());assert.equal(next['s:work'][1]?.name,'Work');assert(next['s:work'][0]>ahead);
    assert.equal(merge(next,state,false)['s:work'][1]?.name,'Work');}
});
check('sync old name deletion and new name addition',()=>{let m=make(),lists=savedTabs=>({favorites:[],logins:[],watchLater:[],savedTabs});let original=m.ctx.savedTabs,base=stamp({},lists(original),oldDate);assert.equal(m.rename('New'),'saved');let changed=stamp(base,lists(m.ctx.savedTabs),Date.now());assert.equal(changed['s:old'][1],null);assert.equal(changed['s:new'][1].name,'New');let peer=merge(base,changed,false);let applied=apply(peer,lists(original)).savedTabs;assert.deepEqual(applied.map(x=>x.name).sort(),['New','Taken']);assert.deepEqual(applied.find(x=>x.name==='New').tabs,original[0].tabs)});
check('sync replacement converges old and target identities',()=>{let target=entry('Taken');target.tabs=[{url:'https://different.test'}];let m=make([clean(entry('Old')),clean(target)]),lists=savedTabs=>({favorites:[],logins:[],watchLater:[],savedTabs});let original=m.ctx.savedTabs,base=stamp({},lists(original),oldDate);assert.equal(m.rename('Taken',true),'saved');let changed=stamp(base,lists(m.ctx.savedTabs),Date.now());let applied=apply(merge(base,changed,false),lists(original)).savedTabs;assert.deepEqual(applied.map(x=>x.name),['Taken']);assert.deepEqual(applied[0].tabs,original[0].tabs)});
console.log(passed+' Node checks passed; native UI separate.');
async function native(){
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');const {start,sleep,step,done}=require('./app');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-rename-'));let s;
 try{
  s=await start(dir);const m=await s.unlock('tab-rename-test-123',true);
  await m.evaluate(async()=>{for(const n of ['Old','Taken'])await window.sultan.savedTabsSave({name:n,tabs:[{url:'https://example.test/'+n}]});openSavedTabs()});await sleep(600);
  const rename=async n=>{await m.evaluate(n=>[...document.querySelectorAll('#saved-tabs .fav')].find(r=>r.dataset.name===n).querySelectorAll('button')[1].click(),n);await sleep(150)};
  const editor=()=>m.evaluate(()=>document.querySelector('#saved-tabs input')?.value);
  const names=()=>m.evaluate(async()=> (await window.sultan.savedTabsList()).map(x=>x.name).sort());
  await step('rename opens editor with focus and accessible name',async()=>{await rename('Old');return await m.evaluate(()=>{let e=document.querySelector('#saved-tabs input');return e?.value==='Old'&&e===document.activeElement&&e.getAttribute('aria-label').includes('Old')})});
  await step('Escape cancels and restores row focus',async()=>{await m.keyboard.press('Escape');return await m.evaluate(()=>!document.querySelector('#saved-tabs input')&&document.activeElement.getAttribute('aria-labelledby')?.includes('rename'))});
  await step('taken name requires explicit confirmation',async()=>{await rename('Old');await m.type('#saved-tabs input','Taken');await m.keyboard.press('Enter');await sleep(300);return JSON.stringify(await names())==='["Old","Taken"]'&&await m.evaluate(()=>document.activeElement.textContent==='Replace')});
  await step('cancel leaves both saved sets intact',async()=>{await m.keyboard.press('Escape');return JSON.stringify(await names())==='["Old","Taken"]'});
  await step('rename by Enter restores focus to updated item',async()=>{await rename('Old');await m.type('#saved-tabs input','New');await m.keyboard.press('Enter');await sleep(400);return JSON.stringify(await names())==='["New","Taken"]'&&await m.evaluate(()=>document.activeElement.closest('.fav')?.dataset.name==='New')});
  await step('renamed tab content is unchanged',async()=>m.evaluate(async()=> (await window.sultan.savedTabsOpen('New'))?.[0]?.url==='https://example.test/Old'));
 }finally{if(s)await s.kill();fs.rmSync(dir,{recursive:true,force:true})}
 done();
}
if(process.argv.includes('--native'))native().catch(e=>{console.error(e);process.exit(1)});
