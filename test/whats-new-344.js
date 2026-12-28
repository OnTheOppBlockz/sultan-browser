'use strict';
// Test actual update-bar state machine and bundled note renderer, with mocked shell.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'),start=read('ui-start.js'),settingsSource=read('ui-settings.js');
const startAt=start.indexOf('function wireUpdateBar('),endAt=start.indexOf('(async function boot()',startAt);
const notesAt=settingsSource.indexOf('const WHATS_NEW ='),notesEnd=settingsSource.indexOf('function openTour()',notesAt);
assert(startAt>=0&&endAt>startAt&&notesAt>=0&&notesEnd>notesAt,'installed release notice implementation');
const flush=()=>new Promise(r=>setImmediate(r));
function fixture({version='3.3.0',seen='3.2.0',tourDone=true,mode='real',skipTour=false,boss=false,ready=null,statePromise=null,saveFails=false}={}){
  const events={},writes=[],modals=[],nodes=new Map();let installs=0;
  function node(tag='',props={},children=[]){return {tag,...props,children,hidden:true,disabled:false,listeners:{},append(...n){this.children.push(...n);},addEventListener(e,fn){this.listeners[e]=fn;},setAttribute(){},click(){return this.listeners.click?.();}};}
  const get=id=>{if(!nodes.has(id))nodes.set(id,node(id));return nodes.get(id);};
  const ctx=vm.createContext({mode,bossOn:boss,settings:{seenVersion:seen,tourDone},T:s=>s,
    document:{getElementById:get,body:{matches:s=>s.includes('.boss')&&ctx.bossOn}},
    el:(tag,props,...children)=>node(tag,props,children),
    openModal:(title,build)=>{const body=node('body');build(body);modals.push({title,body});},closeModal(){},
    saveSetting:async patch=>{writes.push(patch);if(saveFails)return false;Object.assign(ctx.settings,patch);return true;},
    window:{sultan:{onBoss:fn=>events.boss=fn,onUpdateReady:fn=>events.ready=fn,
      updateState:()=>statePromise||Promise.resolve(ready),installUpdate(){installs++;}}}});
  vm.runInContext(settingsSource.slice(notesAt,notesEnd)+'\nthis.about=appendWhatsNewAbout;',ctx);
  vm.runInContext(start.slice(startAt,endAt)+'\nthis.wire=wireUpdateBar;',ctx);
  ctx.wire({version,skipTour});
  const bar=get('updatebar'),go=get('updatebar-go'),later=get('updatebar-later'),text=get('updatebar-text');
  return {ctx,bar,go,later,text,writes,modals,events,setFail:x=>saveFails=x,installCount:()=>installs,
    setBoss:x=>{ctx.bossOn=x;events.boss?.(x);},about:()=>{const body=node('body');ctx.about(body);return body;}};
}
(async()=>{
  let f=fixture();await flush();
  assert.equal(f.bar.hidden,false);assert.equal(f.text.textContent,'Sultan 3.3.0 is installed.');assert.equal(f.go.textContent,'What’s new');assert.equal(f.modals.length,0);assert.equal(f.writes.length,0);
  await f.later.click();await flush();assert(f.bar.hidden);assert.equal(f.ctx.settings.seenVersion,'3.3.0');assert.equal(f.modals.length,0);
  const about=f.about();assert.equal(about.children.length,1);await about.children[0].children[1].click();assert.equal(f.modals.length,1);assert.match(f.modals[0].title,/3\.3\.0/);
  f=fixture();await flush();await f.go.click();await flush();assert.equal(f.modals.length,1);assert.equal(f.installCount(),0);assert(f.bar.hidden);
  for(const options of [{seen:''},{tourDone:false},{version:'3.3.1'},{seen:'3.3.0'},{seen:'3.4.0'},{skipTour:true},{mode:'decoy'}]){
    f=fixture(options);await flush();assert(f.bar.hidden,JSON.stringify(options));assert.equal(f.modals.length,0);
  }
  f=fixture({saveFails:true});await flush();await f.later.click();await flush();assert(!f.bar.hidden);assert.equal(f.ctx.settings.seenVersion,'3.2.0');f.setFail(false);await f.later.click();await flush();assert(f.bar.hidden);
  f=fixture({boss:true});await flush();assert(f.bar.hidden);f.setBoss(false);assert(!f.bar.hidden);f.setBoss(true);await f.go.click();await flush();assert(f.bar.hidden);assert.equal(f.modals.length,0);assert.equal(f.writes.length,0);
  f=fixture({ready:'3.3.1'});await flush();assert.equal(f.go.textContent,'Restart now');await f.go.click();assert.equal(f.installCount(),1);assert.equal(f.modals.length,0);await f.later.click();assert(f.bar.hidden);assert.equal(f.writes.length,0);
  let deliver;f=fixture({statePromise:new Promise(r=>deliver=r)});f.events.ready('3.3.2');deliver('3.3.1');await flush();assert.match(f.text.textContent,/3\.3\.2/);
  console.log('PASS exact version, explicit open, About reopen, first install, same/downgrade/no notes, decoy/boss, failed save, ready priority, stale state race (mocked UI).');
})().catch(e=>{console.error(e);process.exitCode=1;});
