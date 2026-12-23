'use strict';
// No Electron, real profile, or network: verify the composition root and extracted
// domains with synthetic stubs. Run with node --test test/core-modules.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');
const { EventEmitter } = require('node:events');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('packaged classic renderer modules declare functions before the shell starts', () => {
  const scripts = [...read('index.html').matchAll(/<script src="(renderer(?:-[\w-]+)?\.js)"><\/script>/g)].map(m => m[1]);
  assert.equal(scripts.at(-1), 'renderer.js');
  assert.equal(new Set(scripts).size, scripts.length);
  assert(scripts.length > 3);
  const shipped = require('../package.json').build.files;
  const sandbox = vm.createContext({});
  for (const file of scripts.slice(0, -1)) {
    assert(shipped.includes(file), file);
    // No document, IPC or state supplied; only declarations should be evaluated.
    vm.runInContext(read(file), sandbox, { filename: file });
  }
  for (const name of ['newTab','openTabSearch','closeTab','toUrl','renderSettings','openPanel','printPage','saveVideo']) {
    assert.equal(typeof sandbox[name], 'function', name);
  }
  // Existing global lexical state must be resolved at invocation, not captured
  // when the classic module is loaded.
  vm.runInContext('let currentWs = 2', sandbox);
  assert.equal(sandbox.inWs({ ws:2 }), true);
  assert.equal(sandbox.inWs({ ws:3 }), false);
  vm.runInContext('currentWs = 3', sandbox);
  assert.equal(sandbox.inWs({ ws:3 }), true);
  for (const file of fs.readdirSync(root).filter(f => /^main-.*\.js$/.test(f))) {
    assert(shipped.includes(file), file);
    assert.equal(typeof require(path.join(root, file)), 'function');
  }
});

function loadMain(source, profile) {
  const order = [], handlers = new Map(), events = new Map(), windows = [], request = {};
  const register = (kind, name, fn) => {
    order.push([kind, name]);
    if (kind === 'handle') { assert(!handlers.has(name), name); handlers.set(name, fn); }
    else if (kind === 'ipc') events.set(name, fn);
  };
  const blank = () => {};
  const session = Object.assign(new EventEmitter(), {
    setUserAgent: blank,
    setPermissionRequestHandler: fn => { request.permission = fn; },
    setPermissionCheckHandler: fn => { request.check = fn; },
    setDevicePermissionHandler: blank,
    webRequest: Object.fromEntries(['onBeforeRequest','onBeforeSendHeaders','onHeadersReceived','onCompleted','onErrorOccurred'].map(name => [name,fn => { request[name] = fn; }])),
    protocol: { handle: (name, fn) => { request[name] = fn; } },
    setSpellCheckerEnabled: blank, setSpellCheckerLanguages: blank,
  });
  const app = Object.assign(new EventEmitter(), {
    getPath: () => profile, getLocale: () => 'en-US', userAgentFallback: 'Chrome/134.0.0.0 Electron/36.0.0',
    commandLine: { appendSwitch: blank }, requestSingleInstanceLock: () => true,
    whenReady: () => ({ then: fn => { request.start = fn; } }), configureHostResolver: blank,
    isPackaged: false, quit: blank,
  });
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super(); this.options = options;
      this.webContents = Object.assign(new EventEmitter(), { send: blank, setWindowOpenHandler: blank });
      windows.push(this);
    }
    setContentProtection(value) { this.protection = value; }
    isDestroyed() { return false; }
    loadFile(file) { this.file = file; }
  }
  const electron = {
    app, BrowserWindow, Menu:{setApplicationMenu:blank}, ipcMain:{handle:(n,f)=>register('handle',n,f),on:(n,f)=>register('ipc',n,f)},
    session:{fromPartition: () => session}, protocol:{registerSchemesAsPrivileged:blank},
    nativeImage:{createFromPath: p => p}, webContents:{getAllWebContents:()=>[]},
    globalShortcut:{unregisterAll:blank,register:()=>true}, powerMonitor:new EventEmitter(),
  };
  const requireFile = createRequire(path.join(root,'main.js'));
  const sandbox = { require: name => {
    if (name === 'electron') return electron;
    if (name === './main-windows.js') return deps => { request.windowDeps = deps; return requireFile(name)(deps); };
    if (name === './page-export') return { install: deps => { request.exportDeps = deps; return requireFile(name).install(deps); } };
    // Never start optional network-backed blockers or update services in a unit test.
    if (['@ghostery/adblocker-electron','@cliqz/adblocker-electron','tldts-experimental','electron-updater'].includes(name)) throw new Error('optional package disabled in fixture');
    return requireFile(name);
  }, __dirname:root,
    module:{exports:{}}, process, Buffer, URL, Response, console, clearTimeout:blank, setTimeout:blank,
    clearInterval:blank,setInterval:blank,setImmediate:blank };
  vm.runInNewContext(source,sandbox,{filename:'main.js'});
  return { order, handlers, events, windows, request, session, exports:sandbox.module.exports, sandbox };
}

test('main composition registers IPC before startup and initializes the private session and lock window', async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(),'sultan-core-test-'));
  try {
    const m = loadMain(read('main.js'), profile);
    for (const name of ['auth:verify','settings:set','download:action','page:print','reader:toggle','autofill:save']) {
      assert(m.handlers.has(name), name);
    }
    assert.equal(m.windows.length, 0);
    m.request.start();
    assert.equal(m.windows.length, 1);
    assert.equal(path.basename(m.windows[0].file),'lock.html');
    assert.equal(m.windows[0].options.webPreferences.nodeIntegration,false);
    assert.equal(m.windows[0].options.webPreferences.contextIsolation,true);
    assert.equal(m.windows[0].options.webPreferences.sandbox,true);
    assert.equal(m.windows[0].protection,true);
    assert.equal(m.session.listenerCount('will-download'),1);
    assert.equal(m.request.check(null,'camera','https://fixture.test'),false);
    assert.equal(m.request.check(null,'fullscreen','https://fixture.test'),true);
    const response = await m.request['sultan-video']({url:'sultan-video://v/fixture/data'});
    assert.equal(response.status,404);
    assert.equal(m.exports.sameSite('https://a.example.test','https://b.example.test'),true);
    const playlist = m.exports.parsePlaylist('#EXTM3U\n#EXTINF:4,\npart.ts\n#EXT-X-ENDLIST','https://fixture.test/movie/index.m3u8');
    assert.equal(playlist.segments[0],'https://fixture.test/movie/part.ts');
    assert.equal(playlist.ended,true);
  } finally { fs.rmSync(profile,{recursive:true,force:true}); }
});


test('export session composition retains opaque identities and rejects stale sessions across modes', () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-export-core-'));
  try {
    const m = loadMain(read('main.js'), profile);
    const {windowDeps: windows, exportDeps: exports} = m.request;
    assert.equal(exports.session(), null);
    vm.runInContext("mode = 'real'; vaultKey = Buffer.alloc(32)", m.sandbox);
    windows.beginExportSession();
    const first = exports.session();
    assert.equal(typeof first, 'symbol');
    windows.invalidateBossExports();
    const rotated = exports.session();
    assert.equal(typeof rotated, 'symbol');
    assert.notEqual(rotated, first);
    vm.runInContext("exportSession = null", m.sandbox);
    windows.invalidateBossExports();
    assert.equal(exports.session(), null, 'boss mode may not create an unlocked session');
    windows.beginExportSession();
    assert.notEqual(exports.session(), rotated, 'rapid unlock has distinct identity');
    vm.runInContext("mode = 'decoy'", m.sandbox);
    windows.beginExportSession();
    assert.equal(exports.session(), null);
    vm.runInContext("mode = 'real'; vaultKey = null", m.sandbox);
    windows.beginExportSession();
    assert.equal(exports.session(), null);
  } finally { fs.rmSync(profile, {recursive:true, force:true}); }
});

test('window factory begins export identity before creating the shell and invalidates before boss notification', async () => {
  const events = [], noop = () => {};
  const deps = {
    settings:{}, path, titleNow:()=>'', iconNow:()=>'', signInWins:[],
    opening:false, mainWin:null, lockWin:null, bossActive:false,
    blockerReady:Promise.resolve(), restoreSignIns:async()=>{}, widevineReady:Promise.resolve(),
    startKeepTimer:noop, remindIfEngineOld:noop, tellUpdateReady:noop, clipQueue:noop,
    applyIdentity:()=>events.push('identity'),
    beginExportSession:()=>events.push('begin'), invalidateBossExports:()=>events.push('invalidate'),
    BrowserWindow:class extends EventEmitter {
      constructor(){ super(); events.push('window'); this.webContents = Object.assign(new EventEmitter(), {setWindowOpenHandler:noop, send:(name,value)=>events.push(name+':'+value)}); }
      isDestroyed(){return false;} setContentProtection(){} loadFile(){} setTitleBarOverlay(){}
    },
    hotkeyHandler:noop,
  };
  // Use real factory with synthetic timers so no long desktop timeout remains.
  const factory = vm.runInNewContext(read('main-windows.js')+'\nmodule.exports', {module:{exports:{}}, __dirname:root, setTimeout:noop});
  const windows = factory(deps);
  await windows.openAfterAuth();
  assert.deepEqual(events.slice(0,2), ['begin','window']);
  windows.toggleBoss();
  assert.deepEqual(events.slice(2), ['invalidate','identity','boss:true']);
  windows.toggleBoss();
  assert.deepEqual(events.slice(5), ['identity','boss:false']);
});
