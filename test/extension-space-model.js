'use strict';
// Run with node --test test/extension-space-model.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));

test('shell routes exact guests to the current shared workspace, never a separate one', async () => {
  const code = read('ui-menu.js');
  const start = code.indexOf('async function openExtensionTab(');
  assert(start >= 0);
  const c = { currentWs: 4, tabs: [], START_PAGE: 'local-start', setTimeout, spaceOf: id => id === 4 ? 4 : 0 };
  let next = 1;
  c.newTab = (url, opts) => {
    const id = next++, t = { opts, url, space: c.spaceOf(opts.ws), view: {}, id: 0 };
    c.tabs.push(t); setTimeout(() => { t.id = id; }, id === 1 ? 80 : 20); return t;
  };
  c.guestId = t => t.id;
  vm.createContext(c); vm.runInContext(code.slice(start, code.indexOf('window.sultan.onOpenTab(', start)), c);
  const a = c.openExtensionTab('https://one.test', true), b = c.openExtensionTab('https://two.test', false);
  assert.deepEqual(await Promise.all([a,b]), [1,2]);
  assert.deepEqual(c.tabs.map(t => [t.opts.ws,t.opts.background,t.space]), [[0,false,0],[0,true,0]]);
  c.currentWs = 2; assert.equal(await c.openExtensionTab('', false),3);
  assert.equal(c.tabs[2].opts.ws,2); assert.equal(c.tabs[2].url,'local-start');
  const closing = c.openExtensionTab('https://closed.test', false); c.tabs.pop(); assert.equal(await closing,null);
});

test('extension dispatcher returns exact tab and ignores all separate guest events', async () => {
  const ses = { registerPreloadScript(){}, serviceWorkers:new EventEmitter(), protocol:{handle(){}}, cookies:new EventEmitter() };
  const app = new EventEmitter(); app.getPath = () => '/unused';
  const ipc = new Map(), contents = new Map(), records = [], messages = [];
  let helper;
  const id = 'a'.repeat(32);
  const module = {exports:{}};
  const mocks = {
    electron:{ webContents:{fromId:n=>contents.get(n)} },
    './replace-file':()=>{}, './extension-files':{allowsHost:()=>true}, './extension-rules':{},
    './extension-calls':h => { helper=h; return {has:()=>true, answer:async(x,n)=>({value:n==='tabs.query'?await h.allTabs(x):null})}; }
  };
  vm.runInNewContext('(function(require,module,__dirname){'+read('extensions.js')+'\n})',
    {setTimeout,clearTimeout,URL,Response:globalThis.Response,console})(n=>Object.hasOwn(mocks,n)?mocks[n]:require(n),module,root);
  const win = {isDestroyed:()=>false,webContents:{executeJavaScript:async()=>records,send(){}}};
  const host = module.exports({app,ipcMain:{handle:(n,f)=>ipc.set(n,f)},session:()=>ses,win:()=>win,real:()=>true,partition:'persist:test',isInternal:()=>false,
    openTab:async(url)=>url.includes('one')?11:12});
  host.attach();
  const x = {ext:{id},m:{permissions:['tabs','webNavigation'],background:{service_worker:'worker.js'}},tabAction:new Map(),action:{},listens:new Set(),waiting:[],started:false,
    worker:{listens:{has:()=>true},sw:{send:(_channel,name,args)=>messages.push([name,args])}}};
  helper.running.set(id,x);
  const make = (n,session) => {
    const wc = new EventEmitter(); Object.assign(wc,{id:n,session,isDestroyed:()=>false,getType:()=> 'webview',getURL:()=> 'https://fixture.test/'+n});
    contents.set(n,wc); records.push({wc:n,index:records.length,active:false,url:wc.getURL(),title:'fixture '+n});
    app.emit('web-contents-created',{},wc); return wc;
  };
  const one=make(11,ses), hidden=make(99,{}), two=make(12,ses);
  const sender={senderFrame:{url:'chrome-extension://'+id+'/test.html'},sender:{session:ses,id:200}};
  const call=(name,...args)=>ipc.get('ext:call')(sender,name,args);
  const [a,b]=await Promise.all([call('tabs.create',{url:'https://one.test'}),call('tabs.create',{url:'https://two.test',active:false})]);
  assert(!a.error, a.error); assert(!b.error,b.error);
  assert.equal(a.value.id,11); assert.equal(b.value.id,12);
  const list=(await call('tabs.query',{})).value; assert.deepEqual(Array.from(list,t=>[t.id,t.index]),[[11,0],[12,1]]);
  await wait(130); messages.length=0;
  host.activated(99); assert.equal(helper.active,null);
  assert.equal(hidden.listenerCount('did-start-navigation'),0);
  hidden.emit('did-start-navigation',{url:hidden.getURL(),isMainFrame:true}); hidden.emit('page-title-updated',{},'hidden'); hidden.emit('destroyed');
  host.activated(11);
  one.emit('did-start-navigation',{url:one.getURL(),isMainFrame:true});
  two.emit('page-title-updated',{},'visible');
  await wait(100);
  assert(messages.some(([n])=>n==='tabs.onActivated')); assert(messages.some(([n])=>n==='webNavigation.onBeforeNavigate'));
  assert(messages.some(([n])=>n==='tabs.onUpdated'));
  assert(!messages.some(([,a])=>a.some(v=>v===99||v?.tabId===99||v?.id===99||v?.url===hidden.getURL()))); // fixture IDs never enter the event payloads
});

test('host waits on the shell result and does not send a generic page-link event', async () => {
  const module={exports:{}};
  let hostOptions, code, calls=0;
  const w={isDestroyed:()=>false,webContents:{executeJavaScript:async text=>{code=text;calls++;return 71;}}};
  const ctx={mainWin:w,mode:'real',vaultKey:Buffer.alloc(1),settings:{extensions:true},signInWins:new Set()};
  vm.runInNewContext('(function(require,module){'+read('extension-host.js')+'\n})')(
    n=>n==='electron'?{app:{},ipcMain:{handle(){},on(){}},session:{},dialog:{}}:
      options=>{hostOptions=options;return {cleanDisk(){}};},module);
  module.exports(ctx).startExtensions();
  const url='https://fixture.test/?q="quoted"';
  assert.equal(await hostOptions.openTab(url,false),71);
  assert.equal(code,'openExtensionTab('+JSON.stringify(url)+',false)');
  ctx.mode='locked';assert.equal(await hostOptions.openTab(url,true),null);
  assert.equal(calls,1);
});
