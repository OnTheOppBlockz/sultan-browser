// Real Chromium dialog, keyboard, canvas pixels; deferred synthetic guest IPC.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const puppeteer=require('puppeteer-core');
const root=path.resolve(process.argv[3]||path.join(__dirname,'..'));
async function scenario(browser,kind){
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.setContent('<!doctype html><body></body>');await page.addStyleTag({path:path.join(root,'styles.css')});
  await page.evaluate(()=>{
   const view=document.createElement('div');document.body.append(view);view.getWebContentsId=()=>1;
   const tile=document.createElement('canvas');tile.width=32;tile.height=24;const ctx=tile.getContext('2d');ctx.fillStyle='#13579b';ctx.fillRect(0,0,32,24);const png=tile.toDataURL();
   const calls=[],pending=[],old=[];let first=true,tileResolve,restoreReject;const no=()=>{};
   Object.assign(window,{current:()=>({view}),safeUrl:()=> 'https://example.test/fixture',mode:'real',bossOn:false,closePanel:no,closeQuick:no,closeModal:no,closeGxMenu:no,T:s=>s,toast:no,el:(tag,props)=>Object.assign(document.createElement(tag),props),sultan:{snapshot:async (id,op,value)=>{calls.push(op==='scroll'?`scroll:${value}`:op);if(op==='measure')return {height:24,total:24,y:37};if(op==='scroll'&&value===37)return new Promise((r,j)=>{restoreReject=j});if(op==='scroll')return value;if(op==='tile'&&first){first=false;return new Promise(r=>tileResolve=r)}if(op==='tile')return png;throw Error('unexpected IPC '+op)}}});
   const dialog=()=>document.querySelector('dialog.snapshot');const button=label=>[...dialog().querySelectorAll('button')].find(x=>x.textContent===label);
   const state=()=>{const d=dialog();const cv=d?.querySelector('.shot-stage canvas');return {calls:calls.slice(),status:d?.querySelector('[role=status]')?.textContent,choices:[...(d?.querySelectorAll('.shot-actions button')||[])].map(b=>b.textContent),focus:document.activeElement?.textContent,canvas:!!cv,pixel:cv?[...cv.getContext('2d').getImageData(0,0,1,1).data]:null}};
   const start=label=>{pageSnapshotImpl.open();const d=dialog(),b=button(label);old.push({d,b});const p=Promise.resolve(b.onclick());pending.push(p);return p};
   window.fixture={calls,pending,old,start,state,resolveTile:good=>tileResolve(good?png:null),rejectRestore:()=>restoreReject(Error('synthetic restore error')),focus:label=>button(label).focus(),duplicate:()=>pending.push(Promise.resolve(old[0].b.onclick()))};
  });
  await page.addScriptTag({path:path.join(root,'snapshot-ui.js')});
  await page.evaluate(label=>{fixture.start(label)},kind==='full-restore'?'Full page':'Visible area');await page.waitForFunction(()=>fixture.calls.includes('tile'));
  if(kind==='visible-failure'||kind==='full-restore'){
   if(kind==='visible-failure')await page.evaluate(()=>fixture.resolveTile(false));else {await page.evaluate(()=>fixture.resolveTile(true));await page.waitForFunction(()=>fixture.calls.includes('scroll:37'));await page.evaluate(()=>fixture.rejectRestore())}
   await page.evaluate(async()=>await Promise.all(fixture.pending));const failed=await page.evaluate(()=>fixture.state());const original=['Visible area','Select region','Full page'];const recoverable=JSON.stringify(failed.choices)===JSON.stringify(original)&&failed.focus===(kind==='visible-failure'?'Visible area':'Full page')&&!failed.canvas&&failed.status==='Snapshot failed';let retried=null;
   if(recoverable){if(kind==='full-restore')await page.evaluate(()=>fixture.focus('Visible area'));await page.keyboard.press('Enter');await page.waitForFunction(()=>!!document.querySelector('dialog.snapshot .shot-stage canvas'));retried=await page.evaluate(()=>fixture.state())}
   const expected=kind==='visible-failure'?['tile','tile']:['measure','scroll:0','tile','scroll:37','tile'];
   return {kind,pass:recoverable&&retried?.focus==='Pen'&&retried.canvas&&JSON.stringify(retried.pixel)===JSON.stringify([19,87,155,255])&&JSON.stringify(retried.calls)===JSON.stringify(expected)&&errors.length===0,failed,retried,errors};
  }
  if(kind==='abandoned'){
   await page.evaluate(()=>{pageSnapshotImpl.cancel();fixture.start('Visible area');fixture.resolveTile(false)});await page.evaluate(async()=>await Promise.all(fixture.pending));const settled=await page.evaluate(()=>({...fixture.state(),oldChoices:fixture.old[0].d.querySelectorAll('.shot-actions button').length,oldConnected:fixture.old[0].d.isConnected}));
   return {kind,pass:!settled.oldConnected&&settled.oldChoices===0&&settled.canvas&&settled.focus==='Pen'&&JSON.stringify(settled.pixel)===JSON.stringify([19,87,155,255])&&errors.length===0,settled,errors};
  }
  await page.evaluate(()=>{fixture.duplicate();fixture.resolveTile(true)});await page.evaluate(async()=>await Promise.all(fixture.pending));const settled=await page.evaluate(()=>fixture.state());
  return {kind,pass:JSON.stringify(settled.calls)===JSON.stringify(['tile'])&&settled.canvas&&settled.focus==='Pen'&&JSON.stringify(settled.choices)===JSON.stringify(['Pen','Arrow','Undo','Copy','Save'])&&errors.length===0,settled,errors};
 }finally{await page.close()}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});try{console.log(await browser.version());const results=[];for(const kind of ['visible-failure','full-restore','abandoned','stale-choice']){const result=await scenario(browser,kind);console.log('SNAPSHOT_RETRY_DOM',JSON.stringify(result));results.push(result)}console.log('SNAPSHOT_RETRY_DOM_PASS '+results.filter(x=>x.pass).length+'/4');assert(results.every(x=>x.pass),'capture retry');}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
