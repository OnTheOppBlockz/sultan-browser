'use strict';
// Exercise the production redraw method with a minimal DOM focus model.
// Chromium keyboard and scroll behavior are a separate integration gate.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(process.env.START_FIXTURE || path.resolve(__dirname, '../start.js'),'utf8');
const start = source.indexOf('function drawDials(items)');
const end = source.indexOf('\ndrawDials(',start);
assert(start >= 0 && end > start);
function fixture(entries) {
  const body = {}, search = {}, document = { activeElement:body };
  const make = d => ({ dataset:{key:d.url}, textContent:d.title, focus(){document.activeElement=this;} });
  const add = {dataset:{},focus(){document.activeElement=this;}};
  const dials = {
    children: [], querySelectorAll(){return this.children.filter(node=>node!==add);},
    replaceChildren(...nodes) {
      if (this.children.includes(document.activeElement)) document.activeElement=body;
      this.children=nodes;
    },
    append(node){this.children.push(node);},
  };
  const menu={hidePopover(){}}, empty={}, context=vm.createContext({document,dials,menu,empty,add,tileFor:make});
  vm.runInContext('let dragged = null;\n'+source.slice(start,end),context);
  context.drawDials(entries);
  return {document,body,search,add,dials,redraw:context.drawDials,
    dial:url=>dials.children.find(n=>n.dataset.key===url)};
}
const row = (url,title=url) => ({url,title});
test('retains the focused speed dial when an unrelated tile changes or moves',()=>{
  const f=fixture([row('a'),row('b'),row('c')]);
  const old=f.dial('b');old.focus();
  f.redraw([row('a','new title'),row('c'),row('b','renamed')]);
  assert.equal(f.document.activeElement,f.dial('b'));
  assert.notEqual(f.document.activeElement,old);
});
test('focus moves to an available neighboring tile when the focused tile is removed',()=>{
  const f=fixture([row('a'),row('b'),row('c')]);
  f.dial('b').focus();f.redraw([row('a'),row('c')]);
  assert.equal(f.document.activeElement,f.dial('c'));
  f.redraw([]);assert.equal(f.document.activeElement,f.add);
});
test('Add a site keeps focus while available, falls back to the last tile when grid fills',()=>{
  const entries=Array.from({length:11},(_,i)=>row(String(i)));
  const f=fixture(entries);
  f.add.focus();f.redraw(entries.map(d=>({...d,title:'renamed'})));
  assert.equal(f.document.activeElement,f.add);
  f.redraw([...entries,row('11')]);assert.equal(f.document.activeElement,f.dial('11'));
});
test('unchanged entries preserve node identity, updates never move focus outside grid',()=>{
  const f=fixture([row('a'),row('b')]);
  const old=f.dial('a');old.focus();f.redraw([row('a'),row('b')]);
  assert.equal(f.dial('a'),old);assert.equal(f.document.activeElement,old);
  f.document.activeElement=f.search;f.redraw([row('b')]);
  assert.equal(f.document.activeElement,f.search);
});
