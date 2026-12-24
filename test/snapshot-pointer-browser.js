// Windows Chromium: real dialog/canvas and trusted mouse capture. Competing/cancel events are synthetic.
// The guest tile is a deterministic PNG; no physical touch/pen, native capture or OS clipboard claim.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const root = path.resolve(process.argv[3] || path.join(__dirname, '..'));
async function scenario(browser, kind) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.setViewport({width: 1000, height: 800, deviceScaleFactor: 1});
    await page.setContent('<!doctype html><body></body>');
    await page.addStyleTag({path: path.join(root, 'styles.css')});
    await page.evaluate(() => {
      const view = document.createElement('div'); document.body.append(view); view.getWebContentsId = () => 1;
      const tile = document.createElement('canvas'); tile.width = 300; tile.height = 200;
      const ctx = tile.getContext('2d'); ctx.fillStyle = '#13579b'; ctx.fillRect(0,0,300,200);
      const png = tile.toDataURL(), no = () => {};
      Object.assign(window, {current: () => ({view}), safeUrl: () => 'https://example.test/fixture', mode:'real',
        bossOn:false, closePanel:no, closeQuick:no, closeModal:no, closeGxMenu:no, toast:no, T:s=>s,
        el:(tag,props)=>Object.assign(document.createElement(tag),props), sultan:{snapshot:async (id,op)=>{
          if(op !== 'tile') throw Error('unexpected IPC '+op); return png;
        }}});
      const surface = () => document.querySelector('.shot-stage canvas');
      const button = name => [...document.querySelectorAll('dialog.snapshot button')].find(x => x.textContent === name);
      const pointer = {owner:null, log:[], foreign:999, lost:0, got:0};
      let first;
      const xy = (cv,x,y) => {const r=cv.getBoundingClientRect();return {x:r.left+x*r.width/cv.width,y:r.top+y*r.height/cv.height};};
      const state = () => {
        const cv = surface(); const undo=button('Undo');
        const pixel=(x,y)=>[...cv.getContext('2d').getImageData(x,y,1,1).data];
        return {same: cv === first, width:cv.width,height:cv.height,undo:undo?.disabled ?? null,
          first:cv.width>35&&cv.height>20?pixel(35,20):null, second:cv.width>100&&cv.height>80?pixel(100,80):null,
          third:cv.width>175&&cv.height>120?pixel(175,120):null,
          source:pixel(0,0),owner:pointer.owner,capture:!!first&&pointer.owner!==null&&first.hasPointerCapture(pointer.owner),
          log:pointer.log.slice(), lost:pointer.lost,got:pointer.got};
      };
      window.fixture = {
        start: async name => {pageSnapshotImpl.open(); await button(name).onclick(); first=surface();
          const native=first.setPointerCapture.bind(first);
          // Synthetic competitors cannot enter the browser's real active-pointer table. Preserve
          // trusted mouse capture; only simulate admission for the explicitly synthetic foreign ID.
          first.setPointerCapture = id=>{pointer.log.push(id);if(id!==pointer.foreign)native(id);};
          first.addEventListener('pointerdown', e=>{if(e.isTrusted)pointer.owner=e.pointerId;});
          first.addEventListener('gotpointercapture', e=>{if(e.isTrusted)pointer.got++;});
          first.addEventListener('lostpointercapture', e=>{if(e.isTrusted)pointer.lost++;});
        },
        xy:(x,y)=>xy(first,x,y), state,
        synthetic:(type,id,x,y)=>{const p=xy(first,x,y);
          first.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:id==='owner'?pointer.owner:pointer.foreign,
            isPrimary:true,pointerType:'touch',button:0,buttons:type==='pointerup'||type==='pointercancel'?0:1,clientX:p.x,clientY:p.y}));},
        release:()=>first.releasePointerCapture(pointer.owner)
      };
    });
    await page.addScriptTag({path:path.join(root,'snapshot-ui.js')});
    await page.evaluate(name=>fixture.start(name),kind==='lost-capture'?'Visible area':'Select region');
    const move = async(x,y) => {const p=await page.evaluate(([x,y])=>fixture.xy(x,y),[x,y]);await page.mouse.move(p.x,p.y);};
    const down = async(x,y) => {await move(x,y);await page.mouse.down();};
    const drag = async(x,y,a,b) => {await down(x,y);await move(a,b);await page.mouse.up();};
    const get=()=>page.evaluate(()=>fixture.state());
    const synthetic=(type,who,x,y)=>page.evaluate(([type,who,x,y])=>fixture.synthetic(type,who,x,y),[type,who,x,y]);
    const base=[19,87,155,255], samePixel=(pixel,expected=base)=>JSON.stringify(pixel)===JSON.stringify(expected);
    let pass=false, evidence={};
    if(kind==='takeover'||kind==='unrelated-cancel'||kind==='matching-cancel'){
      await down(10,20);await move(30,40);const active=await get();
      if(kind==='takeover'){
        await synthetic('pointerdown','foreign',100,100);await synthetic('pointermove','foreign',150,150);await synthetic('pointerup','foreign',150,150);
      }else await synthetic('pointercancel',kind==='matching-cancel'?'owner':'foreign',30,40);
      const mid=await get();await move(50,70);await page.mouse.up();let result=await get();
      if(kind==='matching-cancel'){
        const cancelled=result;
        if(cancelled.same) {await drag(100,100,140,150);result=await get();}
        pass=active.capture&&active.got>0&&cancelled.same&&cancelled.width===300&&result.width===40&&result.height===50&&samePixel(result.source);
        evidence={active,mid,cancelled,result};
      }else{
        pass=active.capture&&active.got>0&&mid.same&&mid.log.length===1&&mid.log[0]===active.owner&&!result.same&&result.width===40&&result.height===50&&samePixel(result.source);
        evidence={active,mid,result};
      }
    }else{
      await drag(20,20,50,20); const first=await get();
      await down(80,80);await move(120,80);const active=await get();
      await page.evaluate(()=>fixture.release());
      await move(125,80);
      await page.waitForFunction(count=>fixture.state().lost>count,{},active.lost);
      await page.mouse.up(); const released=await get();
      await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Undo').click());
      const undone=await get();
      await drag(150,120,200,120);const fresh=await get();
      pass=!first.undo&&!samePixel(first.first)&&active.capture&&!samePixel(active.second)&&released.lost>active.lost
        &&!samePixel(released.first)&&samePixel(released.second)&&undone.undo&&samePixel(undone.first)
        &&samePixel(undone.second)&&fresh.undo===false&&!samePixel(fresh.third);
      evidence={first,active,released,undone,fresh};
    }
    return {kind,pass:pass&&errors.length===0,evidence,errors};
  }finally{await page.close();}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});try{
  console.log(await browser.version());const results=[];
  for(const kind of ['takeover','unrelated-cancel','lost-capture','matching-cancel']){
    const result=await scenario(browser,kind);console.log('SNAPSHOT_POINTER_DOM',JSON.stringify(result));results.push(result);
  }
  console.log('SNAPSHOT_POINTER_DOM_PASS '+results.filter(x=>x.pass).length+'/4');assert(results.every(x=>x.pass),'pointer ownership');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
