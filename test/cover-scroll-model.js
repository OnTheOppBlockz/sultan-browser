// Test the actual isolated-world helper, with a deliberately minimal DOM model.
// Layout, browser CSS and Electron timing are separately tested by native-covers-326.js.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const source=fs.readFileSync(require('node:path').join(__dirname,'../ad-hiding.js'),'utf8');
const helper=source.slice(source.indexOf('function scrollRepair('),source.indexOf('module.exports ='));
assert(helper.startsWith('function scrollRepair('),'scroll helper missing');
function fixture({locked=true,position=false,hidden=true,dismiss=true,german=false,blocker='',small=false,long=true,count=0,form=false}={}){
 let observer,scans=0,styles=0,fullscreen;
 const mk=(props={})=>{
  const vals=new Map(),e={nodeType:1,isConnected:true,display:'block',position:'static',overflowY:'auto',visibility:'visible',rect:{width:800,height:300},scrollHeight:2400,children:[],...props};
  e.style={getPropertyValue:n=>vals.get(n)?.[0]||'',getPropertyPriority:n=>vals.get(n)?.[1]||'',setProperty(n,v,p){vals.set(n,[v,p])},removeProperty:n=>vals.delete(n)};
  e.getClientRects=()=>e.display==='none'?[]:[e.rect];e.getBoundingClientRect=()=>({left:0,top:0,right:e.rect.width,bottom:e.rect.height,...e.rect});
  e.matches=s=>s.includes('dialog')&&e.modal||s.includes('inert')&&e.inert||false;
  e.querySelector=s=>e.form?{}:null;
  e.querySelectorAll=s=>s==='button,[role=button],a'?e.buttons||[]:e.children;
  e.getAttribute=()=>null;return e;
 };
 const button=mk({textContent:german?'Alle ablehnen':dismiss?'Dismiss':'Continue'});
 const cover=mk({position:'fixed',buttons:[button],form,rect:{width:small?50:800,height:300}}),root=mk(),body=mk({overflowY:locked?'hidden':'auto',position:position?'fixed':'static',scrollHeight:long?2400:600});
 root.scrollHeight=body.scrollHeight;body.children=[cover,button,...Array.from({length:count},()=>mk())];if(blocker)body.children.push(mk({position:['fixed','header','chat'].includes(blocker)?'fixed':blocker==='absolute'?'absolute':'static',modal:blocker==='modal',rect:blocker==='header'?{width:1000,height:48}:blocker==='chat'?{width:60,height:60}:{width:800,height:450}}));
 const head={contains:()=>false};
 const document={documentElement:root,body,head,fullscreenElement:null,querySelectorAll:()=>{scans++;return [cover]},querySelector:()=>null,addEventListener(n,f){fullscreen=f},removeEventListener(){fullscreen=null}};
 const ctx=vm.createContext({document,innerWidth:1000,innerHeight:600,
  getComputedStyle:e=>{styles++;return {display:e.display,position:e.style.getPropertyValue('position')||e.position,overflowY:e.style.getPropertyValue('overflow-y')||e.overflowY,visibility:e.visibility}},
  CSSStyleSheet:class{replaceSync(){this.cssRules=[{selectorText:'#cover',style:{getPropertyValue:()=> 'none'}}]}},
  MutationObserver:class{constructor(f){this.f=f}observe(){observer=this}disconnect(){if(observer===this)observer=null}}});
 vm.runInContext(helper,ctx);const run=(phase,serial=1)=>ctx.scrollRepair(phase,'#cover{display:none!important}',serial);
 const begin=()=>{run('before');if(hidden)cover.display='none';run('after')};
 return {begin,run,root,body,cover,document,mk,changed:()=>body.style.getPropertyValue('overflow-y')==='auto'||body.style.getPropertyValue('position')==='static',mutation:r=>observer?.f(r),fullscreen:()=>fullscreen?.(),counts:()=>({scans,styles}),watch:()=>!!observer};
}
const tests=[
 ['hidden dismissible cover',{},true],['unlocked page',{locked:false},false],['not hidden',{hidden:false},false],['small overlay',{small:true},false],['fixed body',{locked:false,position:true},true],['short page',{long:false},false],['hidden cover with non-dismiss text',{dismiss:false},true],['form',{form:true},false],
 ...['menu','photo','video','checkout','map','game','chat'].map(x=>[x,{blocker:['checkout','chat'].includes(x)?'modal':'fixed'},false]),
 ['fixed header',{blocker:'header'},true],['chat button',{blocker:'chat'},true],['German cookie',{german:true},true],['absolute cover',{blocker:'absolute'},false],['bound',{count:6001},false]
];
for(const [name,opts,want] of tests){const f=fixture(opts);f.begin();assert.equal(f.changed(),want,name);assert.equal(f.watch(),want,name+' observer');if(name==='unlocked page')assert.equal(f.counts().scans,0);console.log('PASS',name)}
for(const [name,r] of [['new dialog',f=>({type:'childList',target:f.body,addedNodes:[f.mk({modal:true})]})],['new fixed cover',f=>({type:'childList',target:f.body,addedNodes:[f.mk({position:'fixed',rect:{width:800,height:450}})]})],['root changed',f=>({type:'attributes',target:f.body})],['too large',f=>({type:'childList',target:f.body,addedNodes:[f.mk({children:Array.from({length:301},()=>f.mk())})]})]]){
 const f=fixture();f.begin();assert(f.changed());f.mutation([r(f)]);assert(!f.changed()&&!f.watch(),name);console.log('PASS',name)
}
{const f=fixture();f.begin();f.mutation([{type:'childList',target:f.body,addedNodes:[f.mk()]}]);assert(f.changed());f.fullscreen();assert(!f.changed());console.log('PASS harmless mutation and fullscreen restoration')}
{const f=fixture();f.begin();f.run('stop',2);assert(f.changed());f.run('stop');assert(!f.changed());console.log('PASS stale token and explicit stop')}
const times=[];let calls;for(let i=0;i<20;i++){const f=fixture({count:5000}),start=performance.now();f.begin();times.push(performance.now()-start);assert(f.changed());calls=f.counts();}times.sort((a,b)=>a-b);console.log(JSON.stringify({model5000MedianMS:times[10],min:times[0],max:times.at(-1),calls,n:20,native:false}));
