'use strict';
// Actual renderer source with DOM stand-ins; not native layout/OS memory.
// node --expose-gc test/long-panels-5000.js [cycles=200]
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'..'),cycles=Number(process.argv[2]||200),N=5000;
const doc={};
class Node {
 constructor(tag,props={},...children){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.listeners={};this.classList={add(){},remove(){},toggle(){}};this.style={};this.value='';this.scrollTop=0;Object.assign(this,props);this.append(...children)}
 get firstElementChild(){return this.children[0]||null}
 get nextElementSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1]||null}
 get selectedOptions(){return [this.children.find(o=>o.value===this.value)||this.children[0]]}
 get isConnected(){return this===doc.body||!!this.parent?.isConnected}
 contains(n){for(let x=n;x;x=x.parent)if(x===this)return true;return false}
 focus(){if(this.isConnected)doc.activeElement=this}
 remove(){if(!this.parent)return;let p=this.parent,i=p.children.indexOf(this);if(i>=0)p.children.splice(i,1);this.parent=null}
 append(...nodes){for(const n of nodes){if(!(n instanceof Node))continue;if(n.tag==='fragment'){const children=n.children;n.children=[];for(const c of children){c.parent=null;this.append(c)}continue}if(n.parent)n.remove();n.parent=this;this.children.push(n);if(this.tag==='select'&&this.children.length===1)this.value=n.value}}
 insertBefore(n,b){if(!b)return this.append(n);if(n===b)return;n.remove();let i=this.children.indexOf(b);assert(i>=0);this.children.splice(i,0,n);n.parent=this}
 replaceChildren(...nodes){for(const n of this.children)n.parent=null;this.children=[];this.append(...nodes)}
 matches(q){if(q.startsWith('.'))return(this.className||'').split(' ').includes(q.slice(1));if(q==='input[type=search]')return this.tag==='input'&&this.type==='search';if(q.startsWith('[data-')){const a=q.match(/^\[data-([\w-]+)(?:="([^"]+)")?\]$/);return a&&(a[2]===undefined?a[1] in this.dataset:this.dataset[a[1]]===a[2])}return this.tag===q}
 querySelectorAll(q){const out=[];const walk=n=>{for(const c of n.children){if(c.matches(q))out.push(c);walk(c)}};walk(this);return out}
 querySelector(q){return this.querySelectorAll(q)[0]||null}
 closest(q){return this.matches(q)?this:this.parent?.closest(q)||null}
 setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]}
 addEventListener(k,f){this.listeners[k]=f} click(){return this.onclick?.()??this.listeners.click?.()}
}
doc.body=new Node('body');doc.activeElement=doc.body;doc.createDocumentFragment=()=>new Node('fragment');
const el=(...args)=>new Node(...args),at=1700000000000;
const history=Array.from({length:N},(_,i)=>({at:at-i*60000,title:'Visit '+i,url:'https://example.test/'+i}));
const downloadsList=new Map(Array.from({length:N},(_,i)=>[i,{id:i,name:'File '+i+'.pdf',filename:'File '+i+'.pdf',state:'completed',started:at-i*60000,received:100,total:100,path:'/dummy',check:'clean'}]));
let resolveSave,resolveAction;
const ctx={document:doc,Intl,SULTAN_LANG:'en-US',mode:'real',settings:{keepHistory:true},history,historyTimer:null,historyDeletion:null,clearTimeout,historyBounds:()=>[-Infinity,Infinity],keepHistorySoon(){},drawer:el('aside'),panelName:'',panelCleanup:null,drawerBody:null,downloadsList,el,T:x=>x,letterTile:()=>el('span'),bindSavedLink(){},panelEmpty:()=>el('div'),toast(){},refreshBadge(){},forgetFinishedDownload:async id=>{await new Promise(r=>resolveAction=r);downloadsList.delete(id);return true},window:{sultan:{historyKeep:()=>new Promise(r=>resolveSave=r),downloadAction:async()=>true}}};
for(const name of ['history-ui.js','downloads-ui.js'])vm.runInNewContext(fs.readFileSync(path.join(root,name),'utf8').replace(/\r\n/g,'\n'),ctx);
ctx.renderDownloads=()=>ctx.drawDownloads(ctx.drawerBody);ctx.panelRedraw=ctx.renderDownloads;
function open(name){const body=el('main');doc.body.append(body);ctx.drawerBody=body;ctx.panelName=name;if(name==='history')ctx.drawHistory(body);else ctx.drawDownloads(body);return body}
function close(body){ctx.panelCleanup?.();ctx.panelCleanup=null;body.remove();ctx.drawerBody=el('main');ctx.panelName='';doc.activeElement=doc.body}
const heap=()=>{global.gc?.();return +(process.memoryUsage().heapUsed/1024/1024).toFixed(2)};
const samples={history:[],downloads:[]};
(async()=>{
 let failures=0;const check=(label,fn)=>{try{fn();console.log('PASS '+label)}catch(e){failures++;console.log('FAIL '+label+': '+e.message)}};
 const h=open('history'),list=h.querySelector('.history-list'),visit=list.querySelector('.hist');visit.children.at(-1).click();
 const confirm=h.querySelector('.history-question').children.at(-1);const deleting=confirm.click();close(h);
 check('history pending deletion: detached list rows',()=>assert.equal(list.children.length,0));
 resolveSave(true);await deleting;assert.equal(history.length,N-1);history.push({at,title:'Visit restored',url:'https://example.test/restored'});
 const d=open('downloads'),dl=d.querySelector('.download-list'),row=dl.querySelector('.dl'),id=Number(row.dataset.download);
 const forgetting=row.querySelector('[data-action="forget"]').click();close(d);
 check('download pending forget: detached list rows',()=>assert.equal(dl.children.length,0));
 resolveAction();await forgetting;assert.equal(downloadsList.has(id),false);downloadsList.set(id,{id,name:'File restored.pdf',state:'completed',started:at,received:100,total:100,path:'/dummy',check:'clean'});
 // Avoid retained variables becoming benchmark roots: both old lists must be empty after candidate cleanup.
 console.log('heap start MB',heap());
 for(let i=0;i<cycles;i++){
  for(const name of ['history','downloads']){
   const start=performance.now(),body=open(name),search=body.querySelector('input[type=search]');
   search.value=name==='history'?'Visit 123':'File 123';if(name==='history')search.oninput();else search.listeners.input();
   const rows=body.querySelectorAll(name==='history'?'.hist':'.dl');assert(rows.length>0&&rows.length<30);
   close(body);samples[name].push(performance.now()-start);
  }
  if((i+1)%50===0)console.log('cycles',i+1,'heap MB',heap());
 }
 for(const [name,values] of Object.entries(samples)){values.sort((a,b)=>a-b);console.log(name,'median ms',values[Math.floor(values.length/2)].toFixed(2),'p90 ms',values[Math.floor(values.length*.9)].toFixed(2),'max ms',values.at(-1).toFixed(2))}
 console.log('heap end MB',heap(),'cycles per panel',cycles,'assertion failures',failures);
 if(failures)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
