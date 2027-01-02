// Source-level fixture: node test/control-rows.js [source root] [--baseline]
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.argv[2]&&process.argv[2]!=='--baseline'?path.resolve(process.argv[2]):path.resolve(__dirname,'..');
const baseline=process.argv.includes('--baseline');
const src=fs.readFileSync(path.join(root,'ui-control.js'),'utf8');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b));
let created=0, moves=0, refreshed, sleeps=0, cleanCalls=0, stats, resolveStats;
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
 gauge:()=>({node:el('div'),v:el('div'),u:el('div'),set(){}}),limiter:()=>el('div'),
 clearRecentlyClosed(){},clearFinishedDownloads(){},history:[1],keepHistorySoon(){},safeUrl:()=> 'https://example.test/',knownTabUrl:()=> 'https://example.test/',
 sleepTab(){sleeps++;return true;},closeTab(){},window:{sultan:{controlStats:()=>resolveStats?new Promise(r=>resolveStats=r):Promise.resolve(stats),cleanerRun:async()=>{cleanCalls++;return false;}}},
 setInterval:(fn,period)=>{if(period===1500)refreshed=fn;return 0;},clearInterval(){},
});
vm.runInContext(slice('const fmtMB','document.getElementById(\'btn-control\')')+
slice('const inSplit','// Tab sleep: after')+slice('async function ramCheck','setInterval(controlCheckOnce(ramCheck)')+slice('let cpuOver = 0','setInterval(controlCheckOnce(cpuCheck)')+
'\nthis.draw=renderControl;this.ram=ramCheck;this.cpu=cpuCheck;this.candidate=()=>sleepOrder(0)[0];this.cleanup=()=>panelCleanup();',c);
const turn=()=>new Promise(r=>setImmediate(r));
const find=(n,p)=>p(n)?n:n.children.map(x=>find(x,p)).find(Boolean);
(async()=>{
 c.draw(body);await turn();
 const list=find(body,n=>n.children.some(ch=>ch.className?.startsWith('ctl-tab')));
 assert.equal(list.children.length,100);
 const first=list.children[0],button=first.children[2];button.focus();body.scrollTop=123;
 const before=created,moved=moves;await refreshed();
 const unchanged={created:created-before,moves:moves-moved};
 if(!baseline){assert.equal(unchanged.created,0);assert.equal(unchanged.moves,0);assert.ok(list.children[0]===first);assert.ok(doc.activeElement===button);assert.equal(body.scrollTop,123);}
 const beforeChange=created;stats.tabs[0].cpu=300;await refreshed();
 assert.equal(list.children[0].children[0].children[0].textContent,'● Tab 0');
 if(!baseline){assert.equal(created-beforeChange,0);assert.ok(doc.activeElement===button);assert.equal(list.children[0].children[1].disabled,true);}
 const clean=find(body,n=>n.textContent==='Clean');
 const historyBox=find(body,n=>n.dataset.clean==='history');historyBox.checked=true;
 await clean.listeners.click();
 if(!baseline)assert.equal(c.history.length,1,'refused Cleaner does not report success or clear local history');
 assert.equal(cleanCalls,1);
 if(!baseline)assert.equal(c.candidate().id,2,'visible split peer not selected');
 settings.ramLimitMB=1024;resolveStats=true;
 const pending=c.ram();settings.ramLimitMB=0;resolveStats(stats);resolveStats=null;await pending;
 if(!baseline)assert.equal(sleeps,0,'limiter must honor switch-off during IPC');
 stats.cpu=400;settings.cpuLimit=25;
 await c.cpu(); // first high sample
 const beforeCpu=sleeps;resolveStats=true;
 const pendingCpu=c.cpu();settings.cpuLimit=0;resolveStats(stats);resolveStats=null;await pendingCpu;
 if(!baseline)assert.equal(sleeps,beforeCpu,'CPU limiter honors switch-off after first high sample');
 const beforeLate=created;resolveStats=true;const late=refreshed();c.cleanup();resolveStats(stats);resolveStats=null;await late;
 if(!baseline)assert.equal(created,beforeLate,'closed panel ignores late data');
 console.log(JSON.stringify({unchanged,lateAllocations:created-beforeLate,sleeps}));
 console.log('PASS control hot-tab source fixture, Cleaner and limiter state');
})().catch(err=>{console.error(err);process.exitCode=1;});
