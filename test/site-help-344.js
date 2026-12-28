'use strict';
// Actual renderer shield functions with mocked shell and persistence; not a native menu/IPC test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','ui-sidebar.js'),'utf8');
const start=source.indexOf('const hostOfTab ='),end=source.indexOf('window.sultan.onSettings',start);
assert(start>=0&&end>start,'shield source');
function node(){
  const classes=new Set(),attrs=new Map(),children=new Map();
  return {title:'',textContent:'',hidden:false,append(el){if(el.className)children.set('.'+el.className,el);},
    classList:{contains:c=>classes.has(c),toggle(c,on){if(on)classes.add(c);else classes.delete(c);},remove(...cs){cs.forEach(c=>classes.delete(c));}},
    setAttribute:(a,v)=>attrs.set(a,v),getAttribute:a=>attrs.get(a),removeAttribute:a=>attrs.delete(a),
    querySelector(s){if(!children.has(s)&&s==='svg')children.set(s,node());return children.get(s)||null;},addEventListener(){}};
}
const tabA={url:'https://one.test/',view:{getWebContentsId:()=>1}},tabB={url:'https://two.test/',view:{getWebContentsId:()=>2}};
function fixture(persisted=new Map()){
  let tab=tabA,action='toggle-site',readFail=false,writeFail=false,menuWait=null,saveWait=null,saveEntered=null;
  const messages=[],reloads=[],shield=node(),settings={adblock:true};
  const api={onBlockedCounts(){},onSettings(){},adblockSiteGet:async h=>{if(readFail)throw Error('read');return !!persisted.get(h);},
    shieldMenu:async()=>menuWait?await menuWait:action,
    adblockSite:async(h,p)=>{if(saveWait){saveEntered?.();await saveWait;}if(writeFail)throw Error('write');persisted.set(h,p);return p;}};
  const ctx=vm.createContext({shield,settings,window:{sultan:api},URL,bossOn:false,mode:'real',history:[],current:()=>tab,tabUrl:t=>t.url,
    document:{createElementNS:()=>node()},el:(_tag,opts)=>Object.assign(node(),opts),T:s=>s,toast:x=>messages.push(x),
    saveSetting:async x=>{Object.assign(settings,x);return true;},reloadView:v=>reloads.push(v),playEntrance(){},updateSiteCounter(){},onSettings(){}});
  vm.runInContext(source.slice(start,end)+'\nthis.choose=chooseShieldAction;this.refresh=updateShield;',ctx);
  return {ctx,shield,settings,messages,reloads,persisted,choose:ctx.choose,refresh:ctx.refresh,setTab:t=>tab=t,setAction:a=>action=a,
    failRead:x=>readFail=x,failWrite:x=>writeFail=x,waitMenu:p=>menuWait=p,waitSave:(p,onEnter)=>{saveWait=p;saveEntered=onEnter;}};
}
(async()=>{
  const f=fixture();await f.refresh();assert(f.shield.classList.contains('on'));
  await f.choose();assert.equal(f.persisted.get('one.test'),true);assert(!f.persisted.get('two.test'));
  assert(f.shield.classList.contains('paused'));assert.match(f.shield.getAttribute('aria-label'),/paused on one.test/);assert.equal(f.reloads.length,1);
  // A new shell sees the persisted modeled preference; a real restart is tested separately.
  const resumed=fixture(f.persisted);await resumed.refresh();assert(resumed.shield.classList.contains('paused'));
  await resumed.choose();assert.equal(f.persisted.get('one.test'),false);assert(resumed.shield.classList.contains('on'));
  f.failWrite(true);const before=f.reloads.length;await f.choose();assert.equal(f.persisted.get('one.test'),false);assert.equal(f.reloads.length,before);assert(f.messages.includes('Could not save'));f.failWrite(false);
  let choose;f.waitMenu(new Promise(r=>choose=r));const stale=f.choose();f.setTab(tabB);choose('toggle-site');await stale;assert(!f.persisted.get('two.test'));assert.equal(f.reloads.length,before);
  f.waitMenu(null);f.setTab(tabA);let saved,entered;const started=new Promise(r=>entered=r);f.waitSave(new Promise(r=>saved=r),entered);const pending=f.choose();await started;f.setTab(tabB);saved();await pending;assert.equal(f.reloads.length,before,'never reload another page');
  f.waitSave(null);f.setTab(tabA);f.settings.adblock=false;await f.refresh();await f.choose();assert(!f.shield.classList.contains('on'));assert.equal(f.reloads.length,before);
  f.settings.adblock=true;f.failRead(true);await f.refresh();assert.equal(f.shield.getAttribute('aria-label'),'Blocking status unavailable');
  const css=fs.readFileSync(path.join(__dirname,'..','styles-features.css'),'utf8');assert.match(css,/#btn-shield\.paused \.shield-pause-mark \{ display: block/);
  console.log('PASS renderer site state, explicit name/glyph, isolated host, restore, failed write, stale menu, navigation, global-off, unavailable status (mocked persistence).');
})().catch(e=>{console.error(e);process.exitCode=1;});
