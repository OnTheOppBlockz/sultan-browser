// Actual snapshot UI controller in a small DOM/IPC model, not native clipboard/file dialog.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'../snapshot-ui.js'),'utf8');
const deferred=()=>{let resolve,reject;const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(){
  let active,dialog, encodes=0,writes=0,saves=0;
  let clipboard=deferred(),save=deferred();
  const view={getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }), isConnected:true,getWebContentsId:()=>7,addEventListener(){},removeEventListener(){}};
  function el(tag,props={},...children){
    const attrs=new Map();
    const n={tag,...props,children,disabled:false,append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},
      setAttribute(k,v){attrs.set(k,v)},focus(){active=this},showModal(){dialog=this;this.open=true},close(){this.open=false},remove(){},
      getContext:()=>({clearRect(){},drawImage(){},fillRect(){}}),
      toBlob(fn){encodes++;fn({arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer});}};
    return n;
  }
  const document={body:el('body'),get activeElement(){return active;}};
  const context={el,document,T:s=>s,current:()=>({view}),safeUrl:()=> 'https://example.test/fixture',clearTimeout(){},mode:'real',bossOn:false,
    closePanel(){},closeQuick(){},closeModal(){},closeGxMenu(){},closeTabSearch(){},commandPalette:{close(){}},ResizeObserver:class{observe(){}disconnect(){}},toast(){throw Error('unexpected toast')},
    getComputedStyle:()=>({getPropertyValue:()=> '#7867ab'}),setTimeout:fn=>fn(),
    Image:class {constructor(){this.width=100;this.height=80;}async decode(){}},
    ClipboardItem:class {constructor(payload){this.payload=payload;}},
    navigator:{clipboard:{write:()=>{writes++;return clipboard.promise;}}},
    window:{addEventListener(){},removeEventListener(){},sultan:{snapshot:async(id,op)=>{assert.equal(id,7);if(op==='tile')return 'data:image/png;base64,fixture';if(op==='save'){saves++;return save.promise;}throw Error(op);}}}};
  const impl=vm.runInNewContext(src+'\npageSnapshotImpl',context);
  async function open(){impl.open('',{width:100,height:80});}
  const find=name=>dialog.children[1].children[1].children.find(n=>n.textContent===name);
  return {open,find,impl,get close(){return dialog.children[1].children[2];},get status(){return dialog.children[1].children[0].textContent;},get active(){return active;},
    get dialog(){return dialog;},get counts(){return {encodes,writes,saves};},get clipboard(){return clipboard;},get save(){return save;},resetSave(){save=deferred();}};
}

test('Copy and Save cannot overlap or encode twice while clipboard export is pending',async()=>{
  const f=fixture();await f.open();const copy=f.find('Copy'),save=f.find('Save');copy.focus();
  const first=copy.onclick();await tick();
  const pendingDisabled=[copy.disabled,save.disabled];const pendingFocus=f.active;
  const duplicate=copy.onclick(),overlap=save.onclick();await tick();
  const pendingCounts=f.counts;
  f.clipboard.resolve();f.save.resolve(false);
  await Promise.all([first,duplicate,overlap]);
  assert.deepEqual(pendingDisabled,[true,true]);
  assert.equal(pendingFocus,f.close);
  assert.deepEqual(pendingCounts,{encodes:1,writes:1,saves:0});
  assert.equal(f.status,'Copied');assert.equal(copy.disabled,false);assert.equal(save.disabled,false);assert.equal(f.active,copy);
});

test('native Save cancellation restores controls and allows retry without spurious failure',async()=>{
  const f=fixture();await f.open();const save=f.find('Save'),copy=f.find('Copy');save.focus();
  const first=save.onclick();await tick();const duplicate=save.onclick(),overlap=copy.onclick();await tick();const pending=f.counts;
  f.save.resolve(false);f.clipboard.resolve();await Promise.all([first,duplicate,overlap]);
  assert.deepEqual(pending,{encodes:1,writes:0,saves:1});assert.equal(f.status,'Page snapshot');
  assert.equal(save.disabled,false);assert.equal(copy.disabled,false);assert.equal(f.active,save);assert.equal(f.dialog.open,true);
  f.resetSave();const retry=save.onclick();await tick();f.save.resolve(true);await retry;assert.equal(f.dialog.open,false);assert.equal(f.counts.saves,2);
});

test('clipboard denial unlocks controls and does not steal focus from another editor action',async()=>{
  const f=fixture();await f.open();const copy=f.find('Copy'),save=f.find('Save');copy.focus();const p=copy.onclick();await tick();
  const arrow=f.find('Arrow');arrow.focus();f.clipboard.reject(Error('denied'));await p;
  assert.equal(f.status,'Snapshot failed');assert.equal(copy.disabled,false);assert.equal(save.disabled,false);assert.equal(f.active,arrow);
});

test('abandoned pending export cannot focus or disable controls in replacement session',async()=>{
  const f=fixture();await f.open();const oldCopy=f.find('Copy');oldCopy.focus();const p=oldCopy.onclick();await tick();
  f.impl.cancel();await f.open();const newCopy=f.find('Copy'),newSave=f.find('Save'),focus=f.active;
  f.clipboard.resolve();await p;
  assert.equal(f.active,focus);assert.equal(newCopy.disabled,false);assert.equal(newSave.disabled,false);assert.equal(f.status,'Page snapshot');
});
