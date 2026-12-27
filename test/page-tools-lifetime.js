'use strict';
// Source-level shell lifetime tests, no network/guest engine required.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(process.argv[2]||path.join(__dirname,'..','ui-page-tools.js'),'utf8');
const range=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const segments=[range('async function toggleReader()','/* ---------- translating'),range('const langBase','function updateTranslateBtn()'),range('function onTranslateMessage','if (trBtn) trBtn.addEventListener'),range('let askTimer = null','// You chose to leave')].join('\n');
const deferred=()=>{let resolve,reject;let promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
function setup(){
 const toasts=[],reads=[],targets=[],answers=[],callbacks=[],timers=[];
 class View {
  constructor(id){this.id=id;this.url='https://example.test/'+id;this.isConnected=true;this.events=new Map()}
  getWebContentsId(){return this.id}
  addEventListener(n,f){if(!this.events.has(n))this.events.set(n,new Set());this.events.get(n).add(f)}
  removeEventListener(n,f){this.events.get(n)?.delete(f)}
  emit(n,e){for(const f of [...(this.events.get(n)||[])])f(e)}
  count(){return [...this.events.values()].reduce((n,s)=>n+s.size,0)}
 }
 const a={view:new View(1),translated:''},b={view:new View(2),translated:''};
 const modalEl={hidden:true,querySelector:()=>({setAttribute(){},removeAttribute(){}})};
 const ctx=vm.createContext({performance,tooSoon:()=>false,panelViews:new Map(),tabs:[a,b],active:a,mode:'real',bossOn:false,asking:false,askQueue:[],modalEl,modalCleanup:null,console,
  current:()=>ctx.active,guestId:t=>t?.view?.id||0,safeUrl:view=>view.url,toast:v=>toasts.push(v),T:x=>x,
  updateTranslateBtn(){},setTimeout:f=>{timers.push(f);return timers.length},clearTimeout(){},
  window:{sultan:{readerToggle:id=>{const d=deferred();reads.push({id,...d});return d.promise},translateInfo:()=>{const d=deferred();targets.push(d);return d.promise},askAnswer:(id,value)=>answers.push([id,value]),onAsk:f=>ctx.receive=f}},
  ASKS:{talk:(q,cb)=>{callbacks.push(cb);return ['Test',[]]},again:(q,cb)=>{callbacks.push(cb);return ['Test',[]]},close:(q,cb)=>{callbacks.push(cb);return ['Test',[]]}},
  openModal:(title,build)=>{if(ctx.modalCleanup){let f=ctx.modalCleanup;ctx.modalCleanup=null;f()}modalEl.hidden=false;build({append(){},querySelector(){return null}})},
  closeModal:()=>{if(ctx.modalCleanup){const f=ctx.modalCleanup;ctx.modalCleanup=null;f()}modalEl.hidden=true}
 });
 vm.runInContext(segments,ctx);
 return {ctx,a,b,toasts,reads,targets,answers,callbacks,flush:()=>{const pending=timers.splice(0);pending.forEach(f=>f())},eval:x=>vm.runInContext(x,ctx)};
}
let passed=0,failed=0;
async function test(name,fn){try{await fn();passed++;console.log('PASS '+name)}catch(e){failed++;console.log('FAIL '+name+': '+e.message)}}
(async()=>{
 await test('Reader result while still looking at page',async()=>{let f=setup(),p=f.eval('toggleReader()');f.reads[0].resolve({none:true});await p;assert.equal(f.toasts.length,1);assert.equal(f.a.view.count(),0)});
 await test('Reader switch to another tab',async()=>{let f=setup(),p=f.eval('toggleReader()');f.ctx.active=f.b;f.reads[0].resolve({none:true});await p;assert.equal(f.toasts.length,0)});
 await test('Reader same-address reload',async()=>{let f=setup(),p=f.eval('toggleReader()');f.a.view.emit('did-start-navigation',{isMainFrame:true});f.reads[0].resolve({none:true});await p;assert.equal(f.toasts.length,0);assert.equal(f.a.view.count(),0)});
 await test('Reader closed tab',async()=>{let f=setup(),p=f.eval('toggleReader()');f.a.view.isConnected=false;f.ctx.tabs=[f.b];f.reads[0].resolve({none:true});await p;assert.equal(f.toasts.length,0)});
 await test('Reader delayed failure after lock/mode change',async()=>{let f=setup(),p=f.eval('toggleReader()');f.ctx.mode='decoy';f.reads[0].reject(Error('gone'));await p;assert.equal(f.toasts.length,0)});
 await test('Latest translation target wins out of order',async()=>{let f=setup(),p=f.eval('refreshTranslateTarget()'),q=f.eval('refreshTranslateTarget()');f.targets[1].resolve({to:'de',name:'German'});await q;f.targets[0].resolve({to:'fr',name:'French'});await p;assert.equal(f.eval('trTarget.to'),'de')});
 await test('Late translation completion after stop does not show active',()=>{let f=setup();f.ctx.onTranslateMessage(f.a.view,'translate-state',{state:'done'});assert.equal(f.a.translated,'')});
 await test('Active translation completion stays on original tab',()=>{let f=setup();f.a.translated='working';f.ctx.active=f.b;f.ctx.onTranslateMessage(f.a.view,'translate-state',{state:'done'});assert.equal(f.a.translated,'done');assert.equal(f.b.translated,'')});
 await test('Ordinary page question completes once and next one opens',()=>{let f=setup();f.ctx.receive({id:'a',kind:'talk',wcId:1});f.ctx.receive({id:'b',kind:'again',wcId:2});f.callbacks[0](true);f.flush();f.callbacks[1](true);assert.deepEqual(f.answers,[['a',true],['b',true]])});
 await test('Closed queued tab question dismissed without opening a new dialog',()=>{let f=setup();f.ctx.receive({id:'a',kind:'talk',wcId:1});f.ctx.receive({id:'b',kind:'again',wcId:2});f.b.view.isConnected=false;f.ctx.tabs=[f.a];f.callbacks[0](true);f.flush();assert.deepEqual(f.answers,[['a',true],['b',null]]);assert.equal(f.callbacks.length,1)});
 await test('Navigation dismisses stale page question',()=>{let f=setup();f.ctx.receive({id:'a',kind:'talk',wcId:1});f.a.view.emit('did-start-navigation',{isMainFrame:true});assert.deepEqual(f.answers,[['a',null]]);assert.equal(f.a.view.count(),0)});
 await test('Subframe navigation leaves current question intact',()=>{let f=setup();f.ctx.receive({id:'a',kind:'talk',wcId:1});f.a.view.emit('did-start-navigation',{isMainFrame:false});f.callbacks[0](true);assert.deepEqual(f.answers,[['a',true]])});
 await test('Dismissed dialog callback cannot dismiss replacement dialog',()=>{let f=setup();f.ctx.receive({id:'a',kind:'talk',wcId:1});f.ctx.receive({id:'b',kind:'again',wcId:2});let old=f.callbacks[0];f.ctx.closeModal();f.flush();old(true);f.callbacks[1](true);assert.deepEqual(f.answers,[['a',null],['b',true]])});
 await test('A site in the sidebar can ask, and an address that changes in place keeps the question',()=>{let f=setup(),v=Object.assign(Object.create(Object.getPrototypeOf(f.a.view)),{id:9,url:'https://chat.test/',isConnected:true,events:new Map()});f.ctx.panelViews.set('x',v);f.ctx.receive({id:'p',kind:'again',wcId:9});v.emit('did-start-navigation',{isMainFrame:true,isInPlace:true});f.callbacks[0](true);assert.deepEqual(f.answers,[['p',true]])});
 await test('Mode change does not carry old question response',()=>{let f=setup();f.ctx.receive({id:'a',kind:'talk',wcId:1});f.ctx.mode='decoy';f.callbacks[0](true);assert.deepEqual(f.answers,[['a',null]])});
 console.log(passed+'/'+(passed+failed)+' source model checks passed; no native results claimed.');process.exitCode=failed?1:0;
})().catch(e=>{console.error(e);process.exitCode=1});
