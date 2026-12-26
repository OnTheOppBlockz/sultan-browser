// Run: node --test test/access-toolbar-focus.js
// Actual controller functions with DOM stand-ins; no browser rendering claims.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname,'..');
const access = fs.readFileSync(process.env.ACCESS_SOURCE || path.join(root,'ui-access.js'),'utf8');
const toolbar = fs.readFileSync(process.env.TOOLBAR_SOURCE || path.join(root,'toolbar-ui.js'),'utf8');
const SultanToolbar = require('../toolbar');
function namingFixture() {
  const attrs = new Map(), list = [], notifications=[];
  const controls = (tag, id, fields) => {
    const node = {id, matches:s=>s===tag, getAttribute:k=>attrs.get(node)?.[k] ?? null,
      setAttribute(k,v){ attrs.get(node)[k]=v; }};
    list.push(node);attrs.set(node,{...fields}); return node;
  };
  const button = controls('button','normal',{title:'Back'});
  const authored = controls('button','custom',{title:'Details', 'aria-label':'Show details of this item'});
  const field = controls('input','input',{placeholder:'Search','aria-label':'Search bookmarks'});
  const linked = controls('button','linked',{title:'Details','aria-labelledby':'heading'});
  const mini = controls('button','mp-play',{title:'Pause'});
  const sandbox = { document:{querySelector:()=>null,addEventListener(){},querySelectorAll:s=>s==='button svg'?[]:list},
    T:s=>({Back:'Zurück',Forward:'Weiter',Details:'Einzelheiten',Search:'Suchen',Pause:'Pause'}[s] || s),
    MutationObserver:class {constructor(cb){notifications.push(cb);} observe(){}},queueMicrotask };
  vm.runInNewContext(access,sandbox);
  function mutate(node,key,value){node.setAttribute(key,value);notifications[0]([{target:node,attributeName:key}]);}
  return {button,authored,field,linked,mini,mutate};
}
test('authored names and label references are not replaced with tooltips',()=>{
  const {authored,field,linked,mutate}=namingFixture();
  assert.equal(authored.getAttribute('aria-label'),'Show details of this item');
  assert.equal(field.getAttribute('aria-label'),'Search bookmarks');
  assert.equal(linked.getAttribute('aria-label'),null);
  mutate(authored,'title','Back');
  assert.equal(authored.getAttribute('aria-label'),'Show details of this item');
});
test('owned names follow tooltip changes but a later richer name survives',()=>{
  const {button,mutate}=namingFixture();
  assert.equal(button.getAttribute('aria-label'),'Zurück');
  mutate(button,'title','Forward');
  assert.equal(button.getAttribute('aria-label'),'Weiter');
  button.setAttribute('aria-label','Go forward to the results');
  mutate(button,'title','Back');
  assert.equal(button.getAttribute('aria-label'),'Go forward to the results');
});
function layoutFixture() {
  const doc = {activeElement:null,hasFocus:()=>true};
  const all = new Map();
  function node(id,parent=null){
    const classes = new Set();
    const item = {id,parent,children:[],dataset:{},hidden:false,disabled:false,isConnected:true,title:id,
      classList:{toggle(k,on){if(on)classes.add(k);else classes.delete(k);}},
      get nextSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1];},
      contains(n){return n===this || this.children.some(c=>c.contains(n));},
      getClientRects(){return !classes.has('toolbar-off') && !this.hidden && this.isConnected?[{}]:[];},
      focus(){if(this.getClientRects().length)doc.activeElement=this;},
      before(n){this.parent.insertBefore(n,this);},
      after(n){this.parent.insertBefore(n,this.nextSibling);},
      insertBefore(n,b){if(n===b)return; if(n.parent){const at=n.parent.children.indexOf(n);if(at>=0)n.parent.children.splice(at,1);}
        n.parent=this; n.isConnected=true;
        const index=b?this.children.indexOf(b):-1;this.children.splice(index<0?this.children.length:index,0,n);
        if(doc.activeElement===n)doc.activeElement=doc.body;
      },
      append(n){this.insertBefore(n,null);}, remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}this.isConnected=false;if(doc.activeElement===this)doc.activeElement=doc.body;},
      addEventListener(){},matches(){return false;},querySelector(q){return q==='.tools'?all.get('tools'):all.get('address');}
    };
    all.set(id,item);
    if(parent){parent.children.push(item);}
    return item;
  }
  doc.body=node('body');
  const bar=node('bar',doc.body), tools=node('tools',bar), address=node('address',bar), url=node('url',address);
  for(const id of SultanToolbar.ids)node(id,bar);
  const next=node('mp-next',bar);
  doc.activeElement=doc.body;
  Object.assign(doc,{querySelector:()=>bar,getElementById:id=>all.get(id),createComment:id=>node('slot-'+id)});
  const sandbox={document:doc,SultanToolbar,T:s=>s,mode:'real',bossOn:false};
  vm.runInNewContext(toolbar+'\nthis.editor=toolbarEditor',sandbox);
  function focus(id){all.get(id).focus();}
  return{doc,all,focus,editor:sandbox.editor,url,next,sandbox};
}
test('toolbar reorder and reset restore the focused surviving button',()=>{
  const f=layoutFixture();f.editor.apply(SultanToolbar.ids);f.focus('btn-home');
  f.editor.apply(['btn-home','btn-back']);
  assert.equal(f.doc.activeElement.id,'btn-home');
  f.editor.apply(SultanToolbar.ids);
  assert.equal(f.doc.activeElement.id,'btn-home');
});
test('hidden focused toolbar button falls back to address without overriding covered mode',()=>{
  const f=layoutFixture();f.editor.apply(SultanToolbar.ids);f.focus('btn-home');
  f.editor.apply(['btn-back']);
  assert.equal(f.doc.activeElement.id,'url');
  f.editor.apply(SultanToolbar.ids);f.focus('btn-home');f.sandbox.bossOn=true;
  f.editor.apply(['btn-back']);
  assert.notEqual(f.doc.activeElement.id,'url');
});
test('removing dynamic media-next during layout change focuses the surviving media control',()=>{
  const f=layoutFixture();
  f.editor.apply(SultanToolbar.ids);
  f.all.get('mp-play').after(f.next);
  f.focus('mp-next');
  f.editor.apply(['mp-play','mp-title','btn-home']);
  assert.equal(f.doc.activeElement.id,'mp-play');
});
