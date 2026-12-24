'use strict';
// Exercise the production start-list listener with a DOM focus model.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(process.env.START_FIXTURE||path.resolve(__dirname,'../start.js'),'utf8');
const start=source.indexOf("const recent = document.getElementById('recent');");
const end=source.indexOf('/* ---------------- watch later',start);
assert(start>=0&&end>start);
const row=(id,title='Same title')=>({id,title,host:'fixture.test'});
function fixture(){
  const body={}, document={activeElement:body}, sent=[], events={};
  const button=()=>({dataset:{},firstChild:{},lastChild:{},focus(){document.activeElement=this;}});
  const searchField=button();
  const list={
    children:[], get childElementCount(){return this.children.length;},
    replaceChildren(){if(this.children.includes(document.activeElement))document.activeElement=body;this.children=[];},
    append(node){this.children.push(node);},
  };
  const recent={hidden:true,querySelector:()=>list};
  Object.assign(document,{getElementById:()=>recent,createElement:button});
  const window={addEventListener:(name,fn)=>{events[name]=fn;}};
  vm.runInNewContext(source.slice(start,end),{document,window,searchField,drawDials(){},sendStart:(...args)=>sent.push(args)});
  return {document,searchField,recent,list,sent,update:closed=>events['sultan-start-list']({detail:{closed}})};
}
test('live refresh retains focused closed-entry identity, not its title or position',()=>{
  const f=fixture();f.update([row(1),row(2)]);f.list.children[1].focus();
  f.update([row(2,'New name'),row(3),row(1)]);
  assert.equal(f.document.activeElement,f.list.children[0]);
  f.document.activeElement.onclick();
  assert.deepEqual(f.sent,[['reopen',2]]);
});
test('removing the selected entry chooses a neighbor, then search if the list empties',()=>{
  const f=fixture();f.update([row(1),row(2),row(3)]);f.list.children[1].focus();
  f.update([row(1),row(3)]);assert.equal(f.document.activeElement,f.list.children[1]);
  f.update([]);assert.equal(f.recent.hidden,true);assert.equal(f.document.activeElement,f.searchField);
});
test('refresh never steals focus from the search or another control',()=>{
  const f=fixture();f.searchField.focus();f.update([row(1)]);assert.equal(f.document.activeElement,f.searchField);
  f.update([]);assert.equal(f.document.activeElement,f.searchField);
});
