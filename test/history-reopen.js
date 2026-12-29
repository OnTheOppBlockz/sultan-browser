'use strict';
// Node VM exercises actual history-ui.js and the shipping scheduler. Synthetic
// DOM/IPC only, no real vault, browser history, or filesystem writes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(process.env.SULTAN_TEST_ROOT || path.join(__dirname,'..'));
const source = fs.readFileSync(path.join(root,'history-ui.js'),'utf8');
const renderer = require('./source')('renderer.js');
function declaration(name) {
  const start = renderer.indexOf('\nfunction '+name+'(');
  const end = renderer.indexOf('\n}',start);
  assert(start>=0 && end>start,name);
  return renderer.slice(start,end+2);
}
function fixture() {
  const doc = {activeElement:null};
  function el(tag, props={}, ...children) {
    const n = {tag, value:tag==='select'?'all':'', textContent:'', children:[], hidden:false, disabled:false, parent:null,
      classList:{add(){},remove(){},toggle(){}},
      setAttribute(k,v){this[k]=v;}, removeAttribute(k){delete this[k];},
      append(...nodes){for(const x of nodes){ if(x.tag==='fragment'){this.append(...x.children);continue;} x.parent=this;this.children.push(x);}},
      replaceChildren(...nodes){for(const x of this.children)x.parent=null;this.children=[];this.append(...nodes);},
      get isConnected(){return this===doc.body || !!this.parent?.isConnected;},
      contains(x){return this===x||this.children.some(c=>c.contains(x));},
      get selectedOptions(){return this.children.filter(c=>c.value===this.value);},
      focus(){doc.activeElement=this;}, ...props};
    n.append(...children);return n;
  }
  doc.body=el('body'); doc.createDocumentFragment=()=>el('fragment');
  const at=Date.now();
  const old={title:'Old visit',url:'https://fixture.test/old',at};
  const keep={title:'Keep this',url:'https://fixture.test/keep',at:at-1};
  const writes=[], pending=[], timers=new Map(), notices=[];
  let seq=0;
  const c={document:doc,Intl,Date,drawer:el('div'),el,T:v=>v, SULTAN_LANG:'en-US',
    mode:'real',settings:{keepHistory:true},history:[old,keep],historyDeletion:null,historyTimer:null,
    historyBounds:()=>[-Infinity,Infinity],letterTile:()=>el('span'),bindSavedLink(){},
    panelCleanup:null,panelEmpty:()=>el('div'),toast:v=>notices.push(v),
    clearTimeout(id){timers.delete(id);},setTimeout(fn){timers.set(++seq,fn);return seq;},
    window:{sultan:{historyKeep(visits){writes.push(Array.from(visits,v=>v.title));return new Promise(resolve=>pending.push(resolve));}}},
  };
  vm.createContext(c); vm.runInContext(declaration('keepHistorySoon')+'\n'+source,c);
  function open(){
    const body=el('div');doc.body.append(body);c.drawHistory(body);
    const find=(cls,node=body)=>node.className?.split(' ').includes(cls)?node:node.children.map(x=>find(cls,x)).find(Boolean);
    return {body,filter:find('field'),list:find('history-list'),bar:find('history-question'),
      remove:find('history-controls').children[2],
      close(){c.panelCleanup();body.parent=null;doc.body.children=[];}};
  }
  function titles(view){return view.list.children.filter(n=>n.className==='hist').map(n=>n.children[0].children[1].children[0].textContent);}
  function flush(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}}
  return {c,doc,old,keep,writes,pending,timers,notices,open,titles,flush};
}
test('in-flight deletion refreshes a reopened history drawer without changing its filter or focus',async()=>{
  const f=fixture(), first=f.open(); first.list.children.find(n=>n.className==='hist').children[1].onclick();
  const done=first.bar.children.at(-1).onclick();
  assert.equal(f.writes.length,1); assert.deepEqual(f.writes[0],['Keep this']);
  first.close();
  const reopened=f.open();
  reopened.filter.value='old'; reopened.filter.oninput();
  assert.deepEqual(f.titles(reopened),['Old visit']);
  const focus=f.doc.activeElement;
  f.pending.shift()(true); await done;
  assert.deepEqual(f.titles(reopened),[],'persisted deletion cannot remain visible in reopened drawer');
  assert.equal(reopened.filter.value,'old'); assert.equal(f.doc.activeElement,focus);
  assert.equal(reopened.remove.disabled,true);
  assert.equal(f.c.history.length,1);
});
test('failed save after reopening leaves both visits; retry with retention disabled writes no URLs',async()=>{
  const f=fixture(), first=f.open();
  first.remove.onclick(); const done=first.bar.children.at(-1).onclick();
  first.close(); const reopened=f.open();
  f.pending.shift()(false); await done;
  assert.deepEqual(f.titles(reopened),['Old visit','Keep this']); assert.equal(f.c.history.length,2);
  f.c.settings.keepHistory=false;
  f.flush(); assert.deepEqual(f.writes[1],[],'queued retry must read current retention choice');
  f.pending.shift()(true);
  reopened.remove.onclick(); await reopened.bar.children.at(-1).onclick();
  assert.deepEqual(f.titles(reopened),[]); assert.equal(f.writes.length,2,'memory-only deletion cannot send history');
});
test('new visit during pending save survives and follow-up snapshot respects disabled retention',async()=>{
  const f=fixture(), drawer=f.open();
  drawer.remove.onclick(); const done=drawer.bar.children.at(-1).onclick();
  f.c.history.splice(0,1,{...f.old,title:'New visit',at:f.old.at+1});
  f.c.keepHistorySoon(); assert.equal(f.timers.size,0);
  f.c.settings.keepHistory=false;
  f.pending.shift()(true); await done;
  assert.deepEqual(f.titles(drawer),['New visit']);
  assert.equal(f.timers.size,1); f.flush();
  assert.deepEqual(f.writes[1],[]); f.pending.shift()(true);
});
test('completion while another panel is open does not redraw detached history or steal focus',async()=>{
  const f=fixture(), first=f.open();
  first.remove.onclick(); const done=first.bar.children.at(-1).onclick(); first.close();
  const foreign={tag:'foreign'}; f.doc.activeElement=foreign;
  f.pending.shift()(true); await done;
  assert.equal(f.doc.activeElement,foreign);
  assert.equal(f.c.history.length,0);
  assert.deepEqual(f.titles(first),[],'a closed drawer lets go of its rows and is not filled again');
});
test('reopened list row focus returns to its filter when the completed deletion removes that row',async()=>{
  const f=fixture(), first=f.open(); first.remove.onclick();
  const done=first.bar.children.at(-1).onclick(); first.close();
  const reopened=f.open();
  reopened.list.children.find(n=>n.className==='hist').children[0].focus();
  f.pending.shift()(true); await done;
  assert.equal(f.doc.activeElement,reopened.filter);
  assert.deepEqual(f.titles(reopened),[]);
});
