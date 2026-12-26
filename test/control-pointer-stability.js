// Source-level fixture: node test/control-rows.js [source root] [--baseline]
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.argv[2]&&process.argv[2]!=='--baseline'?path.resolve(process.argv[2]):path.resolve(__dirname,'..');
const baseline=process.argv.includes('--baseline');
const src=fs.readFileSync(path.join(root,'ui-control.js'),'utf8');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b));
let created=0, moves=0, refreshed, sleeps=0, cleanCalls=0, stats, resolveStats;const closed=[];
const doc={activeElement:null};
class Node {
 constructor(tag,props={},...children) {
   this.tag=tag;this.children=[];this.dataset={};this.textContent='';this.disabled=false;this.scrollTop=0;this.listeners={};
   Object.assign(this,props);const set=new Set((this.className||'').split(' '));
   this.classList={contains:k=>set.has(k),toggle:(k,on)=>on?set.add(k):set.delete(k)};
   this.append(...children);created++;
 }
 get isConnected(){return this===doc.body||!!this.parent?.isConnected;}
 contains(n){return n===this||this.children.some(c=>c.contains(n));}
 remove(){if(!this.parent)return;let a=this.parent.children;a.splice(a.indexOf(this),1);this.parent=null;if(this.contains(doc.activeElement))doc.activeElement=doc.body;}
 append(...nodes){for(const n of nodes){n.remove();this.children.push(n);n.parent=this;}}
 replaceChildren(...nodes){for(const n of this.children.slice())n.remove();this.append(...nodes);}
 insertBefore(n,b){n.remove();const i=b?this.children.indexOf(b):this.children.length;this.children.splice(i,0,n);n.parent=this;moves++;}
 addEventListener(k,f){this.listeners[k]=f;} setAttribute(){}
 focus(){doc.activeElement=this;}
}
const el=(tag,props,...children)=>new Node(tag,props,...children);
doc.body=el('body');const body=el('div');doc.body.append(body);
doc.getElementById=()=>el('button');
const tabs=Array.from({length:100},(_,id)=>({id,title:'Tab '+id,lastActive:id,sleeping:false,view:{getWebContentsId:()=>id,isCurrentlyAudible:()=>false}}));
stats={cpu:90,cores:4,memMB:2048,totalMemMB:8192,tabs:tabs.map(t=>({id:t.id,cpu:t.id,memMB:100}))};
const settings={ramLimitMB:0,cpuLimit:0};
const c=vm.createContext({el,document:doc,tabs,panelCleanup:null,activeId:0,splitPair:[0,1],settings,T:x=>x,sound(){},toast(){},
 fmtMB:x=>x+' MB',cleanerSection:()=>el('div'),gauge:()=>({node:el('div'),v:el('div'),u:el('div'),set(){}}),limiter:()=>el('div'),
 clearRecentlyClosed(){},clearFinishedDownloads(){},history:[1],keepHistorySoon(){},safeUrl:()=> 'https://example.test/',
 sleepTab(){sleeps++;return true;},closeTab(id){closed.push(id)},window:{sultan:{controlStats:()=>resolveStats?new Promise(r=>resolveStats=r):Promise.resolve(stats),cleanerRun:async()=>{cleanCalls++;return false;}}},
 setInterval:(fn,period)=>{if(period===1500)refreshed=fn;return 0;},clearInterval(){},
});
vm.runInContext(slice('let controlStatsPending','document.getElementById(\'btn-control\')')+'\nthis.draw=renderControl;this.cleanup=()=>panelCleanup();',c);
const turn=()=>new Promise(r=>setImmediate(r));
const find=(n,p)=>p(n)?n:n.children.map(x=>find(x,p)).find(Boolean);
(async()=>{
 c.draw(body);await turn();
 const list=find(body,n=>n.children.some(ch=>ch.className?.startsWith('ctl-tab')));
 assert.equal(list.children.length,100);
 const original=list.children.slice(),target=original[2],button=target.children[2];
 list.listeners.pointerenter?.();
 stats.tabs[0].cpu=300;await refreshed();
 assert.ok(list.children.every((row,i)=>row===original[i]),'changing sample must not move any existing row under pointer');
 const gone=tabs.find(t=>t.id===99);tabs.splice(tabs.indexOf(gone),1);await refreshed();
 assert.equal(list.children.length,100,'external close retains disabled placeholder while pointer inside');
 assert.equal(original[0].children[2].disabled,true);
 original[0].children[2].listeners.click();assert.deepEqual(closed,[],'stale close button cannot close a different tab');
 button.listeners.click();assert.deepEqual(closed,[97],'original target closes exact tab');
 await turn(); // the click above started a refresh of its own
 tabs.push({id:100,title:'New tab',view:{getWebContentsId:()=>100}});
 stats.tabs.push({id:100,cpu:999,memMB:100});await refreshed();
 assert.equal(list.children[2],target,'new hot tab does not displace target');
 assert.equal(list.children.length,101);
 list.listeners.pointerleave?.();await turn();
 assert.equal(list.children.length,100);
 assert.equal(list.children[0].children[0].children[0].textContent,'New tab');
 assert(!original[0].isConnected);
 const before=created;c.cleanup();await refreshed();assert.equal(created,before);
 console.log('PASS stable 100 row pointer samples, external close, stale target, new tab, re-ranking after exit and disposal');
})().catch(err=>{console.error(err);process.exitCode=1;});
