// Exact production functions in a deterministic DOM/IPC model, not native Chromium.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { findRanges } = require(process.env.FIND_SOURCE || '../find-page');
function fixture(parts) {
  const parent = { closest: () => null, checkVisibility: () => true };
  const nodes = parts.map(data => ({ nodeType:3, data, length:data.length, parentElement:parent }));
  const registry = new Map();
  let callback, records = [], scans = 0;
  const context = vm.createContext({
    CSS: { highlights:registry }, innerWidth:980, innerHeight:700,
    document: { body:parent, createTreeWalker() { scans++; let i=0; return { nextNode:() => nodes[i++] }; } },
    Node: { ELEMENT_NODE:1 }, NodeFilter: { SHOW_TEXT:4, SHOW_ELEMENT:1 },
    MutationObserver: class {
      constructor(fn) { this.fn = fn; callback=fn; }
      observe() {}
      disconnect() { if (callback === this.fn) callback = null; }
      takeRecords() { const copy=records; records=[]; return copy; }
    },
    Range: class {
      setStart(n,o) { this.startContainer=n; this.startOffset=o; }
      setEnd(n,o) { this.endContainer=n; this.endOffset=o; }
      getClientRects() { return [{}]; }
      getBoundingClientRect() { return {top:0,bottom:1,left:0,right:1}; }
    },
    Highlight: class extends Set {},
  });
  // Highlight's real constructor accepts a sequence of ranges, not an iterable Range.
  vm.runInContext('Highlight = class extends Set { constructor(...ranges) { super(ranges); } }',context);
  const run = vm.runInContext('(' + findRanges.toString() + ')',context);
  return {
    search(query, options={}) { return run({query,whole:true,all:false,matchCase:false,step:0,...options}); },
    active() { const r=[...registry.get('sultan-current')][0]; return [nodes.indexOf(r.startContainer),r.startOffset,nodes.indexOf(r.endContainer),r.endOffset]; },
    registry, context, scans:()=>scans, pending: r=>{records=r;}, mutate: r=>callback(r),
    retained:()=>context.sultanMatch?.results?.length || 0,
  };
}
test('canonical equivalents, original offsets, inline split and case', () => {
  const f=fixture(['pre caf','e','\u0301 café CAFÉ cafe tail']);
  assert.equal(f.search('café').matches,3);
  assert.deepEqual(f.active(),[0,4,2,1]);
  assert.equal(f.search('cafe\u0301',{step:1}).matches,3);
  assert.deepEqual(f.active(),[0,4,2,1]); // different literal query, reset
  assert.equal(f.search('cafe\u0301',{step:1}).activeMatchOrdinal,2);
  assert.deepEqual(f.active(),[2,2,2,6]);
  assert.equal(f.search('cafe',{matchCase:true}).matches,1);
  assert.deepEqual(f.active(),[2,12,2,16]);
  assert.equal(f.search('CAFÉ',{matchCase:true}).matches,1);
});
test('canonical changes of different length and unchanged suffix offsets', () => {
  const f=fixture(['a\u0301 x e\u0301 z 가 fin']);
  assert.equal(f.search('가').matches,1);
  assert.deepEqual(f.active(),[0,10,0,12]);
  assert.equal(f.search('fin').matches,1);
  assert.deepEqual(f.active(),[0,13,0,16]);
});
test('stable 5000-match single highlight steps never scan again, wrap, clear', () => {
  const f=fixture(['orbit '.repeat(5000)]);
  assert.equal(f.search('orbit').matches,5000);
  assert.equal(f.retained(),5000);
  assert.equal(f.search('orbit',{step:-1}).activeMatchOrdinal,5000);
  assert.equal(f.search('orbit',{step:1}).activeMatchOrdinal,1);
  assert.equal(f.scans(),1);
  assert.equal(f.registry.size,1);
  assert.equal(f.registry.get('sultan-current').size,1);
  f.search('');
  assert.equal(f.retained(),0);
  assert.equal(f.registry.size,0);
});
test('large single-highlight result sets are not retained', () => {
  const f=fixture(['x '.repeat(10001)]);
  assert.equal(f.search('x').matches,10001);
  assert.equal(f.retained(),0);
  assert.equal(f.search('x',{step:1}).activeMatchOrdinal,2);
  assert.equal(f.scans(),2);
});
test('attribute mutations, pending text edits, viewport and replaced highlights invalidate cache', () => {
  const f=fixture(['cat cat cat']);
  f.search('cat');
  f.pending([{type:'attributes'}]);
  assert.equal(f.search('cat',{step:1}).activeMatchOrdinal,2);
  assert.equal(f.scans(),2);
  f.pending([{type:'characterData'}]);
  assert.equal(f.search('cat',{step:1}).activeMatchOrdinal,1);
  assert.equal(f.scans(),3);
  f.context.innerWidth=700;
  f.search('cat',{step:1});
  assert.equal(f.scans(),4);
  f.registry.delete('sultan-current');
  f.search('cat',{step:1});
  assert.equal(f.scans(),5);
  f.mutate([{type:'characterData'}]);
  assert.equal(f.retained(),0);
  assert.equal(f.registry.size,0);
});
test('long already-normalized ASCII is correct with all three custom flag combinations', () => {
  const f=fixture(['cat Cat catfish c','at']);
  assert.equal(f.search('cat',{whole:true,all:true}).matches,3);
  assert.equal(f.search('cat',{whole:true,all:false}).matches,3);
  assert.equal(f.search('cat',{whole:false,all:false}).matches,4);
});
test('pending native and custom steps clear old count; latest reply wins', async () => {
  const elements=new Map();
  const el=id=>{if (!elements.has(id)) elements.set(id,{
    style:{}, textContent:'', value:'', title:id, hidden:true,
    attrs:new Map(), handlers:{}, getAttribute(k){return this.attrs.get(k);},
    setAttribute(k,v){this.attrs.set(k,v);}, addEventListener(k,f){this.handlers[k]=f;},
    removeEventListener(){}, focus(){}, select(){},
  }); return elements.get(id);};
  el('find-all').setAttribute('aria-pressed','true');
  const pending=[]; let nativeId=0;
  const view={addEventListener(){},removeEventListener(){},getWebContentsId:()=>1,
    stopFindInPage(){},findInPage:()=>++nativeId,focus(){}};
  const tab={view};
  const ctx=vm.createContext({
    document:{getElementById:el,activeElement:null,body:{}},HTMLIFrameElement:class {},
    current:()=>tab,T:s=>s,bossOn:false,safeUrl:()=> 'https://local.test/',
    window:{sultan:{findRanges:(_,opts)=>opts.query?new Promise(r=>pending.push(r)):Promise.resolve()}},
    setTimeout:()=>1,clearTimeout(){},
  });
  const source=fs.readFileSync(process.env.FIND_UI_SOURCE || path.join(__dirname,'..','find-ui.js'),'utf8');
  const api=vm.runInContext(source+'\npageFindImpl;',ctx);
  api.open(); el('find-input').value='cat';
  el('find-input').handlers.input();
  api.result(tab,{finalUpdate:true,requestId:nativeId,matches:2,activeMatchOrdinal:2});
  assert.equal(el('find-count').textContent,'2 / 2');
  api.next(1); assert.equal(el('find-count').textContent,'');
  api.result(tab,{finalUpdate:true,requestId:nativeId,matches:2,activeMatchOrdinal:1});
  el('find-word').onclick();
  pending.shift()({matches:2,activeMatchOrdinal:2}); await new Promise(setImmediate);
  assert.equal(el('find-count').textContent,'2 / 2');
  api.next(1); assert.equal(el('find-count').textContent,'');
  api.next(1);
  pending.shift()({matches:2,activeMatchOrdinal:1}); await new Promise(setImmediate);
  assert.equal(el('find-count').textContent,'');
  pending.shift()({matches:3,activeMatchOrdinal:1}); await new Promise(setImmediate);
  assert.equal(el('find-count').textContent,'1 / 3');
});
if (process.env.BENCH) {
  test('5000-match model timing / retained objects (not real browser heap)', () => {
    const samples=[];
    for (let i=0;i<6;i++) {
      const f=fixture(['orbit '.repeat(5000)]);
      global.gc?.();
      const before=process.memoryUsage().heapUsed;
      let t=performance.now(); f.search('orbit'); const first=performance.now()-t;
      global.gc?.(); const retained=process.memoryUsage().heapUsed-before;
      t=performance.now(); f.search('orbit',{step:1});
      samples.push([first,performance.now()-t,retained,f.retained()]);
    }
    console.log('model first ms, next ms, heap delta bytes, retained ranges:',JSON.stringify(samples.slice(1)));
  });
}
