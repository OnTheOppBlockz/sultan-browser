// Source-level regression: node test/control-polling.js [directory containing source files]
// Controlled promises and timers; does not measure native CPU or memory.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=process.argv[2]||path.resolve(__dirname,'..');
const read=n=>fs.readFileSync(path.join(root,n),'utf8');
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve()};
const timerFixture=()=>{let id=0;const timers=new Map();return {timers,setTimeout:fn=>{timers.set(++id,fn);return id},clearTimeout:id=>timers.delete(id),setInterval:fn=>{timers.set(++id,fn);return id},clearInterval:id=>timers.delete(id)}};
const node=()=>({replaceChildren(){},append(){},addEventListener(){},isConnected:true});
(async()=>{
 const control=read('ui-control.js'),menu=read('ui-menu.js');
 let count=0;const failures=[];const check=(label,actual,expected)=>{count++;console.log(label+': '+actual+' (expected '+expected+')');if(actual!==expected)failures.push(label)};
 const timer=timerFixture(),resolvers=[];let calls=0;
 const ctx={...timer,window:{sultan:{controlStats(){calls++;return new Promise(r=>resolvers.push(r))}}},gauge:()=>({node:node()}),el:node,limiter:node,cleanerSection:node,panelCleanup:null};
 // Include the single-flight helper when present, as well as the actual drawer.
 const start=control.includes('let controlStatsPending')?'let controlStatsPending':'function renderControl';
 vm.runInNewContext(control.slice(control.indexOf(start),control.indexOf("document.getElementById('btn-control')")),ctx);
 ctx.renderControl(node());await flush();const tick1=[...timer.timers.values()][0];if(tick1){tick1();tick1()}await flush();check('one slow sample in open drawer',calls,1);
 ctx.panelCleanup();check('closed drawer live intervals',timer.timers.size,0);
 ctx.renderControl(node());await flush();check('reopen while previous sample pending: physical requests',calls,1);
 for(const resolve of resolvers.splice(0))resolve(null);await flush();
 const tick2=[...timer.timers.values()][0];if(tick2)tick2();await flush();
 check('new sample after answer',calls,2);ctx.panelCleanup();for(const resolve of resolvers.splice(0))resolve(null);await flush();check('no timer after closing during request',timer.timers.size,0);
 if (ctx.controlCheckOnce) {
   let checks=0, finish;
   const guarded=ctx.controlCheckOnce(()=>{checks++;return new Promise((resolve,reject)=>{finish={resolve,reject}})});
   const a=guarded();await guarded();check('slow limiter checks',checks,1);finish.reject(new Error('fixture'));await a;
   const b=guarded();check('limiter retries after rejection',checks,2);finish.resolve();await b;
   const sp=ctx.controlStatsOnce();const sp2=ctx.controlStatsOnce();await flush();
   check('shared sample for simultaneous consumers',sp===sp2,true);
   resolvers.splice(0).forEach(resolve=>resolve(null));await sp;
 }
 const pt=timerFixture();let pings=0,resolvePing;
 const tab={view:{isLoading:()=>false,getURL:()=>'https://example.test',executeJavaScript:()=>{pings++;return new Promise(r=>resolvePing=r)}}};
 const pc={...pt,current:()=>tab,tabs:[tab],document:{hidden:false},updateHangBar(){}};
 vm.runInNewContext(menu.slice(menu.indexOf('function pingActiveTab()'),menu.indexOf('setInterval(pingActiveTab')),pc);
 pc.pingActiveTab();await flush();pc.pingActiveTab();await flush();check('slow health probe: physical requests',pings,1);check('pending watchdogs',pt.timers.size,1);
 resolvePing(1);await flush();check('answered watchdogs',pt.timers.size,0);
 pc.pingActiveTab();await flush();check('next health probe',pings,2);
 for(const cb of [...pt.timers.values()])cb();check('hung flag after timeout',tab.hung,true);resolvePing(1);await flush();check('hung flag after reply',tab.hung,false);
 console.log(count+' assertions; '+failures.length+' failed. Synthetic promises and timers only.');
 if(failures.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
