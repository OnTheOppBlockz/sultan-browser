// Actual Chromium dialog/canvas/controller, deterministic deferred synthetic IPC.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const puppeteer=require('puppeteer-core');
const root=path.resolve(process.argv[3]||path.join(__dirname,'..'));
async function scenario(browser,kind){
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.setContent('<!doctype html><body></body>');
  await page.addStyleTag({path:path.join(root,'styles.css')});
  await page.evaluate(()=>{
   const view=document.createElement('div');document.body.append(view);view.getWebContentsId=()=>1;
   const tile=document.createElement('canvas');tile.width=32;tile.height=24;const ctx=tile.getContext('2d');ctx.fillStyle='#13579b';ctx.fillRect(0,0,32,24);const png=tile.toDataURL();
   let tileResolve,restoreResolve,first=true;const calls=[];const pending=[];const no=()=>{};
   Object.assign(window,{current:()=>({view}),safeUrl:()=> 'https://example.test/fixture',mode:'real',bossOn:false,closePanel:no,closeQuick:no,closeModal:no,closeGxMenu:no,T:s=>s,toast:no,el:(tag,props)=>Object.assign(document.createElement(tag),props),sultan:{snapshot:async (id,op,value)=>{
    calls.push(op==='scroll'?`scroll:${value}`:op);
    if(op==='measure')return {height:24,total:24,y:37};
    if(op==='scroll'&&value===37&&window.holdRestore)return new Promise(r=>restoreResolve=r);
    if(op==='scroll')return value;
    if(op==='tile'&&first){first=false;return new Promise(r=>tileResolve=r)}
    if(op==='tile')return png;throw Error('unexpected IPC '+op);
   }}});
   window.fixture={calls,pending,resolveTile:()=>tileResolve(png),restore:()=>restoreResolve(37),navigate:()=>view.dispatchEvent(Object.assign(new Event('did-start-navigation'),{isMainFrame:true})),action:(label)=>{const b=[...document.querySelectorAll('dialog.snapshot button')].find(x=>x.textContent===label);if(!b)throw Error('Missing button '+label);pending.push(Promise.resolve(b.onclick()));}};
  });
  await page.addScriptTag({path:path.join(root,'snapshot-ui.js')});
  await page.evaluate(()=>{pageSnapshotImpl.open();fixture.action('Full page')});
  await page.waitForFunction(()=>fixture.calls.includes('tile'));
  if(kind==='reopen'){
   await page.evaluate(()=>{window.holdRestore=true;fixture.action('Close');pageSnapshotImpl.open();fixture.action('Visible area');});
   const early=await page.evaluate(()=>fixture.calls.slice());
   await page.evaluate(()=>fixture.resolveTile());await page.waitForFunction(()=>fixture.calls.includes('scroll:37'));
   await page.evaluate(async()=>{fixture.restore();await Promise.all(fixture.pending)});
   const result=await page.evaluate(()=>({calls:fixture.calls,canvas:!!document.querySelector('dialog.snapshot .shot-stage canvas'),pixel:[...document.querySelector('dialog.snapshot .shot-stage canvas').getContext('2d').getImageData(0,0,1,1).data]}));
   return {kind,pass:JSON.stringify(early)===JSON.stringify(['measure','scroll:0','tile'])&&JSON.stringify(result.calls)===JSON.stringify(['measure','scroll:0','tile','scroll:37','tile'])&&result.canvas&&JSON.stringify(result.pixel)===JSON.stringify([19,87,155,255])&&errors.length===0,early,...result,errors};
  }
  await page.evaluate(k=>{if(k==='cancel-navigation')fixture.action('Close');fixture.navigate();fixture.resolveTile()},kind);
  await page.evaluate(async()=>await Promise.all(fixture.pending));
  const result=await page.evaluate(()=>({calls:fixture.calls,closed:!document.querySelector('dialog.snapshot')}));
  return {kind,pass:result.closed&&JSON.stringify(result.calls)===JSON.stringify(['measure','scroll:0','tile'])&&errors.length===0,...result,errors};
 }finally{await page.close()}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});try{console.log(await browser.version());const results=[];for(const kind of ['reopen','navigation','cancel-navigation']){const result=await scenario(browser,kind);console.log('SNAPSHOT_ORDER_DOM',JSON.stringify(result));results.push(result)}console.log('SNAPSHOT_ORDER_DOM_PASS '+results.filter(x=>x.pass).length+'/3');assert(results.every(x=>x.pass),'capture order and navigation');}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
