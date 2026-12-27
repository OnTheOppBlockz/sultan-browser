// Source-model checks, not native drag or sync IPC proof.
'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const {change}=require('../bookmarks');
const key=x=>x.type==='folder'?x.id:x.url;
const links=()=>Array.from({length:5000},(_,i)=>({title:'Entry '+i,url:'https://fixture.test/'+i,folderId:i<2500?'a':'b'}));
const fixture=()=>[{type:'folder',id:'a',title:'Folder A'},{type:'folder',id:'b',title:'Folder B'},...links()];
const count=items=>assert.equal(new Set(items.filter(x=>x.url).map(x=>x.url)).size,5000);
test('5,000 links: exact sibling reorder and reversed reorder restore order',()=>{
 const initial=fixture(),order=initial.filter(x=>x.folderId==='a').map(key),reversed=[...order].reverse();
 const next=change(initial,{op:'order',folderId:'a',order:reversed});count(next);
 assert.deepEqual(next.filter(x=>x.folderId==='a').map(key),reversed);
 assert.deepEqual(next.filter(x=>x.folderId==='b'),initial.filter(x=>x.folderId==='b'));
 assert.deepEqual(change(next,{op:'order',folderId:'a',order}),initial);
});
test('rename and move preserve identity; inverse explicit edit restores fields',()=>{
 const initial=fixture(),item=initial[2],next=change(initial,{op:'edit',target:item.url,title:'Changed',url:item.url,folderId:'b'});
 count(next);assert.equal(next[2].url,item.url);assert.equal(next[2].title,'Changed');assert.equal(next[2].folderId,'b');
 assert.deepEqual(change(next,{op:'edit',target:item.url,title:item.title,url:item.url,folderId:item.folderId}),initial);
});
test('stale drag order after sync addition or movement cannot discard links',()=>{
 const initial=fixture(),order=initial.filter(x=>x.folderId==='a').map(key);
 const added=[...initial,{url:'https://fixture.test/new',title:'New from sync',folderId:'a'}];
 assert.equal(change(added,{op:'order',folderId:'a',order}),null);
 const moved=change(initial,{op:'edit',target:initial[2].url,title:initial[2].title,url:initial[2].url,folderId:'b'});
 assert.equal(change(moved,{op:'order',folderId:'a',order}),null);count(moved);
});
test('folder deletion lifts all contents; cycle and duplicate URL rejection',()=>{
 const initial=fixture(),next=change(initial,{op:'delete',target:'a'});count(next);
 assert.equal(next.filter(x=>x.url&&!x.folderId).length,2500);
 assert.equal(change(initial,{op:'edit',target:'a',title:'Cycle',folderId:'a'}),null);
 assert.equal(change(initial,{op:'edit',target:initial[2].url,title:'Duplicate',url:initial[3].url,folderId:'a'}),null);
});

// Real Favorites manager, real drag controller and onFavoritesChanged callback,
// in a DOM stand-in. IPC mutations use the actual bookmark model above.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const uiFile=process.env.FAVORITES_UI_SOURCE||path.join(__dirname,'../bookmarks-ui.js');
const panels=fs.readFileSync(path.join(__dirname,'../ui-panels.js'),'utf8');
const drag=panels.slice(panels.indexOf('function enableListDrag('),panels.indexOf('/* ---------- search box'));
const notification=panels.split('\n').find(l=>l.startsWith('window.sultan.onFavoritesChanged('));
assert(drag&&notification);
function renderer(){
 let document,notify,context,owner=fixture(),calls=[];
 class Node{
  constructor(tag,props={},...children){this.tagName=tag.toUpperCase();this.value='';this.children=[];this.attrs={};this.dataset={};this.listeners={};this.classList={add(){},remove(){}};this.style={};Object.assign(this,props);this.append(...children)}
  get childElementCount(){return this.children.length}get firstChild(){return this.children[0]}get lastChild(){return this.children.at(-1)}
  get nextSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1]||null}get nextElementSibling(){return this.nextSibling}
  get previousElementSibling(){return this.parent?.children[this.parent.children.indexOf(this)-1]||null}
  get isConnected(){return this===document.body||!!this.parent?.isConnected}
  contains(n){for(let x=n;x;x=x.parent)if(x===this)return true;return false}
  remove(){if(!this.parent)return;if(this.isConnected&&this.contains(document.activeElement))document.activeElement=document.body;const p=this.parent;p.children.splice(p.children.indexOf(this),1);this.parent=null}
  append(...nodes){for(const node of nodes){if(!(node instanceof Node))continue;if(node.tagName==='#FRAGMENT'){const children=node.children;node.children=[];for(const c of children){c.parent=null;this.append(c)}continue}node.remove();node.parent=this;this.children.push(node)}}
  add(node){this.append(node)}
  replaceChildren(...nodes){for(const c of [...this.children])c.remove();this.append(...nodes)}
  insertBefore(node,ref){if(!ref)return this.append(node);if(node===ref)return;node.remove();const i=this.children.indexOf(ref);assert(i>=0);this.children.splice(i,0,node);node.parent=this}
  matches(sel){if(sel==='.fav[draggable=true]')return this.matches('.fav')&&this.draggable===true;
   if(sel==='input[type=search]')return this.tagName==='INPUT'&&this.type==='search';
   if(sel.startsWith('.'))return(this.className||'').split(' ').includes(sel.slice(1));
   if(sel.startsWith('[data-action='))return this.dataset.action===sel.slice(14,-2);
   return this.tagName===sel.toUpperCase()}
  querySelectorAll(sel){const parts=sel.split(' ');if(parts.length>1){let scope=[this];for(const p of parts)scope=scope.flatMap(n=>n.querySelectorAll(p));return scope}const out=[];const walk=n=>{for(const c of n.children){if(c.matches(sel))out.push(c);walk(c)}};walk(this);return out}
  querySelector(sel){return this.querySelectorAll(sel)[0]||null}
  closest(sel){return this.matches(sel)?this:this.parent?.closest(sel)||null}
  setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]}
  addEventListener(k,fn){this.listeners[k]=fn}
  focus(){if(this.isConnected)document.activeElement=this}
  select(){this.setSelectionRange(0,this.value.length)}setSelectionRange(a,b,d){this.selectionStart=a;this.selectionEnd=b;this.selectionDirection=d||'none'}
  click(){return this.listeners.click?.({currentTarget:this,target:this})}
  getBoundingClientRect(){return{top:0,height:20}}
 }
 const el=(...args)=>new Node(...args),ids=new Map();
 document={createDocumentFragment:()=>el('#fragment'),createElementNS:(_,tag)=>el(tag)};
 document.body=el('body');document.activeElement=document.body;
 document.getElementById=id=>{if(!ids.has(id)){const node=el('div',{id});document.body.append(node);ids.set(id,node)}return ids.get(id)};
 const body=el('main',{scrollTop:0});document.body.append(body);
 context=vm.createContext({document,el,T:x=>x,URL,mode:'real',SULTAN_LANG:'en-US',settings:{},favorites:owner.slice(),drawerBody:body,panelName:'favs',panelCleanup:null,
  refreshStartPage(){},closePanel(){},current:()=>null,letterTile:()=>el('span'),bindSavedLink(){},panelEmpty:()=>el('div'),newTab(){},toast(){},
  MutationObserver:class{observe(){}disconnect(){}},
  Option:class extends Node{constructor(text,value){super('option',{textContent:text,value})}},
  window:{sultan:{bookmarkSources:async()=>[],onFavoritesChanged:f=>{notify=f},changeBookmark:async req=>{calls.push(req);const next=change(owner,req);if(!next)return{ok:false};owner=next;return{ok:true,favorites:owner.slice()}}}}
 });
 vm.runInContext(drag+'\n'+fs.readFileSync(uiFile,'utf8')+'\n'+notification+'\nthis.panelRedraw=()=>SultanBookmarks.manager(drawerBody);panelRedraw();',context);
 const all=(sel)=>body.querySelectorAll(sel),search=()=>body.querySelector('input[type=search]'),rows=()=>all('.fav'),list=()=>body.querySelector('.bm-items');
 const input=q=>{const s=search();s.value=q;s.focus();s.listeners.input();return s};
 const button=(root,text)=>root.querySelectorAll('button').find(n=>n.textContent===text);
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 return{body,document,calls,search,rows,list,input,button,tick,get owner(){return owner},sync(next){owner=next;notify(owner.slice())}};
}
test('real drag controller reorders 2,500 siblings and preserves remaining 2,500',async()=>{
 const f=renderer(),picker=f.body.querySelector('select');picker.value='a';picker.listeners.change();
 assert.equal(f.rows().length,2500);
 const list=f.list(),first=f.rows()[0],second=f.rows()[1];
 list.listeners.dragstart({target:first,dataTransfer:{}});
 list.listeners.dragover({target:second,clientY:20,preventDefault(){}});
 list.listeners.dragend();await f.tick();
 assert.equal(f.owner.filter(x=>x.folderId==='a')[0].url,second.dataset.url);count(f.owner);
 assert.equal(f.owner.filter(x=>x.folderId==='b').length,2500);
 // Reverse the pointer reorder; no dedicated Undo command currently exists.
 const nextList=f.list(),nextFirst=f.rows()[0],nextSecond=f.rows()[1];
 nextList.listeners.dragstart({target:nextSecond,dataTransfer:{}});
 nextList.listeners.dragover({target:nextFirst,clientY:0,preventDefault(){}});
 nextList.listeners.dragend();await f.tick();
 assert.equal(f.owner.filter(x=>x.folderId==='a')[0].url,first.dataset.url);
});
test('rename/move from search and cancel deletion preserve unrelated entries',async()=>{
 const f=renderer();f.input('Entry 1234');assert.equal(f.rows().length,1);
 const row=f.rows()[0], edit=row.children[1];edit.click();
 const editor=f.body.querySelector('.bm-editor'),title=editor.querySelector('input'),dest=editor.querySelector('select');
 title.value='Entry 1234 renamed';dest.value='b';await f.button(editor,'Save').click();await f.tick();
 const changed=f.owner.find(x=>x.url==='https://fixture.test/1234');
 assert.equal(changed.title,'Entry 1234 renamed');assert.equal(changed.folderId,'b');count(f.owner);
 assert.equal(f.search().value,'Entry 1234');assert.equal(f.rows().length,1);
 f.rows()[0].children[2].click();f.button(editor,'Cancel').click();count(f.owner);
 assert.equal(f.calls.length,1);
});
test('search receiving a sync update keeps focus, query, caret, scroll and new matches',()=>{
 const f=renderer(),old=f.input('Entry 123');old.setSelectionRange(2,7,'forward');f.body.scrollTop=117;
 const fresh=[...f.owner,{title:'Entry 123 synced',url:'https://fixture.test/synced',folderId:'b'}];
 f.sync(fresh);
 const search=f.search();
 assert.equal(search.value,'Entry 123');assert(f.rows().some(r=>r.dataset.url==='https://fixture.test/synced'));
 assert.ok(f.document.activeElement===search,'sync must not steal typing focus');
 assert.equal(search.selectionStart,2);assert.equal(search.selectionEnd,7);assert.equal(f.body.scrollTop,117);
});
