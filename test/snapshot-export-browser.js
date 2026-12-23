// Actual Chromium dialog/focus/canvas/PNG encoding; synthetic clipboard and native Save IPC.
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
   const view=document.createElement('div');document.body.append(view);view.getWebContentsId=()=>7;
   const tile=document.createElement('canvas');tile.width=32;tile.height=24;const ctx=tile.getContext('2d');ctx.fillStyle='#13579b';ctx.fillRect(0,0,32,24);const png=tile.toDataURL();
   const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
   let clipboard=deferred(),save=deferred();const counts={encodes:0,encoded:0,writes:0,saves:0,pngs:0};const pending=[];
   const isPng=bytes=>[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
   const original=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,...args){counts.encodes++;return original.call(this,b=>{counts.encoded++;cb(b)},...args)};
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{counts.writes++;const bytes=new Uint8Array(await items[0].payload['image/png'].arrayBuffer());if(!isPng(bytes))throw Error('invalid encoded clipboard PNG');counts.pngs++;return clipboard.promise}}});
   window.ClipboardItem=class{constructor(payload){this.payload=payload}};
   const no=()=>{},button=label=>[...document.querySelectorAll('dialog.snapshot button')].find(x=>x.textContent===label);
   Object.assign(window,{current:()=>({view}),safeUrl:()=> 'https://example.test/fixture',mode:'real',bossOn:false,closePanel:no,closeQuick:no,closeModal:no,closeGxMenu:no,T:s=>s,toast:no,el:(tag,props)=>Object.assign(document.createElement(tag),props),sultan:{snapshot:async (id,op,value)=>{if(id!==7)throw Error('guest');if(op==='tile')return png;if(op==='save'){counts.saves++;if(!isPng(value))throw Error('invalid encoded Save PNG');counts.pngs++;return save.promise}throw Error(op)}}});
   const state=()=>({counts:{...counts},disabled:[button('Copy')?.disabled,button('Save')?.disabled],focus:document.activeElement?.textContent,status:document.querySelector('dialog.snapshot [role=status]')?.textContent,open:!!document.querySelector('dialog.snapshot')});
   const action=(label,focus=false)=>{const b=button(label);if(!b)throw Error('Missing button '+label);if(focus)b.focus();const p=Promise.resolve(b.onclick());pending.push(p);return p};
   window.fixture={counts,pending,state,action,focus:label=>button(label).focus(),clipOk:()=>clipboard.resolve(),clipFail:()=>clipboard.reject(Error('denied')),saveDone:val=>save.resolve(val),resetSave:()=>{save=deferred()}};
  });
  await page.addScriptTag({path:path.join(root,'snapshot-ui.js')});
  await page.evaluate(async()=>{pageSnapshotImpl.open();await fixture.action('Visible area')});
  const initial=await page.evaluate(()=>fixture.state());
  if(kind==='copy' || kind==='save'){
   const primary=kind==='copy'?'Copy':'Save',secondary=kind==='copy'?'Save':'Copy';
   await page.evaluate(label=>{fixture.action(label,true)},primary);
   await page.waitForFunction(()=>fixture.counts.pngs===1);
   const busy=await page.evaluate(()=>fixture.state());
   await page.evaluate(([p,s])=>{fixture.action(p);fixture.action(s)},[primary,secondary]);
   await page.waitForFunction(()=>fixture.counts.encoded===fixture.counts.encodes&&fixture.counts.pngs===fixture.counts.encodes);
   const overlap=await page.evaluate(()=>fixture.state());
   await page.evaluate(async()=>{fixture.clipOk();fixture.saveDone(false);await Promise.all(fixture.pending)});
   const settled=await page.evaluate(()=>fixture.state());
   let retry=null;
   if(kind==='save'){
    await page.evaluate(()=>{fixture.resetSave();fixture.action('Save',true)});
    await page.waitForFunction(()=>fixture.counts.pngs===fixture.counts.encodes&&fixture.counts.encodes>1);
    await page.evaluate(async()=>{fixture.saveDone(true);await Promise.all(fixture.pending)});retry=await page.evaluate(()=>fixture.state());
   }
   const expected=kind==='copy'?{encodes:1,encoded:1,writes:1,saves:0,pngs:1}:{encodes:1,encoded:1,writes:0,saves:1,pngs:1};
   const pass=initial.focus==='Pen'&&busy.focus==='Close'&&busy.disabled.every(Boolean)&&JSON.stringify(overlap.counts)===JSON.stringify(expected)&&settled.disabled.every(x=>x===false)&&settled.focus===primary&&settled.status===(kind==='copy'?'Copied':'Visible area')&&settled.open&&(!retry||(!retry.open&&retry.counts.saves===2&&retry.counts.pngs===2))&&errors.length===0;
   return {kind,pass,busy,overlap,settled,retry,errors};
  }
  await page.evaluate(()=>{fixture.action('Copy',true)});await page.waitForFunction(()=>fixture.counts.pngs===1);
  if(kind==='denial'){
   await page.evaluate(async()=>{fixture.focus('Arrow');fixture.clipFail();await Promise.all(fixture.pending)});
   const settled=await page.evaluate(()=>fixture.state());return {kind,pass:settled.status==='Snapshot failed'&&settled.focus==='Arrow'&&settled.disabled.every(x=>x===false)&&errors.length===0,settled,errors};
  }
  await page.evaluate(async()=>{pageSnapshotImpl.cancel();pageSnapshotImpl.open();await fixture.action('Visible area');fixture.clipOk();await Promise.all(fixture.pending)});
  const settled=await page.evaluate(()=>fixture.state());return {kind,pass:settled.open&&settled.focus==='Pen'&&settled.status==='Visible area'&&settled.disabled.every(x=>x===false)&&errors.length===0,settled,errors};
 }finally{await page.close()}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});try{console.log(await browser.version());const results=[];for(const kind of ['copy','save','denial','replacement']){const result=await scenario(browser,kind);console.log('SNAPSHOT_EXPORT_DOM',JSON.stringify(result));results.push(result)}console.log('SNAPSHOT_EXPORT_DOM_PASS '+results.filter(x=>x.pass).length+'/4');assert(results.every(x=>x.pass),'export guard');}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
