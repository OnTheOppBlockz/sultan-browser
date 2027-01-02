// Source-level benchmark: actual renderer functions in DOM stand-ins.
// node --expose-gc test/panel-open-model.js [samples=9]
// Measures first row available after the synchronous build (or mock IPC for logins).
// Not native paint, layout, IPC, or hardware latency. Fresh fixture per sample.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..'),n=Number(process.argv[2]||9);
const specs=[['History',5000,'history-ui.js','drawHistory(drawerBody)','.hist'],['Favorites',5000,'bookmarks-ui.js','SultanBookmarks.manager(drawerBody)','.fav'],['Downloads',500,'downloads-ui.js','drawDownloads(drawerBody)','.dl'],['Logins',1000,'ui-logins.js','renderLogins(drawerBody)','.login-row'],['Watch later',500,'ui-panels.js','renderLater(drawerBody)','.later'],['Tab search',100,'ui-tabs.js','openTabSearch()','.ts-row']];
const sources=Object.fromEntries(specs.map(([, ,file])=>[file,fs.readFileSync(path.join(root,file),'utf8')]));
const between=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i);return s.slice(i,j)};
sources['ui-panels.js']=between(sources['ui-panels.js'],'const listQuery =','/* ====================== favorites')+'\n'+between(sources['ui-panels.js'],'const dayWords =','document.getElementById(\'btn-later\')');
sources['ui-tabs.js']=between(sources['ui-tabs.js'],'const tabSearch =','document.getElementById(\'btn-tabsearch\').addEventListener');
function fixture(name,count){
 let created=0, doc={};
 class Node {
  constructor(tag,props={},...children){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.listeners={};this.classList={add(){},remove(){},toggle(){}};this.style={};this.value='';Object.assign(this,props);this.append(...children);created++}
  get firstElementChild(){return this.children[0]||null} get firstChild(){return this.children[0]||null} get lastChild(){return this.children.at(-1)}
  get nextElementSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1]||null}
  get selectedOptions(){return [this.children.find(o=>o.value===this.value)||this.children[0]]}
  get isConnected(){return this===doc.body||!!this.parent?.isConnected}
  contains(n){for(let x=n;x;x=x.parent)if(x===this)return true;return false}
  focus(){doc.activeElement=this} scrollIntoView(){} add(n){this.append(n)}
  remove(){if(!this.parent)return;const p=this.parent,i=p.children.indexOf(this);if(i>=0)p.children.splice(i,1);this.parent=null}
  append(...nodes){for(const n of nodes){if(!(n instanceof Node))continue;if(n.tag==='fragment'){const children=n.children;n.children=[];for(const c of children){c.parent=null;this.append(c)}continue}if(n.parent)n.remove();n.parent=this;this.children.push(n);if(this.tag==='select'&&this.children.length===1)this.value=n.value}}
  insertBefore(n,b){if(!b)return this.append(n);if(n===b)return;n.remove();let i=this.children.indexOf(b);assert(i>=0);this.children.splice(i,0,n);n.parent=this}
  replaceChildren(...nodes){for(const n of this.children)n.parent=null;this.children=[];this.append(...nodes)}
  matches(q){if(q.startsWith('.'))return(this.className||'').split(' ').includes(q.slice(1));if(q==='input[type=search]')return this.tag==='input'&&this.type==='search';if(q==='[aria-selected=true]')return this.attrs['aria-selected']==='true';if(q.startsWith('[data-')){const a=q.match(/^\[data-([\w-]+)(?:="([^"]+)")?\]$/);return a&&(a[2]===undefined?a[1] in this.dataset:this.dataset[a[1]]===a[2])}return this.tag===q}
  querySelectorAll(q){const out=[];const walk=n=>{for(const c of n.children){if(c.matches(q))out.push(c);walk(c)}};walk(this);return out}
  querySelector(q){return this.querySelectorAll(q)[0]||null}
  closest(q){return this.matches(q)?this:this.parent?.closest(q)||null}
  setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]} getAttribute(k){return this.attrs[k]??null}
  addEventListener(k,f){this.listeners[k]=f}
 }
 const el=(...args)=>new Node(...args),ids=new Map();
 doc.body=el('body');doc.activeElement=doc.body;doc.createDocumentFragment=()=>el('fragment');doc.createElementNS=(_,tag)=>el(tag);doc.querySelector=()=>null;
 doc.getElementById=id=>{if(!ids.has(id)){const node=el('div',{id});doc.body.append(node);ids.set(id,node)}return ids.get(id)};
 const body=el('main');doc.body.append(body);
 const records=Array.from({length:count},(_,i)=>({title:'Entry '+i,url:'https://example.test/'+i,at:1700000000000-i*60000,added:1700000000000-i*60000}));
 const history=name==='History'?records:[],favorites=name==='Favorites'?records:[],watchLater=name==='Watch later'?records:[],tabs=name==='Tab search'?records.map((r,i)=>({...r,id:i,lastActive:i})):[],logins=name==='Logins'?records.map((r,i)=>({origin:'https://site'+i+'.test',username:'demo-'+i,updated:1})):[],downloadsList=new Map(name==='Downloads'?records.map((r,i)=>[i,{id:i,name:'File '+i+'.pdf',filename:'File '+i+'.pdf',state:'completed',started:r.at,received:100,total:100,path:'/dummy',check:'clean'}]):[]);
 const c=vm.createContext({document:doc,el,T:x=>x,mode:'real',SULTAN_LANG:'en-US',settings:{keepHistory:true},history,favorites,watchLater,tabs,closedTabs:[],activeId:0,tabUrl:t=>t.url,knownTabUrl:t=>t.url,inWs:()=>true,overflowBtn:el('button'),hidePreview(){},closePanel(){},closeQuick(){},drawer:el('aside'),drawerBody:body,panelName:name.toLowerCase(),panelCleanup:null,historyBounds:()=>[-Infinity,Infinity],historyDeletion:null,historyTimer:null,clearTimeout,historyKeep(){},downloadsList,letterTile:()=>el('span'),bindSavedLink(){},panelEmpty:()=>el('div'),current:()=>null,enableListDrag(){},togglePanel(){},toast(){},Option:class extends Node{constructor(text,value){super('option',{textContent:text,value})}},MutationObserver:class{observe(){}disconnect(){}},URL,window:{sultan:{bookmarkSources:async()=>[],loginsList:async()=>logins.slice()}}});
 if(name==='Tab search'){const tab=doc.getElementById('tabsearch');tab.append(doc.getElementById('tabsearch-input'),doc.getElementById('tabsearch-list'));}
 return {c,doc,body,nodes:()=>created};
}
(async()=>{
 const results={};
 for(const [name,count,file,call,selector] of specs){
  const samples=[],allocations=[];
  for(let i=0;i<n+1;i++){
   global.gc?.();const f=fixture(name,count);
   vm.runInContext(sources[file],f.c);
   const start=f.nodes(), t=performance.now();
   await vm.runInContext(call,f.c);
   const ms=performance.now()-t;
   const rows=(name==='Tab search'?f.doc.body:f.body).querySelectorAll(selector);
   assert.equal(rows.length,count,name+' row count');
   if(i){samples.push(ms);allocations.push(f.nodes()-start)}
   if(name==='History' && i===n){
    const labels=f.body.querySelectorAll('.hist-day').map(node=>node.firstChild.textContent);
    const fmt=new Intl.DateTimeFormat('en-US',{dateStyle:'full'});
    assert.deepEqual(labels,[...new Set(f.c.history.map(h=>fmt.format(h.at)))]);
    const filter=f.body.querySelector('input[type=search]');
    f.c.history[0].url='https://example.test/unique%20phrase';
    filter.value='unique phrase';filter.oninput();
    assert.equal(f.body.querySelectorAll('.hist').length,1,'decoded path query');
    filter.value='';filter.oninput();assert.equal(f.body.querySelectorAll('.hist').length,count);
   }
  }
  samples.sort((a,b)=>a-b);
  results[name]={rows:count,medianMs:+samples[Math.floor(samples.length/2)].toFixed(2),p90Ms:+samples[Math.min(samples.length-1,Math.floor(samples.length*.9))].toFixed(2),nodes:allocations[0]};
 }
 console.log(JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
