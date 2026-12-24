'use strict';
// Actual guest/canvas, no snapshot IPC stubs. Only test fixture data.
const assert = require('node:assert/strict');

const BAND_HEIGHT=240, BANDS=20, TOTAL=BAND_HEIGHT*BANDS;
const COLORS=[[208,32,48,255],[22,87,172,255],[33,151,80,255],[197,128,26,255],[99,43,153,255]];
const TITLE='Astra7 native long snapshot';
function fullPageHtml(){
  const bands=Array.from({length:BANDS},(_,i)=>'<div style="background:rgb('+COLORS[i%COLORS.length].slice(0,3).join(',')+');height:'+BAND_HEIGHT+'px"></div>').join('');
  return '<!doctype html><meta charset=utf-8><title>'+TITLE+'</title><style>html,body{margin:0;padding:0;scroll-behavior:auto}body{overflow-x:hidden}</style>'+bands;
}
function expectedDimensions(tile, measured){
  assert.ok(tile.width>0 && tile.height>0 && measured.height>0 && measured.total===TOTAL, 'controlled page dimensions');
  assert.ok(measured.total>measured.height*3, 'must capture more than three viewport heights');
  const width=Math.min(tile.width,2000);
  const height=Math.round(width/tile.width*tile.height*measured.total/measured.height);
  assert.ok(height<20000 && width*height<=40000000, 'controlled page must not hit production caps');
  return {width,height};
}
function samplePoints(dimensions){
  const points=[];
  for(let band=0;band<BANDS;band++){
    for (const offset of [24,120,216]){
      const cssY=band*BAND_HEIGHT+offset;
      points.push({x:Math.floor(dimensions.width/2),y:Math.floor(cssY*dimensions.height/TOTAL),
        expected:COLORS[band%COLORS.length],band,cssY});
    }
  }
  return points;
}
function assertSamples(points,actual){
  assert.equal(actual.length,points.length,'all long-page color samples present');
  points.forEach((point,i)=>assert.deepEqual(actual[i],point.expected,'CSS band '+point.band+' at page y='+point.cssY+' and image row '+point.y));
}

async function startFullPage(main,waitFor){
  await main.bringToFront();
  await main.evaluate(()=>{const b=document.getElementById('btn-snapshot');assertButton(b);function assertButton(b){if(!b||b.hidden||b.disabled)throw Error('Snapshot toolbar unavailable');b.focus();}});
  assert.equal(await main.evaluate(()=>document.activeElement.id),'btn-snapshot');
  await main.keyboard.press('Enter');
  await waitFor(()=>main.evaluate(()=>!!document.querySelector('.snapshot[open]')),'long-page snapshot open');
  await main.evaluate(()=>{
    const button=[...document.querySelectorAll('.snapshot[open] .shot-actions button')].find(b=>b.textContent===T('Full page'));
    if(!button||button.disabled)throw Error('Full page unavailable');
    button.focus();
  });
  assert.equal(await main.evaluate(()=>document.activeElement.textContent===T('Full page')),true);
  await main.keyboard.press('Enter');
}
async function guestMeasure(main){
  return main.evaluate(()=>current().view.executeJavaScript('({y:scrollY,height:innerHeight,total:document.scrollingElement.scrollHeight})'));
}
async function setGuestScroll(main,y){
  await main.evaluate(y=>current().view.executeJavaScript('window.scrollTo({top:'+y+',behavior:"instant"});scrollY'),y);
  assert.equal((await guestMeasure(main)).y,y,'guest start scroll');
}
async function bitmapHash(main){
  return main.evaluate(async()=>{
    const c=document.querySelector('.snapshot[open] .shot-stage canvas');
    if(!c)throw Error('Missing canvas');
    const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    const digest=await crypto.subtle.digest('SHA-256',rgba);
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  });
}
async function runNativeFullPage(main,url,waitFor,windowsCopy){
  await main.evaluate(u=>current().view.loadURL(u).catch(()=>{}),url);
  await waitFor(async()=>await main.evaluate(()=>current().view.executeJavaScript('document.title'))===TITLE,'long-page guest load');
  // The actual starting scroll is deliberately nonzero; restoring to top must fail.
  const initialY=137;
  await setGuestScroll(main,initialY);
  const measured=await guestMeasure(main);
  const tile=await waitFor(()=>main.evaluate(async()=>{
    const uri=await window.sultan.snapshot(current().view.getWebContentsId(),'tile');
    if(!uri)return null;
    const image=new Image();image.src=uri;await image.decode();
    return {width:image.width,height:image.height};
  }),'long-page actual guest tile');
  const dimensions=expectedDimensions(tile,measured), points=samplePoints(dimensions);
  console.log('NATIVE LONG PAGE INPUT '+JSON.stringify({measured,tile,dimensions,points:points.length}));

  await startFullPage(main,waitFor);
  await waitFor(()=>main.evaluate(()=>{
    const dlg=document.querySelector('.snapshot[open]');
    return !!dlg?.querySelector('.shot-stage canvas')&&[...dlg.querySelectorAll('.shot-actions button')].some(b=>b.textContent===T('Undo'));
  }),'actual long-page full capture',60000);
  const composed=await main.evaluate(points=>{
    const canvas=document.querySelector('.snapshot[open] .shot-stage canvas'),ctx=canvas.getContext('2d');
    return {width:canvas.width,height:canvas.height,pixels:points.map(p=>Array.from(ctx.getImageData(p.x,p.y,1,1).data))};
  },points);
  assert.deepEqual({width:composed.width,height:composed.height},dimensions,'exact actual stitched dimensions');
  assertSamples(points,composed.pixels);
  assert.equal((await guestMeasure(main)).y,initialY,'full capture must restore original scroll');
  console.log('PASS native long-page dimensions, '+points.length+' exact band RGBA samples, scroll restored');

  // Use real trusted pointer events on the visible portion of the actual canvas.
  const before=await bitmapHash(main);
  const region=await main.evaluate(()=>{
    const stage=document.querySelector('.snapshot[open] .shot-stage'),canvas=stage.querySelector('canvas');
    stage.scrollTop=0;stage.scrollLeft=0;
    const c=canvas.getBoundingClientRect(),s=stage.getBoundingClientRect();
    const left=Math.max(c.left,s.left),top=Math.max(c.top,s.top),right=Math.min(c.right,s.right),bottom=Math.min(c.bottom,s.bottom);
    const pen=[...document.querySelectorAll('.snapshot[open] .shot-actions button')].find(b=>b.textContent===T('Pen'));
    return {left,top,right,bottom,pen:pen?.getAttribute('aria-pressed')==='true'};
  });
  assert.equal(region.pen,true,'Pen selected');
  assert.ok(region.right-region.left>80&&region.bottom-region.top>80,'visible actual canvas drawing area');
  const x=Math.ceil(region.left+20), y=Math.ceil(region.top+20);
  await main.mouse.move(x,y);await main.mouse.down();
  try { await main.mouse.move(x+55,y+30,{steps:5}); } finally { await main.mouse.up(); }
  const after=await bitmapHash(main);
  assert.notEqual(after,before,'actual pointer must paint pixels');
  const annotated=await windowsCopy(main,waitFor,'annotated long page');
  assert.equal(annotated.hash,after,'clipboard carries the annotation');
  await main.evaluate(()=>{
    const undo=[...document.querySelectorAll('.snapshot[open] .shot-actions button')].find(b=>b.textContent===T('Undo'));
    if(!undo||undo.disabled)throw Error('Undo not enabled after annotation');undo.focus();
  });
  assert.equal(await main.evaluate(()=>document.activeElement.textContent===T('Undo')),true);
  await main.keyboard.press('Enter');
  assert.equal(await bitmapHash(main),before,'Undo restores every original actual RGBA byte');
  assert.equal(await main.evaluate(()=>[...document.querySelectorAll('.snapshot[open] .shot-actions button')].find(b=>b.textContent===T('Undo')).disabled),true);
  console.log('PASS native long-page pointer annotation and exact RGBA SHA-256 Undo '+before);
  const restored=await windowsCopy(main,waitFor,'long page after Undo');
  assert.equal(restored.hash,before,'clipboard carries fully restored original pixels');
  assert.notEqual(restored.hash,annotated.hash,'clipboard must not retain old annotation');
  await main.keyboard.press('Escape');
  await waitFor(()=>main.evaluate(()=>!document.querySelector('.snapshot[open]')),'long-page editor closed');

  // Observe in-progress capture while scroll has moved away from its starting
  // position, then really press Escape. Completion before cancellation is not a pass.
  await setGuestScroll(main,initialY);
  await startFullPage(main,waitFor);
  await waitFor(async()=>{
    const capture=await main.evaluate(()=>{
      const dlg=document.querySelector('.snapshot[open]');
      return !!dlg && !dlg.querySelector('.shot-stage canvas') && dlg.querySelector('[role=status]')?.textContent===T('Full page')+'…';
    });
    const m=await guestMeasure(main);
    return capture && m.y!==initialY;
  },'observe actual full capture in progress with changed guest scroll',15000);
  // At the actual trusted Escape event, confirm this is still the capture phase.
  // An Escape after a completed image must not be counted as cancellation.
  await main.evaluate(()=>{
    window.__astra7FullPageCancelProbe=null;
    document.addEventListener('keydown',e=>{
      const dlg=document.querySelector('.snapshot[open]');
      window.__astra7FullPageCancelProbe={trusted:e.isTrusted,key:e.key,capturing:!!dlg&&!dlg.querySelector('.shot-stage canvas')&&dlg.querySelector('[role=status]')?.textContent===T('Full page')+'…'};
    },{capture:true,once:true});
  });
  await main.keyboard.press('Escape');
  assert.deepEqual(await main.evaluate(()=>window.__astra7FullPageCancelProbe),{trusted:true,key:'Escape',capturing:true},'actual Escape occurred during capture');
  await waitFor(()=>main.evaluate(()=>!document.querySelector('.snapshot[open]')),'cancelled long-page dialog closed');
  await waitFor(async()=>(await guestMeasure(main)).y===initialY,'cancelled full capture restores nonzero original scroll',15000);
  // Reopen a visible-area capture to flush any pending capture-tail work. It
  // must be a new dialog and contain a normal-sized guest tile, not a stale full page.
  await main.evaluate(()=>document.getElementById('btn-snapshot').focus());
  await main.keyboard.press('Enter');
  await waitFor(()=>main.evaluate(()=>!!document.querySelector('.snapshot[open]')),'reopen after actual cancellation');
  await main.evaluate(()=>{
    const b=[...document.querySelectorAll('.snapshot[open] .shot-actions button')].find(b=>b.textContent===T('Visible area'));
    if(!b||b.disabled)throw Error('Visible-area capture unavailable');b.focus();
  });
  await main.keyboard.press('Enter');
  await waitFor(()=>main.evaluate(()=>!!document.querySelector('.snapshot[open] .shot-stage canvas')),'real capture after cancellation',15000);
  const size=await main.evaluate(()=>{const c=document.querySelector('.snapshot[open] .shot-stage canvas');return {width:c.width,height:c.height}});
  assert.deepEqual(size,tile,'reopened session captures a single real viewport tile');
  assert.equal((await guestMeasure(main)).y,initialY,'no late old scroll restore');
  await main.keyboard.press('Escape');
  await waitFor(()=>main.evaluate(()=>!document.querySelector('.snapshot[open]')),'reopened dialog closed');
  console.log('PASS native long-page actual capture cancellation, restore and clean reopen');
  console.log('NATIVE_LONG_PAGE_PASS 3/3 '+JSON.stringify({dimensions,points:points.length,undoHash:before,initialY}));
}
module.exports={fullPageHtml,expectedDimensions,samplePoints,assertSamples,runNativeFullPage,TOTAL};
