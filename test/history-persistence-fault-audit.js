// Review-only fault-injection for P2 item 17. Runs the exact registered
// history:keep and settings:set handler bodies with simulated storage.
// No real profile, encrypted data or vault key is opened or written.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const main = fs.readFileSync(process.env.SULTAN_MAIN || path.join(__dirname, '../main.js'), 'utf8');
function section(channel, end) {
  const marker = "ipcMain.handle('" + channel + "',";
  const first = main.indexOf(marker);
  const last = main.indexOf(end, first);
  assert(first >= 0 && last > first, channel);
  return main.slice(first, last);
}
const keep = section('history:keep', '\n\n\n/*');
const settings = section('settings:set', "\nipcMain.handle('duress:set'");
const clone = x => JSON.parse(JSON.stringify(x));
const a = {url:'https://one.test/',title:'One',at:10};
const b = {url:'https://two.test/',title:'Two',at:20};
function fixture({initial=[a,b], real=true, trusted=true, unlocked=true, retain=true}={}) {
  const handlers = {};
  let writes = 0, faults = 0, stored = clone(initial);
  const noop=()=>{};
  const ctx=vm.createContext({
    ipcMain:{handle:(channel,fn)=>{handlers[channel]=fn;}},
    fromUI: e=>trusted && e==='shell', mode:real?'real':'decoy', vaultKey:unlocked?{}:null,
    settings:{keepHistory:retain,keepSignedIn:true,dialPictures:true},
    keptHistory:clone(initial), favorites:[], siteCookies:[], siteStorage:{},
    sanitizeSettings: x=>x, saveSettings:noop, refreshTranslator:noop, applySettings:noop,
    applySpellcheck:noop,
    saveVault:()=>{writes++; if(faults>0){faults--;throw Error('synthetic write failure');} stored=clone(ctx.keptHistory);},
    isWebUrl:u=>/^https?:\/\//i.test(u), forgetSite:host=>host==='forgotten.test', URL
  });
  vm.runInContext(keep+'\n'+settings,ctx);
  return {ctx, keep:list=>handlers['history:keep']('shell',clone(list)),
    setting:patch=>handlers['settings:set']('shell',patch),
    failNext:()=>{faults++;}, read:()=>clone(stored), writes:()=>writes};
}
test('successful deletion reaches simulated durable storage',()=>{
  const f=fixture();assert.equal(f.keep([b]),true);assert.deepEqual(f.read(),[b]);assert.equal(f.writes(),1);
});
test('unchanged successful snapshot avoids redundant write',()=>{
  const f=fixture();assert.equal(f.keep([a,b]),true);assert.equal(f.writes(),0);
});
test('decoy, locked and untrusted calls cannot mutate history',()=>{
  for(const options of [{real:false},{trusted:false},{unlocked:false}]){
    const f=fixture(options);assert.equal(f.keep([]),false);assert.deepEqual(f.read(),[a,b]);assert.equal(f.writes(),0);
  }
});
test('disabled retention rejects stale renderer visit snapshots',()=>{
  const f=fixture();f.setting({keepHistory:false});assert.deepEqual(f.read(),[]);
  assert.equal(f.keep([a,b]),true);assert.deepEqual(f.read(),[]);assert.equal(f.writes(),1);
});
test('disabled retention clears old persisted entries even with stale snapshot',()=>{
  const f=fixture({retain:false});assert.equal(f.keep([a,b]),true);assert.deepEqual(f.read(),[]);
});
test('forget-site and non-web visits are filtered before saving',()=>{
  const f=fixture();assert.equal(f.keep([b,{url:'https://forgotten.test/',at:30},{url:'file:///tmp/fixture',at:40}]),true);
  assert.deepEqual(f.read(),[b]);
});
test('retry of an identical deletion after storage failure must retry durable write',()=>{
  const f=fixture();f.failNext();assert.throws(()=>f.keep([b]),/synthetic write failure/);
  assert.deepEqual(f.read(),[a,b]);assert.equal(f.keep([b]),true);
  assert.deepEqual(f.read(),[b],'reported success while old visit remains in durable fixture');
  assert.equal(f.writes(),2);
});
test('failed disable-retention clear must retry on next empty snapshot',()=>{
  const f=fixture();f.failNext();f.setting({keepHistory:false});
  assert.equal(f.ctx.settings.keepHistory,false);assert.deepEqual(f.read(),[a,b]);
  assert.equal(f.keep([]),true);
  assert.deepEqual(f.read(),[],'successful empty snapshot must not leave previous persisted history');
  assert.equal(f.writes(),2);
});
