'use strict';
// Offline component simulation only; native Electron/cloud provider not run.
// Real sync.js stamp/mergePeers/apply/seal/open, virtual shared folder.
// node test/sync-week-355.js [seed] [runs]
const assert = require('node:assert/strict');
const path = require('node:path');
const sync = require(path.resolve(process.env.SULTAN_CURRENT_SOURCE || path.join(__dirname,'..'), 'sync.js'));
const seed0 = Number(process.argv[2] || 355331) >>> 0;
const runs = Number(process.argv[3] || 1000);
const key = 'SYNTHETIC-TEST-KEY-ONLY-355';
const base = 1800000000000;
const url = n => 'https://fixture-'+n+'.invalid/';
const copy = structuredClone;
function rng(seed) { let a=seed||1; return n => { a^=a<<13; a^=a>>>17; a^=a<<5; return (a>>>0)%n; }; }
const types=['favorites','logins','watchLater','savedTabs'];
function value(t,id,v,at) {
  // Two usernames per synthetic origin test the identity/password association.
  if(t===0) return {url:url(id),title:'favorite-'+id+'-'+v,folderId:''};
  if(t===1) return {origin:url('login-'+Math.floor(id/2)),username:'user-'+id,password:'synthetic-'+id+'-'+v,updated:at};
  if(t===2) return {url:url(id),title:'later-'+id+'-'+v,added:at};
  return {name:'set-'+id,at,tabs:[{url:url('saved-'+id+'-'+v),title:'tab-'+id+'-'+v}]};
}
function identity(t,x) {return t===1?x.username:t===3?x.name:x.url;}
function content(t,x) {return t===0?x.title:t===1?x.password:t===2?x.title:x.tabs[0].url;}
function observed(p) {return types.map((name,t)=>Object.fromEntries(p.lists[name].map(x=>[identity(t,x),content(t,x)]).sort((a,b)=>a[0].localeCompare(b[0]))));}
function make(seed) {
  const r=rng(seed), count=2+r(2), events=[];
  for(let i=0;i<35;i++) {
    const p=r(count), kind=r(9), t=r(6), id=p*10+r(5), v=i+1;
    events.push({p,kind,t,id,v,peer:r(count),pick:r(100),day:Math.floor(i/5)});
  }
  return {count,events};
}
function execute(count,events) {
  const pcs=Array.from({length:count},(_,i)=>({id:i,clock:i===1?86400000:0,locked:false,lists:{favorites:[],logins:[],watchLater:[],savedTabs:[],ownRules:[],ownLists:[]},state:{},folder:new Map(),local:{workspaces:[],pins:[]}}));
  const pending=[], expected=types.map(()=>new Map()), localExpected=pcs.map(()=>({workspaces:[],pins:[]}));
  let tick=base, tornRejected=0, deliveryCount=0; const coverage=Array(9).fill(0), typeCoverage=Array(6).fill(0);
  function publish(p) { const bytes=sync.seal(key,p.state); for(const q of pcs) if(q!==p) pending.push({from:p.id,to:q.id,bytes}); }
  function reconcile(p,force=false) {
    if(p.locked&&!force) return;
    const peers=[];
    for(const [name,bytes] of p.folder) { if(name===String(p.id))continue; try{peers.push(sync.open(key,bytes));}catch{tornRejected++;} }
    const next=sync.stamp(p.state,p.lists,tick+p.clock);
    p.state=sync.mergePeers(next,peers,!Object.keys(p.state).length);
    p.lists=sync.apply(p.state,p.lists);
    publish(p);
  }
  function deliver(e,kind) {
    if(!pending.length)return;
    const d=pending[e.pick%pending.length], q=pcs[d.to];
    if(kind===5) q.folder.set(String(d.from),d.bytes.subarray(0,Math.floor(d.bytes.length/2)));
    else if(kind===6) q.folder.set(d.from+'-cloud conflict',d.bytes);
    else {q.folder.set(String(d.from),d.bytes);if(kind===4)pending.splice(e.pick%pending.length,1);}
    deliveryCount++;
  }
  // Start all machines enrolled, with capability marker; no invented foreign state.
  for(const p of pcs) {p.state=sync.stamp({},p.lists,tick+p.clock);}
  function modifyLocal(p,e) {
    const name=e.t===4?'workspaces':'pins', l=p.local[name], oracle=localExpected[p.id][name], id=e.id;
    const idx=l.findIndex(x=>x.id===id), oi=oracle.findIndex(x=>x.id===id);
    if(e.kind===2){if(idx>=0)l.splice(idx,1);if(oi>=0)oracle.splice(oi,1);}
    else {const v={id,value:e.v}; if(idx<0)l.push(v); else l[idx]=v; if(oi<0)oracle.push(copy(v));else oracle[oi]=copy(v);}
  }
  for(const e of events) {
    tick=base+e.day*86400000+e.v*1000;
    const p=pcs[e.p]; coverage[e.kind]++; if(e.kind<=2&&!p.locked)typeCoverage[e.t]++;
    if(e.kind<=2 && !p.locked) {
      if(e.t>=4){modifyLocal(p,e);continue;}
      const t=e.t, x=value(t,e.id,e.v,tick+p.clock), name=types[t], id=identity(t,x), l=p.lists[name], ix=l.findIndex(y=>identity(t,y)===id);
      // A deleted identity is never re-created: isolate deletion preservation.
      if(e.kind===2){if(ix>=0){l.splice(ix,1);expected[t].set(id,null);}}
      else if(expected[t].get(id)!==null){if(ix>=0)l[ix]=x;else l.push(x);expected[t].set(id,content(t,x));}
    } else if(e.kind===3)reconcile(p);
    else if(e.kind>=4 && e.kind<=6)deliver(e,e.kind);
    else if(e.kind===7 && !p.locked) {
      // Model persisted in-memory state across a lock, except no sync while locked.
      reconcile(p); p.locked=true; p.persisted=copy({lists:p.lists,state:p.state,local:p.local});
      p.lists=null;p.state=null;p.local=null;
    } else if(e.kind===8 && p.locked) {
      Object.assign(p,copy(p.persisted));p.locked=false;delete p.persisted;
    }
  }
  tick+=86400000;
  for(const p of pcs){if(p.locked){Object.assign(p,copy(p.persisted));p.locked=false;delete p.persisted;}reconcile(p);}
  // Deliver all queued snapshots in reverse, including a duplicate conflict copy,
  // then the most recent copy for each sender. Settle with repeated full delivery.
  for(let i=pending.length-1;i>=0;i--){const d=pending[i];pcs[d.to].folder.set(d.from+'-old conflict',d.bytes);}
  for(let round=0;round<4;round++){
    for(const p of pcs)for(const q of pcs)if(q!==p)q.folder.set(String(p.id),sync.seal(key,p.state));
    for(const p of pcs)reconcile(p);
  }
  const truth=expected.map(m=>Object.fromEntries([...m].filter(([,v])=>v!==null).sort((a,b)=>a[0].localeCompare(b[0]))));
  for(const p of pcs){
    assert.deepEqual(p.local,localExpected[p.id],'local-only workspaces/pins');
    assert.deepEqual(observed(p),truth,'identity/content oracle');
  }
  return {tornRejected,deliveryCount,coverage,typeCoverage};
}
function failure(count,evs) { try{execute(count,evs);return null;}catch(e){return e.message.split('\n')[0];} }
function shrink(count,events,msg) {
  let n=2;while(events.length>0){const step=Math.ceil(events.length/n);let changed=false;for(let i=0;i<events.length;i+=step){const next=events.slice(0,i).concat(events.slice(i+step));if(failure(count,next)===msg){events=next;n=Math.max(2,n-1);changed=true;break;}}if(!changed){if(n>=events.length)break;n=Math.min(events.length,n*2);}}
  return events;
}
// Three enrolled PCs; two-hour clock skew, a month disconnected, delayed
// old/conflicted copies and a torn transfer. Compare actual content, not
// merely peer convergence (all three could otherwise lose the same item).
function monthScenario(){
  const hour=3600000, day=24*hour, t0=Date.now()-40*day;
  const empty=()=>({favorites:[],logins:[],watchLater:[],savedTabs:[],ownRules:[],ownLists:[]});
  const pcs=[-2*hour,0,2*hour].map(clock=>({clock,lists:empty(),state:{}}));
  const [a,b,c]=pcs;
  function stamp(p,t){p.state=sync.stamp(p.state,p.lists,t+p.clock)}
  function rejoin(p,files,t){
    stamp(p,t);
    const peers=[];let rejected=0;
    for(const bytes of files){try{peers.push(sync.open(key,bytes))}catch{rejected++}}
    p.state=sync.mergePeers(p.state,peers,false);p.lists=sync.apply(p.state,p.lists);return rejected;
  }
  function settle(t,all=pcs){
    for(let i=0;i<3;i++){for(const p of all)stamp(p,t+i);
      const snapshots=all.map(p=>sync.seal(key,p.state));
      all.forEach((p,j)=>rejoin(p,snapshots.filter((_,k)=>k!==j),t+i));
    }
  }
  a.lists.favorites=[value(0,90,1,t0),value(0,91,1,t0)];
  a.lists.logins=[value(1,90,1,t0)];
  a.lists.savedTabs=[value(3,90,1,t0)];
  settle(t0);
  const old=sync.seal(key,c.state);
  assert.equal(c.lists.favorites.length,2);
  // C stays offline for a month. A and B make independent changes; the
  // offline PC also creates local items, with no view of those changes.
  a.lists.favorites=a.lists.favorites.filter(x=>x.url!==url(90));
  a.lists.logins=[value(1,90,2,t0+day+a.clock)];
  a.lists.savedTabs=[];
  b.lists.watchLater=[value(2,91,1,t0+day)];
  c.lists.favorites.push(value(0,92,1,t0+15*day));
  c.lists.logins.push(value(1,92,1,t0+15*day+c.clock));
  settle(t0+day,[a,b]);
  const current=sync.seal(key,a.state), torn=current.subarray(0,Math.floor(current.length/2));
  assert.equal(rejoin(c,[old,torn],t0+31*day),1,'half-copy must be refused');
  // Outdated conflicted copies remain present when all full snapshots arrive.
  for(const p of pcs)rejoin(p,[old,current],t0+31*day);
  settle(t0+31*day);
  for(const p of pcs){
    assert.deepEqual(p.lists.favorites.map(x=>x.url).sort(),[url(91),url(92)].sort());
    assert.deepEqual(p.lists.logins.map(x=>x.password).sort(),['synthetic-90-2','synthetic-92-1'].sort());
    assert.deepEqual(p.lists.watchLater.map(x=>x.url),[url(91)]);
    assert.deepEqual(p.lists.savedTabs,[]);
  }
  console.log('PASS three-PC month, ±2h clock skew, stale/conflicted and half-copied snapshots');
}
monthScenario();
const start=performance.now();let pass=0,fail=0,torn=0,delivered=0,first; const coverage=Array(9).fill(0),typeCoverage=Array(6).fill(0);
for(let i=0;i<runs;i++){
  const seed=(seed0+i)>>>0,{count,events}=make(seed);
  try{const r=execute(count,events);pass++;torn+=r.tornRejected;delivered+=r.deliveryCount;r.coverage.forEach((v,j)=>coverage[j]+=v);r.typeCoverage.forEach((v,j)=>typeCoverage[j]+=v);}
  catch(e){fail++;if(!first)first={seed,count,events,message:e.message.split('\n')[0]};}
}
console.log(JSON.stringify({seed:seed0,runs,pass,fail,tornRejected:torn,deliveries:delivered,coverage,typeCoverage,ms:Math.round(performance.now()-start)}));
if(first){const shortest=shrink(first.count,first.events,first.message);console.log(JSON.stringify({firstFailureSeed:first.seed,pcs:first.count,reason:first.message,operations:shortest}));process.exitCode=1;}
assert(performance.now()-start<60000,'60 second budget');
