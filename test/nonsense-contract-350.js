'use strict';
// Local argument-contract regression with mock callbacks. No running browser, network, installed
// extension, login, operating-system interaction or writes to user state.
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const ipc = new EventEmitter(), handles = new Map(), messages = [];
ipc.handle = (name, fn) => handles.set(name, fn);
const ui = {}, app = new EventEmitter();
app.getPath = () => '/unused-mock-profile';
app.getVersion = () => '0.0.0';
let lookups = 0, dispatches = 0;
const electron = { app, ipcMain: ipc, BrowserWindow: { fromWebContents: () => null },
  webContents: { fromId: () => { lookups++; return null; } },
  session: {}, net: {}, shell: {}, desktopCapturer: {} };
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === 'electron') return electron;
  // Only test the extension dispatch boundary; no extension API operation is executed.
  if (name === './extension-calls') return () => ({ has: () => false, answer: async () => { dispatches++; return { value: 'mock-result' }; } });
  return load.call(this, name, ...args);
};
const win = { isDestroyed: () => false, webContents: { send: (kind, data) => messages.push({ kind, data }) } };
const counters = { saves: 0, sets: 0, presses: 0, active: 0, installs: 0 };
const ctx = {
  fromUI: e => e === ui, mainWin: win, mode: 'real', vaultKey: {}, unlocked: {}, settings: {},
  siteOf: url => new URL(url).hostname, siteKey: host => String(host).toLowerCase().slice(0,120), videoPrefs: {},
  saveVault: () => { counters.saves++; }, originOf: () => '', strictBlocked: new Map([[7,{url:'https://example.invalid/page',code:2000}]]),
  sameSite: () => true, localAddress: () => false, T: x => x, notify: () => {},
  recentGesture: () => true, signInWins: new Set(),
  extensions: { overview: () => ['mock-extension'], set: () => { counters.sets++; return ['mock-extension']; },
    press: () => { counters.presses++; }, activated: () => { counters.active++; },
    install: () => { counters.installs++; return {ok:true}; } },
};
function get(name) { return require(path.join(root,name)); }
let page, perms;
try {
  page = get('page-guard.js')(ctx);
  perms = get('site-permissions.js')(ctx);
  get('web-session.js')(ctx);
  get('updates.js')(ctx);
  get('extension-host.js')(ctx);
  get('extensions.js')({ app, ipcMain: ipc, partition: 'persist:mock',
    real: () => false, T: x=>x, notify: () => {} });
} finally { Module._load = load; }
const invoke = (name, ...args) => handles.get(name)(ui, ...args);
const send = (name, event, ...args) => { ipc.emit(name,event,...args); return event.returnValue; };
function mockTab() {
  const wc = new EventEmitter(); wc.id = 8; wc.getType = () => 'webview';
  wc.isDestroyed = () => false; wc.getURL = () => 'https://example.invalid/page';
  wc.mainFrame = { origin: 'https://example.invalid', url: wc.getURL() }; wc.mainFrame.framesInSubtree = [wc.mainFrame];
  return { sender: wc, senderFrame: wc.mainFrame };
}
const dir = '0123456789ab', extId='a'.repeat(32);
let pass=0, fail=0;
async function check(label, fn) {
  try { await fn(); pass++; console.log('PASS '+label); }
  catch { fail++; console.error('FAIL '+label); }
  finally { page.asks.forget(); perms.forgetAsks(); }
}
async function run() {
  await check('ordinary permission preference and explicit default', () => {
    assert.equal(invoke('perm:set','example.invalid','camera','allow'),true);
    assert.equal(ctx.videoPrefs['example.invalid'].perms.camera,'allow');
    assert.equal(invoke('perm:set','example.invalid','camera',''),true);
  });
  await check('permission preference requires a recognized choice', () => {
    invoke('perm:set','example.invalid','camera','block');
    const before=counters.saves;
    const result=invoke('perm:set','example.invalid','camera','unselected');
    assert.equal(result,false); assert.equal(counters.saves,before);
    assert.equal(ctx.videoPrefs['example.invalid'].perms.camera,'block');
  });
  await check('permission setting observes ordinary hostname length limit', () => {
    const before=counters.saves, result=invoke('perm:set','x'.repeat(121),'camera','block');
    assert.equal(result,false); assert.equal(counters.saves,before);
  });
  await check('ordinary permission question receives a nonremembered denial', () => {
    const event=mockTab(), result=[], before=counters.saves;
    perms.permissionRequest(event.sender,'notifications',x=>result.push(x),
      {isMainFrame:true,requestingUrl:event.sender.getURL()});
    const q=messages.at(-1).data; send('perm:answer',ui,q.id,false,false);
    assert.deepEqual(result,[false]); assert.equal(counters.saves,before);
  });
  await check('incomplete permission choice is not saved', () => {
    const event=mockTab(), result=[], before=counters.saves;
    perms.permissionRequest(event.sender,'geolocation',x=>result.push(x),
      {isMainFrame:true,requestingUrl:event.sender.getURL()});
    const q=messages.at(-1).data; send('perm:answer',ui,q.id,false,'unselected');
    assert.deepEqual(result,[false]); assert.equal(counters.saves,before);
  });
  await check('no-argument permission listing rejects unused input', () => {
    invoke('perm:set','example.invalid','camera','block');
    assert.deepEqual(invoke('perm:list','unused'),[]);
  });
  await check('read-only page permission query with unused input declines', () => {
    const event=mockTab(); const result=send('sultan:perm-blocked',event,'unused');
    assert.equal(result.length,6);
  });
  await check('read-only browser information query with unused input returns no data', () => {
    assert.deepEqual(send('sultan:identity',mockTab(),'unused'),{});
  });
  await check('ordinary UI status call', async () => { assert.equal((await invoke('update:status',false)).state,'idle'); });
  await check('optional status flag must be a boolean',async () => { assert.equal(await invoke('update:status','false'),null); });
  await check('update check accepts no extra argument', async () => { assert.equal(await invoke('update:check','unused'),null); });
  await check('about accepts no extra argument', () => {
    assert.equal(invoke('app:about','unused'),null);
    assert.equal(invoke('app:about').version,'0.0.0');
  });
  await check('extension listing accepts no extra argument', () => {
    assert.deepEqual(invoke('ext:list','unused'),[]);
    assert.deepEqual(invoke('ext:list'),['mock-extension']);
  });
  await check('extension settings valid shape and action', () => {
    const before=counters.sets;
    assert.deepEqual(invoke('ext:set',dir,'options'),['mock-extension']);
    assert.deepEqual(invoke('ext:set',dir,{sites:['example.invalid'],off:[]}),['mock-extension']);
    assert.equal(counters.sets,before+2);
  });
  await check('extension settings reject incomplete form values', () => {
    const before=counters.sets; invoke('ext:set',dir,{sites:null});
    assert.equal(counters.sets,before);
  });
  await check('extension settings reject an unrecognized ability', () => {
    const before=counters.sets; invoke('ext:set',dir,{sites:null,off:['unselected']});
    assert.equal(counters.sets,before);
  });
  await check('extension toolbar accepts ordinary layout coordinates', () => {
    const before=counters.presses;
    send('ext:press',ui,extId,{right:100,bottom:40}); assert.equal(counters.presses,before+1);
  });
  await check('extension toolbar rejects unmeasured coordinate', () => {
    const before=counters.presses; send('ext:press',ui,extId,{right:'100',bottom:40});
    assert.equal(counters.presses,before);
  });
  await check('active tab notification takes an ordinary positive ID', () => {
    const before=counters.active; send('ext:active',ui,7); assert.equal(counters.active,before+1);
  });
  await check('missing active tab does not trigger a transition', () => {
    const before=counters.active; send('ext:active',ui,0); assert.equal(counters.active,before);
  });
  await check('extension install requires no extra arguments (mock only)', () => {
    const before=counters.installs; const result=invoke('ext:install','unused');
    assert.equal(result.ok,false); assert.equal(counters.installs,before);
  });
  await check('ordinary address and click indication', () => {
    assert.equal(send('nav-intent',mockTab(),'https://example.invalid/page',true),true);
  });
  await check('incomplete navigation indication receives a negative acknowledgement', () => {
    assert.equal(send('nav-intent',mockTab(),'https://example.invalid/page'),false);
  });
  await check('ordinary gesture indication', () => { assert.equal(send('nav-gesture',mockTab(),false,true),true); });
  await check('incomplete gesture indication receives a negative acknowledgement', () => {
    assert.equal(send('nav-gesture',mockTab(),false),false);
  });
  await check('form reload with integer tab ID reaches mock lookup', async () => {
    const before=lookups; assert.equal(await invoke('tab:form-reload',7),false); assert.equal(lookups,before+1);
  });
  await check('form reload with text ID leaves lookup alone', async () => {
    const before=lookups; assert.equal(await invoke('tab:form-reload','7'),false); assert.equal(lookups,before);
  });
  await check('incomplete form reference does not touch mock lookup', () => {
    const before=lookups; send('tab:send-form',ui,'',7); assert.equal(lookups,before);
  });
  await check('ordinary blocked-page explanation lookup', () => {
    assert.equal(invoke('adblock:why',7,'https://example.invalid/page'),2000);
  });
  await check('explanation lookup requires integer tab ID', () => {
    assert.equal(invoke('adblock:why','7','https://example.invalid/page'),0);
  });
  await check('ordinary dialog decision (no action performed)', async () => {
    const result=page.asks.closeAnyway(), q=messages.at(-1).data;
    send('ask-answer',ui,q.id,true); assert.equal(await result,true);
  });
  await check('dialog with non-decision value cancels',async () => {
    const result=page.asks.closeAnyway(), q=messages.at(-1).data;
    send('ask-answer',ui,q.id,17); assert.equal(await result,null);
  });
  await check('incomplete prompt request is declined', async () => {
    const event=mockTab(), before=messages.length;
    send('sultan:dialog',event,'prompt','Example prompt');
    assert.equal(event.returnValue,null); assert.equal(messages.length,before);
  });
  await check('ordinary extension API envelope reaches mock dispatcher',async () => {
    const before=dispatches;
    const result=await handles.get('ext:call')({sender:{id:7,session:null}},'example.read',[]);
    assert.equal(result.value,'mock-result'); assert.equal(dispatches,before+1);
  });
  await check('incomplete extension API envelope never dispatches',async () => {
    const before=dispatches;
    const result=await handles.get('ext:call')({sender:{id:7,session:null}},'example.read');
    assert.equal(typeof result.error,'string'); assert.equal(dispatches,before);
  });
  console.log(pass+'/'+(pass+fail)+' checks passed');
  if(fail) process.exitCode=1;
}
run().catch(e=>{ console.error('Test harness error:',e.message); process.exitCode=1; page.asks.forget(); perms.forgetAsks(); });
