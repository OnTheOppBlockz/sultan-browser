'use strict';
// Run with node --test test/backup-sync-transactions.js. Actual main-side
// handlers, encrypted files, and temporary directories; Electron and the
// vault/settings persistence owner are simulated, including selected faults.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const sync = require('../sync');
const { sealBackup } = require('../password');
const password = 'dummy-test-only-passphrase';
const link = (n) => ({ title: n, url: 'https://' + n + '.test/', folderId: '' });
const later = (n) => ({ title: String(n), url: 'https://video' + n + '.test/', added: n + 1 });
const fail = (code) => Object.assign(new Error(code), { code });
const copy = (obj) => JSON.parse(JSON.stringify(obj));
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-restore-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function replace(t, object, name, wrap) {
  const old = object[name]; object[name] = wrap(old);
  t.after(() => { object[name] = old; });
}
function fixture(t) {
  const root = temp(t), handlers = {};
  let chosen;
  const dialog = { showOpenDialog: async () => ({ filePaths: [chosen] }), showSaveDialog: async () => ({ filePath: chosen }) };
  const ctx = {
    fromUI: () => true, mode: 'real', vaultKey: crypto.randomBytes(32), unlocked: {}, vaultBroken: false,
    favorites: [], logins: [], watchLater: [], ownRules: [], settings: { filterLists: [] },
    videoPrefs: {}, autofillData: { addresses: [], cards: [] }, sidePanels: [], pinnedTabs: [], workspaceList: [], savedTabs: [], syncData: null,
    isWebUrl: (s) => /^https?:\/\//.test(s), T: (s) => s, userFile: (name) => path.join(root,name),
    AF_ADDRESS: ['name'], cleanAutofill: (kind, rec) => rec && typeof rec === 'object' ? { ...rec } : null,
    writeFileSafe(file, data) { fs.writeFileSync(file+'.tmp',data); fs.renameSync(file+'.tmp',file); },
    saveVault() { this.writeFileSafe(this.userFile('vault-fixture.json'), JSON.stringify({
      favorites: this.favorites, logins: this.logins, watchLater: this.watchLater, ownRules: this.ownRules,
      videoPrefs: this.videoPrefs, autofill: this.autofillData, sidePanels: this.sidePanels,
      pinnedTabs: this.pinnedTabs, workspaces: this.workspaceList, syncData: this.syncData,
    })); },
    takeFilters(rules, lists) { this.ownRules = rules; this.settings.filterLists = lists; },
  };
  ctx.writeFileSafe(ctx.userFile('settings.json'),JSON.stringify(ctx.settings));
  const original = Module._load;
  let host;
  try {
    Module._load = function (name,...args) {
      return name === 'electron' ? { dialog, app: { getPath: () => root }, ipcMain: { handle: (name, fn) => { handlers[name] = fn; }, on() {} } } : original.call(this,name,...args);
    };
    for (const f of ['../backup-sync', '../folder-sync', '../extension-host']) delete require.cache[require.resolve(f)];
    host = require('../backup-sync')(ctx);
  } finally { Module._load = original; }
  const pick = (file) => { chosen = file; };
  const backup = (data) => {
    const file = path.join(root,'backup.sultanbackup');
    fs.writeFileSync(file,sealBackup(password,{app:'Sultan',version:1,...data})); pick(file); return file;
  };
  const restore = () => handlers['backup:import']({},password);
  const start = (folder, code) => { pick(folder); return handlers['sync:start']({},code); };
  const status = () => handlers['sync:status']({});
  const file = () => path.join(ctx.syncData.folder,'sultan-'+ctx.syncData.id+'.sultansync');
  return { root,ctx,handlers,host,pick,backup,restore,start,status,file };
}
test('backup counts only Watch Later items actually kept and tells what did not fit', async (t) => {
  const f = fixture(t);
  f.ctx.watchLater = Array.from({length:499},(_,i)=>later(i));
  f.backup({watchLater:[later(0),later(499),later(500),later(500),later(501)],favorites:[link('new')]});
  const result = await f.restore();
  assert.equal(result.ok,true);
  assert.equal(result.added.watchLater,1);
  assert.equal(result.skipped.watchLater,2);
  assert.equal(result.skippedCount,2);
  assert.equal(f.ctx.watchLater.length,500);
  assert.equal(f.ctx.watchLater.at(-1).url,later(499).url);
  assert.deepEqual(f.ctx.favorites,[link('new')]);
  const saved = JSON.parse(fs.readFileSync(f.ctx.userFile('vault-fixture.json'),'utf8'));
  assert.deepEqual(saved.watchLater,f.ctx.watchLater);
});
test('failed save restores every backup list and previous persisted settings', async (t) => {
  const f = fixture(t);
  f.ctx.favorites=[link('old')]; f.ctx.watchLater=[later(1)];
  f.ctx.saveVault();
  const priorVault=fs.readFileSync(f.ctx.userFile('vault-fixture.json'));
  f.backup({favorites:[link('new')],watchLater:[later(2)],logins:[{origin:'https://test.test',username:'dummy',password:'dummy'}],
    ownRules:['||ad.test^'],ownLists:['https://lists.test/a.txt'],autofill:{addresses:[{id:'one',name:'dummy'}]},
    sidePanels:[link('sidebar')],pinnedTabs:[link('pinned')],workspaces:[{name:'dummy'}],videoPrefs:{'https://video.test':{volume:10}}});
  f.ctx.saveVault=()=>{throw fail('ENOSPC');};
  const result = await f.restore();
  assert.equal(result.ok,false); assert.match(result.error,/could not save|free space/i);
  assert.deepEqual(f.ctx.favorites,[link('old')]); assert.deepEqual(f.ctx.watchLater,[later(1)]);
  assert.deepEqual(f.ctx.logins,[]); assert.deepEqual(f.ctx.ownRules,[]); assert.deepEqual(f.ctx.settings.filterLists,[]);
  assert.deepEqual(f.ctx.autofillData,{addresses:[],cards:[]});
  assert.deepEqual(f.ctx.sidePanels,[]); assert.deepEqual(f.ctx.pinnedTabs,[]); assert.deepEqual(f.ctx.workspaceList,[]); assert.deepEqual(f.ctx.videoPrefs,{});
  assert.deepEqual(fs.readFileSync(f.ctx.userFile('vault-fixture.json')),priorVault);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.ctx.userFile('settings.json'),'utf8')),{filterLists:[]});
});
test('failure writing settings before vault publication leaves all lists as they were', async (t) => {
  const f = fixture(t);
  f.backup({favorites:[link('new')],ownLists:['https://lists.test/a.txt']});
  let saves=0; f.ctx.saveVault=()=>{saves++;}; f.ctx.writeFileSafe=()=>{throw fail('EACCES');};
  assert.equal((await f.restore()).ok,false);
  assert.equal(saves,0); assert.deepEqual(f.ctx.favorites,[]); assert.deepEqual(f.ctx.settings.filterLists,[]);
});
test('oversized and damaged backups are refused without changing live data', async (t) => {
  const f = fixture(t), a = path.join(f.root,'large.sultanbackup');
  fs.closeSync(fs.openSync(a,'w')); fs.truncateSync(a,51*1024*1024);
  f.pick(a); assert.equal((await f.restore()).ok,false);
  const b = f.backup({favorites:[link('new')]});
  const bytes=fs.readFileSync(b); bytes[bytes.length-1]^=1; fs.writeFileSync(b,bytes);
  assert.equal((await f.restore()).ok,false); assert.deepEqual(f.ctx.favorites,[]);
});
test('two actual sync handlers join, keep concurrent changes and propagate deletion', async (t) => {
  const folder=temp(t), a=fixture(t), b=fixture(t);
  a.ctx.favorites=[link('a')]; b.ctx.favorites=[link('b')];
  assert.equal((await a.start(folder)).ok,true);
  assert.equal((await b.start(folder,a.ctx.syncData.code)).ok,true);
  assert.equal((await a.host.syncNow()).ok,true);
  assert.deepEqual(a.ctx.favorites.map(f=>f.title).sort(),['a','b']);
  a.ctx.favorites.push(link('c')); b.ctx.favorites.push(link('d'));
  await a.host.syncNow(); await b.host.syncNow(); await a.host.syncNow();
  assert.deepEqual(a.ctx.favorites.map(f=>f.title).sort(),['a','b','c','d']);
  b.ctx.favorites=b.ctx.favorites.filter(f=>f.title!=='a');
  await b.host.syncNow(); await a.host.syncNow();
  assert.deepEqual(a.ctx.favorites.map(f=>f.title).sort(),['b','c','d']);
});
test('cloud folder or stage failure keeps prior local state and is retried', async (t) => {
  const folder=temp(t), a=fixture(t), b=fixture(t);
  await a.start(folder); await b.start(folder,a.ctx.syncData.code);
  await a.host.syncNow(); b.ctx.favorites.push(link('remote')); await b.host.syncNow();
  const previous=copy(a.ctx.syncData);
  const moved=folder+'-away'; fs.renameSync(folder,moved);
  try { assert.equal((await a.host.syncNow()).ok,false); } finally { fs.renameSync(moved,folder); }
  assert.deepEqual(a.ctx.syncData,previous); assert.deepEqual(a.ctx.favorites,[]);
  let blocked=true;
  replace(t,fs.promises,'open',(old)=>async function (file,...args) {
    if (blocked && file.startsWith(folder+path.sep) && file.endsWith('.tmp')) throw fail('ENOSPC');
    return old.call(this,file,...args);
  });
  assert.equal((await a.host.syncNow()).ok,false);
  assert.deepEqual(a.ctx.syncData,previous); assert.deepEqual(a.ctx.favorites,[]);
  blocked=false;
  assert.equal((await a.host.syncNow()).ok,true);
  assert.deepEqual(a.ctx.favorites.map(f=>f.title),['remote']);
});
test('publication failure keeps a complete saved local merge and then republishes', async (t) => {
  const folder=temp(t), a=fixture(t), b=fixture(t);
  await a.start(folder); await b.start(folder,a.ctx.syncData.code);
  await a.host.syncNow(); b.ctx.favorites=[link('remote')]; await b.host.syncNow();
  const old=fs.readFileSync(a.file());
  let blocked=true;
  replace(t,fs,'renameSync',(rename)=>function (from,to) {
    if (blocked && to===a.file()) throw fail('ENOSPC');
    return rename.call(this,from,to);
  });
  assert.equal((await a.host.syncNow()).ok,false);
  assert.deepEqual(a.ctx.favorites.map(f=>f.title),['remote']);
  assert.deepEqual(JSON.parse(fs.readFileSync(a.ctx.userFile('vault-fixture.json'),'utf8')).favorites,a.ctx.favorites);
  assert.deepEqual(fs.readFileSync(a.file()),old);
  assert.ok(a.status().error);
  blocked=false;
  assert.equal((await a.host.syncNow()).ok,true);
  assert.deepEqual(sync.open(a.ctx.syncData.code,fs.readFileSync(a.file())),a.ctx.syncData.state);
  assert.equal(a.status().error,'');
});
test('a half-written peer is visible as pending and its corrected content is read', async (t) => {
  const folder=temp(t), a=fixture(t), b=fixture(t);
  await a.start(folder); await b.start(folder,a.ctx.syncData.code);
  b.ctx.favorites=[link('remote')]; await b.host.syncNow();
  const good=fs.readFileSync(b.file()); fs.writeFileSync(b.file(),good.subarray(0,20));
  assert.equal((await a.host.syncNow()).ok,true);
  assert.ok(a.status().error); assert.deepEqual(a.ctx.favorites,[]);
  fs.writeFileSync(b.file(),good);
  assert.equal((await a.host.syncNow()).ok,true);
  assert.deepEqual(a.ctx.favorites.map(f=>f.title),['remote']);
  assert.equal(a.status().error,'');
});
test('a local edit during staging is not overwritten by the draft', async (t) => {
  const folder=temp(t), a=fixture(t);
  await a.start(folder); a.ctx.favorites.push(link('first'));
  let inject=true;
  replace(t,fs.promises,'open',(old)=>async function (file,...args) {
    const fd=await old.call(this,file,...args);
    if(inject && file.startsWith(folder+path.sep) && file.endsWith('.tmp')) {
      inject=false; a.ctx.favorites.push(link('during'));
    }
    return fd;
  });
  assert.equal((await a.host.syncNow()).ok,false);
  assert.deepEqual(a.ctx.favorites.map(f=>f.title),['first','during']);
  assert.equal((await a.host.syncNow()).ok,true);
  assert.deepEqual(a.ctx.favorites.map(f=>f.title),['first','during']);
});
test('a failed sync start or stop does not publish an unpersisted settings state', async (t) => {
  const folder=temp(t), a=fixture(t);
  const save=a.ctx.saveVault; a.ctx.saveVault=()=>{throw fail('ENOSPC');};
  assert.equal((await a.start(folder)).ok,false);
  assert.equal(a.ctx.syncData,null); assert.deepEqual(fs.readdirSync(folder),[]);
  a.ctx.saveVault=save;
  assert.equal((await a.start(folder)).ok,true);
  const file=a.file(); a.ctx.saveVault=()=>{throw fail('ENOSPC');};
  assert.equal((await a.handlers['sync:stop']({})).ok,false);
  assert.ok(a.ctx.syncData); assert.ok(fs.existsSync(file));
});
test('capacity deferral never creates a deletion of a peer item; it returns when space opens', () => {
  const list=Array.from({length:500},(_,i)=>later(i));
  const lists={favorites:[],logins:[],watchLater:list};
  let state=sync.stamp({},lists,1);
  const remote=sync.stamp({}, {...lists,watchLater:[later(501)]},1);
  state=sync.merge(state,remote,false);
  let got=sync.apply(state,lists);
  assert.equal(got.watchLater.length,500);
  assert.deepEqual(got.watchLater,list);
  assert.deepEqual(got.deferred,['w:'+later(501).url]);
  state=sync.stamp(state,got,2);
  assert.ok(state['w:'+later(501).url][1]);
  got.watchLater.pop();
  state=sync.stamp(state,got,3);
  got=sync.apply(state,got);
  assert.equal(got.watchLater.length,500);
  assert.ok(got.watchLater.some(v=>v.url===later(501).url));
  assert.deepEqual(got.deferred,[]);
});
test('a change to something seen before always wins, even if a PC clock jumps backwards or forwards', () => {
  const lists={favorites:[link('a')],logins:[],watchLater:[]};
  let state=sync.stamp({},lists,1000);
  lists.favorites[0].title='first';
  state=sync.stamp(state,lists,8e15);
  const revision=state['b:'+lists.favorites[0].url][0];
  assert.equal(revision,8e15);
  lists.favorites[0].title='second';
  const next=sync.stamp(state,lists,1);
  assert.equal(next['b:'+lists.favorites[0].url][0],revision+1);
  assert.equal(sync.apply(sync.merge(state,next,false),lists).favorites[0].title,'second');
});

// Files were encrypted by the historical released writers (BK1 and BK2), not by the current reader.
// Transport them as base64 in Git so the exact encrypted bytes are reconstructable on any platform.
const historical = require('./fixtures/historical-backups.json');
const { openBackup } = require('../password');
for (const release of historical.releases) test('restores and merges ' + release.tag + ' backup without duplicate records', async t => {
  const f = fixture(t), bytes = Buffer.from(release.bytes, 'base64');
  assert.equal(bytes.subarray(0,9).toString(), release.magic);
  const payload = openBackup(password, bytes);
  const file = path.join(f.root, release.tag + '.sultanbackup');
  fs.writeFileSync(file, bytes); f.pick(file);
  f.ctx.favorites = [link('existing')];
  f.ctx.logins = [{origin:'https://keep.test',username:'keep',password:'dummy',updated:2}];
  if (release.full) f.ctx.workspaceList = [{id:999,name:'Keep'}];
  const result = await f.restore();
  assert.equal(result.ok,true); assert.equal(result.skippedCount,0);
  const folder = f.ctx.favorites.find(x=>x.type==='folder');
  assert.equal(folder.title,payload.favorites[0].title);
  const linkRecord = f.ctx.favorites.find(x=>x.url===payload.favorites[1].url);
  assert.equal(linkRecord.folderId,folder.id); assert.equal(linkRecord.title,payload.favorites[1].title);
  assert.equal(f.ctx.favorites.length,3); assert.ok(f.ctx.favorites.some(x=>x.url==='https://existing.test/'));
  assert.deepEqual(f.ctx.logins[1],payload.logins[0]);
  assert.deepEqual(f.ctx.watchLater,payload.watchLater); assert.deepEqual(f.ctx.videoPrefs,{}); // the samples hold "speed" and a volume of 42, which no Sultan ever wrote (see backup-foreign-sites.js)
  assert.deepEqual(f.ctx.ownRules,payload.ownRules||[]); assert.deepEqual(f.ctx.settings.filterLists,payload.ownLists||[]);
  assert.deepEqual(f.ctx.autofillData,payload.autofill||{addresses:[],cards:[]});
  assert.deepEqual(f.ctx.sidePanels,payload.sidePanels||[]); assert.deepEqual(f.ctx.pinnedTabs,payload.pinnedTabs||[]);
  const names = release.full ? ['Keep','Project','Project','Research'] : [];
  assert.deepEqual(f.ctx.workspaceList.map(x=>x.name),names);
  assert.equal(new Set(f.ctx.workspaceList.map(x=>x.id)).size,names.length);
  assert.ok(f.ctx.workspaceList.every(x=>Number.isInteger(x.id)&&x.id>0&&x.id<1000));
  const before = fs.readFileSync(f.ctx.userFile('vault-fixture.json'));
  assert.equal((await f.restore()).ok,true);
  assert.deepEqual(fs.readFileSync(f.ctx.userFile('vault-fixture.json')),before);
});


test('backup export reports a disconnected destination, preserves previous backup and can retry', async t=>{
  const f=fixture(t), folder=path.join(f.root,'removable');
  fs.mkdirSync(folder);
  f.ctx.readAuth=()=>auth;
  const auth=require('../password').makeRecord(password);
  const file=path.join(folder,'backup.sultanbackup');
  const previous=sealBackup(password,{app:'Sultan',version:1,favorites:[link('old')]});
  fs.writeFileSync(file,previous);f.pick(file);f.ctx.favorites=[link('new')];
  let blocked=true;
  replace(t,fs,'fsyncSync',old=>function(fd){
    if(blocked)throw fail('ENODEV');
    return old.call(this,fd);
  });
  const result=await f.handlers['backup:export']({},password);
  assert.equal(result.ok,false);assert.match(result.error,/folder/i);
  assert.deepEqual(fs.readFileSync(file),previous);
  assert.deepEqual(fs.readdirSync(folder),['backup.sultanbackup']);
  blocked=false;
  assert.equal((await f.handlers['backup:export']({},password)).ok,true);
  assert.deepEqual(require('../password').openBackup(password,fs.readFileSync(file)).favorites,[link('new')]);
});

test('sync disconnect during staged file flush leaves local data and old peer copy, then retries',async t=>{
  const f=fixture(t), folder=temp(t);
  assert.equal((await f.start(folder)).ok,true);
  const file=f.file(), before=fs.readFileSync(file);
  f.ctx.favorites=[link('offline')];let blocked=true;
  replace(t,fs.promises,'open',old=>async function(p,...args){
    const fd=await old.call(this,p,...args);
    if(blocked&&p.startsWith(folder+path.sep)&&p.endsWith('.tmp'))fd.sync=async()=>{throw fail('ENODEV');};
    return fd;
  });
  assert.equal((await f.host.syncNow()).ok,false);
  assert.match(f.status().error,/sync folder/i);
  assert.deepEqual(f.ctx.favorites,[link('offline')]);assert.deepEqual(fs.readFileSync(file),before);
  blocked=false;
  assert.equal((await f.host.syncNow()).ok,true);assert.equal(f.status().error,'');
  assert.deepEqual(sync.open(f.ctx.syncData.code,fs.readFileSync(file)),f.ctx.syncData.state);
});
