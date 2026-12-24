// Real Chrome DOM/canvas and trusted CDP mouse input; competing pointer events are synthetic.
// No physical pen/touch or native file-dialog claims.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const puppeteer=require('puppeteer-core');
const root=path.resolve(process.argv[3]||path.join(__dirname,'..'));
async function scenario(browser,kind){
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.setViewport({width:1000,height:800});
  await page.setContent('<!doctype html><body></body>');
  await page.addStyleTag({path:path.join(root,'styles.css')});
  await page.addStyleTag({content:'body{--accent:#de3212} .shot-stage canvas{width:300px!important;height:200px!important;max-width:none!important;max-height:none!important;touch-action:none}'});
  await page.evaluate(()=>{
   const view=document.createElement('div');document.body.append(view);view.getWebContentsId=()=>1;
   const tile=document.createElement('canvas');tile.width=300;tile.height=200;
   const ctx=tile.getContext('2d');ctx.fillStyle='#13579b';ctx.fillRect(0,0,300,200);
   ctx.fillStyle='#37ab56';ctx.fillRect(150,0,150,200);
   const png=tile.toDataURL(),no=()=>{};
   Object.assign(window,{current:()=>({view}),safeUrl:()=> 'https://example.test/fixture',mode:'real',bossOn:false,closePanel:no,closeQuick:no,closeModal:no,closeGxMenu:no,T:s=>s,toast:no,el:(tag,props)=>Object.assign(document.createElement(tag),props),sultan:{snapshot:async (id,op)=>{if(id===1&&op==='tile')return png;throw Error('unexpected IPC '+op)}}});
   const canvas=()=>document.querySelector('dialog.snapshot .shot-stage canvas');
   const button=label=>[...document.querySelectorAll('dialog.snapshot button')].find(x=>x.textContent===label);
   window.fixture={canvas,button,owner:null,original:null,action:label=>button(label).onclick(),state:()=>({size:[canvas().width,canvas().height],raster:canvas().toDataURL(),undo:button('Undo')?.disabled,owner:fixture.owner,original:canvas()===fixture.original}),
    foreign:(type)=>{const c=canvas();const r=c.getBoundingClientRect();c.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:999,pointerType:'touch',isPrimary:true,button:0,clientX:r.left+190,clientY:r.top+150}))}};
   document.addEventListener('pointerdown',e=>{if(e.isTrusted&&e.target===canvas())fixture.owner=e.pointerId},true);
  });
  await page.addScriptTag({path:path.join(root,'snapshot-ui.js')});
  await page.evaluate(async k=>{pageSnapshotImpl.open();await fixture.action(k==='lost-annotation'?'Visible area':'Select region');fixture.original=fixture.canvas()},kind);
  const c=await page.$('dialog.snapshot .shot-stage canvas');const rect=await c.boundingBox();
  const move=async(x,y)=>page.mouse.move(rect.x+x*rect.width/300,rect.y+y*rect.height/200);
  const state=()=>page.evaluate(()=>fixture.state());
  const start=await state();
  const down=async(x,y)=>{await move(x,y);await page.mouse.down()};
  const up=async(x,y)=>{await move(x,y);await page.mouse.up()};
  let pass=false,details={};
  if(kind==='competing-pointer'||kind==='foreign-cancel'){
   await down(20,30);await move(60,70);
   const held=await page.evaluate(()=>fixture.canvas().hasPointerCapture(fixture.owner));
   if(kind==='competing-pointer'){
    for(const t of ['pointerdown','pointermove','pointerup'])await page.evaluate(t=>fixture.foreign(t),t);
   }else await page.evaluate(()=>fixture.foreign('pointercancel'));
   const middle=await state();
   await up(100,120);const end=await state();
   const pixel=await page.evaluate(()=>[...fixture.canvas().getContext('2d').getImageData(0,0,1,1).data]);
   pass=held&&middle.original&&!end.original&&end.size[0]===80&&end.size[1]===90&&pixel.join(',')==='19,87,155,255';
   details={held,middle:middle.size,end:end.size,pixel};
  }else if(kind==='matching-cancel'){
   await down(20,30);await move(60,70);
   await page.evaluate(()=>fixture.canvas().dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:fixture.owner,pointerType:'mouse',isPrimary:true})));
   await up(100,120);const cancelled=await state();
   await down(160,20);await up(230,70);const end=await state();
   pass=cancelled.original&&cancelled.raster===start.raster&&!end.original&&end.size[0]===70&&end.size[1]===50;
   details={cancelled:cancelled.size,end:end.size};
  }else{
   await down(20,30);await up(80,30);const committed=await state();
   await down(100,80);await move(130,100);const unfinished=await state();
   // Actual DOM pointer capture loss followed by trusted mouse move/up.
   const released=await page.evaluate(()=>{const c=fixture.canvas(),id=fixture.owner;if(!c.hasPointerCapture(id))return false;c.releasePointerCapture(id);return true});
   await move(140,110);await page.mouse.up();const lost=await state();
   await page.evaluate(()=>fixture.action('Undo'));const undone=await state();
   await down(40,150);await up(110,150);const newMark=await state();
   await page.evaluate(()=>fixture.action('Undo'));const final=await state();
   pass=released&&committed.raster!==start.raster&&unfinished.raster!==committed.raster&&lost.raster===committed.raster&&!lost.undo&&undone.raster===start.raster&&undone.undo&&!newMark.undo&&newMark.raster!==start.raster&&final.raster===start.raster&&final.undo;
   details={released,committedChanged:committed.raster!==start.raster,unfinishedChanged:unfinished.raster!==committed.raster,lostRestored:lost.raster===committed.raster,undoRestored:undone.raster===start.raster,newMarkChanged:newMark.raster!==start.raster,finalRestored:final.raster===start.raster};
  }
  return {kind,pass:pass&&errors.length===0,errors,...details};
 }finally{await page.close()}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});try{console.log(await browser.version());const results=[];for(const kind of ['competing-pointer','foreign-cancel','matching-cancel','lost-annotation']){let result;try{result=await scenario(browser,kind)}catch(e){result={kind,pass:false,error:String(e)}}console.log('SNAPSHOT_POINTER_DOM',JSON.stringify(result));results.push(result)}console.log('SNAPSHOT_POINTER_DOM_PASS '+results.filter(x=>x.pass).length+'/4');assert(results.every(x=>x.pass),'pointer ownership and raster');}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
