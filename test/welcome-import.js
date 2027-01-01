'use strict';
// Renderer source model: actual openTour function, no real file, credentials or IPC.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(process.env.TOUR_SOURCE || require('node:path').join(__dirname, '../ui-settings-guide.js'), 'utf8');
const body = source.slice(source.indexOf('function openTour()'), source.indexOf('function prettyKey('));
class Element {
  constructor(tag, props={}, children=[]) {
    Object.assign(this,{tag,children:[],textContent:'',disabled:false,connected:true,handlers:{},classList:{add(){},remove(){} }},props);
    this.append(...children);
  }
  append(...children){this.children.push(...children);}
  querySelector(sel){return this.all().find(n=>n.className===sel.slice(1));}
  all(){return [this,...this.children.flatMap(n=>n instanceof Element?n.all():[])];}
  addEventListener(name,fn){this.handlers[name]=fn;}
  get isConnected(){return this.connected;}
  focus(){}
  click(){if(!this.disabled)return this.handlers.click?.();}
}
function setup(mode='real') {
  const root=new Element('div');
  const waits=[],calls=[];
  let refresh=0;
  const enqueue=(kind)=>{calls.push(kind);return new Promise(resolve=>waits.push(resolve));};
  const ctx=vm.createContext({
    mode,settings:{},recoverySet:false,favorites:[],modalBody:root,modalCleanup:null,
    el:(tag,props,...children)=>new Element(tag,props,children), T:x=>x,
    prettyKey:x=>x,saveSetting(){},openModal:(_,build)=>build(root),closeModal(){},
    document:{activeElement:null,body:{},createTextNode:x=>x},
    refreshStartPage(){refresh++},window:{sultan:{importBookmarks:from=>enqueue(from),loginsImport:()=>enqueue('logins')}}
  });
  vm.runInContext(body+'\nopenTour()',ctx);
  const by=(text)=>root.all().find(x=>x.textContent===text);
  const statuses=root.all().filter(x=>x.className==='hint tour-import-status');
  return {ctx,root,by,statuses,waits,calls,refresh:()=>refresh};
}
(async()=>{
  const s=setup();
  const b=s.by('Import bookmarks'), p=s.by('Import logins (CSV)');
  assert.ok(b&&p,'both import actions exist');
  const [bs,ps]=s.statuses;
  b.click(); assert.deepEqual(s.calls,['file']);assert.equal(bs.textContent,'Loading…');assert.ok(b.disabled&&p.disabled);
  p.click();assert.deepEqual(s.calls,['file']);
  s.waits.shift()({cancelled:true});await new Promise(setImmediate);assert.equal(bs.textContent,'');assert.ok(!b.disabled&&!p.disabled);
  b.click();s.waits.shift()({ok:true,added:3,favorites:[{url:'https://fixture.invalid'}]});await new Promise(setImmediate);
  assert.equal(bs.textContent,'✓ Imported · 3');assert.equal(s.refresh(),1);assert.equal(s.ctx.favorites.length,1);
  p.click();s.waits.shift()({error:'That file couldn’t be read.'});await new Promise(setImmediate);assert.equal(ps.textContent,'That file couldn’t be read.');assert.equal(bs.textContent,'✓ Imported · 3');
  p.click();s.waits.shift()({ok:true,added:0,list:[]});await new Promise(setImmediate);assert.equal(ps.textContent,'Nothing new to import');assert.ok(ps.children.join('').includes('plain text'));
  p.click();s.waits.shift()({ok:true,added:2,list:[]});await new Promise(setImmediate);assert.equal(ps.textContent,'✓ Imported · 2');
  p.click();s.waits.shift()({cancelled:true});await new Promise(setImmediate);assert.equal(ps.textContent,'✓ Imported · 2');
  assert.equal(setup('decoy').by('Import bookmarks'),undefined);
  console.log('PASS welcome import: real only, both actions, duplicate-click guard, cancellation, failure, zero and positive results, refresh, plaintext warning');
})().catch(err=>{console.error(err.stack);process.exitCode=1;});
