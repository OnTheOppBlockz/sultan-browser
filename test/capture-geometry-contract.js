// P8 65–70. Run: node test/capture-geometry-contract.js
// Executes the real snapshot UI controller in a small DOM/canvas model.
// This is not a browser, a raster-pixel test, or a native clipboard test.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const {makeTranslator} = require('../i18n-core');
const source = fs.readFileSync(path.join(__dirname,'../snapshot-ui.js'),'utf8');
const width = 1000, height = 800;
function fixture(scale, lang='en-US') {
  const T = makeTranslator(lang==='en-US' ? {} : require('../i18n/'+lang+'.json'));
  let active, dialog, copied=0, captureId=0;
  const calls = [], viewListeners = new Map();
  const view = {isConnected:true, getBoundingClientRect:()=>({left:0,top:0,width,height}), getWebContentsId:()=>7,
    addEventListener:(name,fn)=>viewListeners.set(name,fn),
    removeEventListener:(name,fn)=>{if(viewListeners.get(name)===fn)viewListeners.delete(name);}};
  function el(tag,props={},...children) {
    const attrs=new Map(), operations=[];
    const n={tag,...props,children,disabled:false,operations,
      append(...nodes){this.children.push(...nodes);}, replaceChildren(...nodes){this.children=nodes;},
      setAttribute(k,v){attrs.set(k,String(v));},getAttribute:k=>attrs.get(k),
      focus(){active=this;}, showModal(){dialog=this;this.open=true;}, close(){this.open=false;}, remove(){this.removed=true;},
      setPointerCapture(id){captureId=id;},
      getBoundingClientRect(){return {left:13.375,top:21.625,width:this.width*0.63*scale,height:this.height*0.63*scale};},
      toBlob(fn){fn({synthetic:true});}};
    const ctx={};
    for(const method of ['clearRect','fillRect','drawImage','strokeRect','beginPath','moveTo','lineTo','stroke','measureText','fillText'])
      ctx[method]=(...args)=>operations.push([method,...args]);
    n.getContext=()=>ctx;
    return n;
  }
  const document={body:el('body'),get activeElement(){return active;}};
  const sandbox={el,document,T,current:()=>({view}),safeUrl:()=> 'https://example.test/fixture',clearTimeout(){},mode:'real',bossOn:false,
    closePanel(){},closeQuick(){},closeModal(){},closeGxMenu(){},closeTabSearch(){},commandPalette:{close(){}},ResizeObserver:class{observe(){}disconnect(){}},toast(msg){throw Error(msg);},
    getComputedStyle:()=>({getPropertyValue:()=> '#7867ab'}),setTimeout:fn=>fn(),
    Image:class {constructor(){this.width=width;this.height=height;}async decode(){}},
    ClipboardItem:class {constructor(payload){this.payload=payload;}},
    navigator:{clipboard:{write:async()=>{copied++;throw Error('Synthetic denial');}}},
    window:{addEventListener(){},removeEventListener(){},sultan:{snapshot:async(id,op,value)=>{assert.equal(id,7);calls.push([op,value]);
      if(op==='measure')return {height,total:3200,y:37}; if(op==='scroll')return value; if(op==='tile')return 'data:image/png;base64,fixture';
      throw Error('Unexpected snapshot action '+op);}}}};
  const implementation=vm.runInNewContext(source+'\npageSnapshotImpl',sandbox);
  const status=()=>dialog.children[1].children[0], stage=()=>dialog.children[0], actions=()=>dialog.children[1].children[1].children;
  async function choose(label){ if(!dialog) return implementation.open(label);const button=actions().find(n=>n.textContent===T(label)); assert(button,label); assert.equal(button.disabled,false); await button.onclick();}
  const surface=()=>stage().children[0];
  function event(canvas,x,y,extra={}){const r=canvas.getBoundingClientRect();return {clientX:r.left+x/canvas.width*r.width,clientY:r.top+y/canvas.height*r.height,pointerId:6,isPrimary:true,button:0,...extra};}
  async function drag(from,to,extra={}){const canvas=surface();canvas.onpointerdown(event(canvas,...from,extra));canvas.onpointermove(event(canvas,...to,extra));await canvas.onpointerup(event(canvas,...to,extra));return canvas;}
  return {T,status,stage,actions,choose,surface,event,drag,calls,viewListeners,implementation,
    get dialog(){return dialog;},get active(){return active;},get copied(){return copied;},get captureId(){return captureId;}};
}
function assertCrop(f,original,w,h,x,y) {
  const result=f.surface();assert.notEqual(result,original);assert.equal(result.width,w);assert.equal(result.height,h);
  const draw=result.operations.find(op=>op[0]==='drawImage');
  // The new surface paints a cropped intermediate canvas. Check that the
  // intermediate used the exact original base and the correct negative offset.
  const part=draw[1];assert.equal(part.width,w);assert.equal(part.height,h);
  const cut=part.operations.find(op=>op[0]==='drawImage');assert.equal(cut[1].width,width);assert.equal(cut[1].height,height);
  assert.equal(cut[2],-x);assert.equal(cut[3],-y);
  assert.equal(f.active.getAttribute('aria-pressed'),'true');
}
for(const scale of [.9,1,1.1,1.25,1.5]) {
  for(const [name,from,to,w,h,x,y] of [
    ['reverse',[425,307],[70,16],355,291,70,16],
    ['forward',[12,24],[365,299],353,275,12,24],
    ['outside',[-40,-25],[1105,870],1000,800,0,0],
    ['fractional rounding',[19.2,44.3],[70.7,99.8],52,56,19,44],
    ['one-pixel',[60,60],[61,61],1,1,60,60],
  ]) test(`P8 crop ${name} at ${Math.round(scale*100)}%`,async()=>{
    const f=fixture(scale);await f.choose('Select region');const original=await f.drag(from,to);assert.equal(f.captureId,6);assertCrop(f,original,w,h,x,y);
    f.implementation.cancel();assert.equal(f.viewListeners.size,0);
  });
  test(`P8 ignored/zero-area/cancelled selection at ${Math.round(scale*100)}%`,async()=>{
    const f=fixture(scale);await f.choose('Select region');const original=f.surface();
    for(const [from,to,extra] of [[[70,20],[70,90],{}],[[60,60],[60.1,60.1],{}],[[1,2],[5,6],{button:2}],[[1,2],[5,6],{isPrimary:false}]]){
      await f.drag(from,to,extra);assert.equal(f.surface(),original);assert.equal(original.width,width);assert.equal(original.height,height);
    }
    original.onpointerdown(f.event(original,10,20));original.onpointermove(f.event(original,400,300));original.onpointercancel();
    original.onpointerup(f.event(original,400,300));assert.equal(f.surface(),original);
    const next=await f.drag([200,200],[230,250]);assertCrop(f,next,30,50,200,200);
  });
}
for(const lang of ['en-US','de','ar','he']) test(`P8 undo focus and clipboard denial ${lang}`,async()=>{
  const f=fixture(1.25,lang);f.implementation.open('',{width,height});const undo=f.actions().find(n=>n.textContent===f.T('Undo'));
  assert(undo.disabled);await f.choose('Arrow');await f.drag([12,23],[70,80]);assert.equal(undo.disabled,false);
  undo.focus();await f.choose('Undo');assert(undo.disabled);assert.equal(f.active.textContent,f.T('Arrow'));assert.equal(f.active.getAttribute('aria-pressed'),'true');
  await f.choose('Copy');assert.equal(f.copied,1);assert.equal(f.status().getAttribute('role'),'status');assert.equal(f.status().textContent,f.T('Snapshot failed'));
  f.implementation.cancel();assert.equal(f.dialog.open,false);assert.equal(f.viewListeners.size,0);
});
test('P8 full capture stitches four tiles, restores simulated scroll and cancels on navigation',async()=>{
  const f=fixture(1.25);await f.choose('Full page');const result=f.surface();assert.equal(result.height,3200);assert.equal(result.width,1000);
  const draw=result.operations.find(op=>op[0]==='drawImage');const base=draw[1];
  assert.deepEqual(base.operations.filter(op=>op[0]==='drawImage').map(op=>op.slice(2)),[[0,0,1000,800],[0,800,1000,800],[0,1600,1000,800],[0,2400,1000,800]]);
  assert.deepEqual(f.calls.filter(c=>c[0]==='scroll').map(c=>c[1]),[0,800,1600,2400,37]);
  f.viewListeners.get('did-start-navigation')({isMainFrame:false});assert(f.dialog.open);
  f.viewListeners.get('did-start-navigation')({isMainFrame:true});assert(!f.dialog.open);assert.equal(f.viewListeners.size,0);
});
