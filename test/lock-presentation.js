'use strict';
const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const dir=process.argv[2]||path.join(__dirname,'..');
const source=fs.readFileSync(path.join(dir,'lock.js'),'utf8'), html=fs.readFileSync(path.join(dir,'lock.html'),'utf8');
let count=0; const check=(v,m)=>{assert.ok(v,m);count++;};
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};}
async function fixture(initial={hasPassword:true,recovery:true,remaining:1}) {
 const nodes={}, mainCalls=[], classes=new Set(), listeners={};let focus=null, next=deferred();
 function el(id){const e={id,hidden:false,disabled:false,readOnly:false,type:'password',textContent:'',value:'',dataset:{},attrs:{},events:{},classList:{add(){},remove(){},toggle(){}},addEventListener(k,f){(this.events[k]??=[]).push(f)},setAttribute(k,v){this.attrs[k]=v},before(a){a.next=this.id},select(){this.selected=true},focus(){focus=this},querySelector(sel){return nodes[id+sel]??=el(id+sel)},replaceChildren(...args){this.textContent=args.map(a=>typeof a==='string'?a:' ').join('')}};return e;}
 const ids=['pw','pw2','go','subtitle','error','warn','forgot','recover','rkey','rpw','rpw2','rgo','back','caps','strength','warn-live','caps-live','strength-live','operation-status','pw2-wrap'];for(const id of ids)nodes[id]=el(id);
 for(const field of ['pw','pw2','rpw','rpw2']) nodes[field].parentElement=el(field+'wrap');
 const book={authState:async()=>initial,setupPassword:(...a)=>{mainCalls.push(['setup',...a]);return next.promise},verifyPassword:(...a)=>{mainCalls.push(['verify',...a]);return next.promise},recoverPassword:(...a)=>{mainCalls.push(['recover',...a]);return next.promise}};
 const doc={documentElement:{dataset:{}},body:{classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),toggle:(k,on)=>on?classes.add(k):classes.delete(k)}},getElementById:id=>nodes[id],createElement:id=>el(id),querySelector:()=>el('card'),get activeElement(){return focus},addEventListener(k,f){(listeners[k]??=[]).push(f)}};
 const w={sultan:book,addEventListener(){}};
 const ctx=vm.createContext({document:doc,window:w,T:x=>x,SultanTheme:{traceLook:()=>false},SultanGlow:{lively:()=>false},localStorage:{getItem:()=>null},matchMedia:()=>({addEventListener(){}})});
 vm.runInContext(source,ctx);await Promise.resolve();await Promise.resolve();
 const invoke=s=>vm.runInContext(s,ctx); const click=id=>nodes[id].events.click.forEach(fn=>fn({preventDefault(){}}));
 return {nodes,mainCalls,invoke,click,classes,deferred:()=>next,renew:()=>{next=deferred()},listeners};
}
(async()=>{
const f=await fixture(); const {nodes:n,invoke,mainCalls:c}=f;
check(n.warn.textContent.startsWith('Last attempt.')&&!n.warn.hidden,'authoritative last warning visible');
check(n.caps.next==='go'&&n.back.hidden&&!n.forgot.hidden,'unlock layout');
n.pw.value='synthetic-only';let pending=invoke('submit()');
check(n['operation-status'].textContent==='Loading…'&&n.go.disabled&&n.rgo.disabled&&n.pw.readOnly,'slow operation status and controls');
check(f.classes.has('opening')&&n.forgot.attrs['aria-disabled']==='true','busy styling and navigation');
await invoke('submit()');f.click('forgot');check(c.length===1&&n.recover.hidden,'duplicate submit and mode change blocked');
f.deferred().resolve({ok:false,error:'Wrong password.',remaining:1});await pending;
check(n.error.textContent==='Wrong password.'&&n.warn.textContent.startsWith('Last attempt.'),'failure error and count retained');
check(!n.go.disabled&&!n.pw.readOnly&&n['operation-status'].textContent==='','failure restores input');
f.click('forgot');check(!n.recover.hidden&&!n.back.hidden&&n.forgot.hidden&&n.caps.next==='rgo','recovery layout and Caps Lock placement');
n.rpw.focus();f.listeners.keydown.forEach(fn=>fn({getModifierState:()=>true}));check(!n.caps.hidden&&n['caps-live'].textContent==='Caps Lock is on','Caps Lock announced in recovery');
n.rkey.value='fixture-key';n.rpw.value=n.rpw2.value='synthetic-new';f.renew();pending=invoke('recover()');
check(n['operation-status'].textContent==='Loading…'&&n.rkey.readOnly&&n.rgo.disabled,'recovery pending status');
f.click('back');check(!n.recover.hidden,'back blocked while recovery pending');
f.deferred().resolve({ok:false,error:'format invalid'});await pending;
check(n.warn.textContent.startsWith('Last attempt.')&&!n.warn.hidden,'format error does not clear authoritative warning');
check(n.error.textContent==='format invalid'&&!n.rgo.disabled,'format error visible and recover can retry');
f.renew();pending=invoke('recover()');f.deferred().reject(new Error('synthetic IPC failure'));await pending;
check(n.error.textContent==='Try again'&&!n.rgo.disabled&&n['operation-status'].textContent==='','IPC rejection restores actionable state');
f.click('back');check(n.recover.hidden&&n.back.hidden&&n.caps.next==='go','back restores layout');
f.renew();pending=invoke('submit()');f.deferred().resolve({ok:true});await pending;
check(n['operation-status'].textContent==='Opening…'&&n.subtitle.hidden&&n.go.disabled&&n.pw.readOnly,'success keeps visible pending status until window closes');
let before=c.length;await invoke('submit()');check(c.length===before,'success does not duplicate request');
const s=await fixture({hasPassword:false,recovery:false,remaining:null});s.nodes.pw.value='a';s.nodes.pw2.value='b';await s.invoke('submit()');check(s.mainCalls.length===0&&s.nodes.error.textContent.includes('match'),'mismatched setup remains local');
const w=await fixture();w.nodes.pw.value='synthetic';pending=w.invoke('submit()');w.deferred().resolve({ok:false,wiped:true,error:'Reset'});await pending;
check(w.nodes.go.textContent==='Create password'&&w.nodes.error.textContent==='Reset'&&w.nodes.forgot.hidden&&!w.nodes.go.disabled,'main-reported reset shows setup; no local wipe');
const r=await fixture();r.click('forgot');r.nodes.rkey.value='fake-key';r.nodes.rpw.value=r.nodes.rpw2.value='synthetic-new';pending=r.invoke('recover()');r.deferred().resolve({ok:true});await pending;
check(r.nodes['operation-status'].textContent==='Password changed. Opening…'&&r.nodes.rgo.disabled&&r.nodes.subtitle.hidden,'recovery success remains busy');
before=r.mainCalls.length;await r.invoke('recover()');check(r.mainCalls.length===before,'recovery success does not duplicate request');
const no=await fixture({hasPassword:true,recovery:false,remaining:null});check(no.nodes.warn.hidden&&no.nodes.forgot.hidden,'no warning or recovery link if unavailable');
const refused=await fixture();refused.nodes.pw.value='synthetic';pending=refused.invoke('submit()');refused.deferred().resolve({ok:false,error:'Other failure',remaining:null});await pending;check(refused.nodes.warn.hidden,'authoritative null removes warning');
check(html.indexOf('id="warn"')<html.indexOf('id="pw"')&&html.indexOf('id="error"')>html.indexOf('id="rgo"'),'warning precedes choices and error follows both forms');
check(/id="operation-status" role="status" aria-atomic="true"/.test(html),'persistent live progress region');
check(html.includes('#error:empty, #operation-status:empty'),'empty status does not reserve blank space');
console.log(`PASS ${count} executed renderer model checks; no real authentication, wipe, layout rendering or Windows claim`);
})().catch(err=>{console.error(err);process.exitCode=1;});
