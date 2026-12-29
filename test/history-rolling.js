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
      ranges:find('history-controls').children[1], remove:find('history-controls').children[2],
      close(){c.panelCleanup();body.parent=null;doc.body.children=[];}};
  }
  function titles(view){return view.list.children.filter(n=>n.className==='hist').map(n=>n.children[0].children[1].children[0].textContent);}
  function flush(){for(const [id,fn] of [...timers]){timers.delete(id);fn();}}
  return {c,doc,old,keep,writes,pending,timers,notices,open,titles,flush};
}

test('rolling ranges include the exact age boundary and exclude older visits', async () => {
  const f=fixture(), now=Date.now();
  const day=86400000, hour=3600000;
  // Freeze the wall clock while selecting and confirming.
  f.c.Date=class extends Date { constructor(...args){ super(...(args.length?args:[now])); } };
  const make=(title,at)=>({title,url:'https://fixture.test/'+title,at});
  f.c.history.splice(0,2,make('recent',now),make('hour-edge',now-hour),make('outside-hour',now-hour-1),make('day-edge',now-day),make('older',now-day-1));
  const view=f.open();
  view.ranges.value='hour'; view.ranges.onchange();
  assert.deepEqual(f.titles(view),['recent','hour-edge']);
  assert.equal(view.remove.textContent,'Delete (2)');
  view.remove.onclick();
  assert.match(view.bar.children[0].textContent,/Last hour · 2/);
  assert.match(view.bar.children[0].textContent,/Cookies and open tabs stay unchanged/);
  view.bar.children[1].onclick();
  assert.equal(f.writes.length,0);
  view.ranges.value='24h'; view.ranges.onchange();
  assert.deepEqual(f.titles(view),['recent','hour-edge','outside-hour','day-edge']);
  assert.equal(view.remove.textContent,'Delete (4)');
  view.remove.onclick();
  const save=view.bar.children.at(-1).onclick();
  assert.deepEqual(f.writes[0],['older']);
  f.c.history.push(make('new',now+1));
  f.pending.shift()(true); await save;
  assert.deepEqual(f.c.history.map(h=>h.title),['older','new']);
  view.ranges.value='all'; view.ranges.onchange();
  assert.deepEqual(f.titles(view),['new','older']);
});

test('elapsed range is 24 hours independent of local calendar boundaries',()=>{
  const f=fixture(), bounds=vm.runInContext('visibleHistoryBounds',f.c);
  const moment=new Date('2026-03-29T12:00:00+02:00');
  const [start,end]=bounds('24h',moment);
  assert.equal(moment.getTime()-start,86400000);
  assert.equal(end,moment.getTime()+1);
  assert.deepEqual(Array.from(bounds('all',moment)),[-Infinity,Infinity]);
});
