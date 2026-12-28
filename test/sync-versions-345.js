'use strict';
// Offline integration test. Run with node test/sync-versions-345.js v3.2.0
// or v3.3.0. Requires the local git tag (no fetch); SULTAN_OLD_SOURCE and
// SULTAN_CURRENT_SOURCE can point to already materialized source trees.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const tag = process.argv[2] || 'v3.2.0';
assert(['v3.2.0', 'v3.3.0'].includes(tag));
const root = path.resolve(process.env.SULTAN_CURRENT_SOURCE || path.join(__dirname, '..'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-345-sync-'));
const files = ['backup-sync.js', 'folder-sync.js', 'sync.js', 'password.js', 'replace-file.js', 'filter-lists.js', 'bookmarks.js', 'saved-tabs.js', 'tab-restore.js'];
const url = n => 'https://' + n + '.invalid/';
const clone = structuredClone;
function oldSource() {
  if (process.env.SULTAN_OLD_SOURCE) return path.resolve(process.env.SULTAN_OLD_SOURCE);
  const old = path.join(tmp, 'old');
  fs.mkdirSync(old);
  for (const f of files) fs.writeFileSync(path.join(old, f), execFileSync('git', ['show', tag + ':' + f], { cwd: root, maxBuffer: 2 * 1024 * 1024 }));
  return old;
}
function pc(source, name, folder) {
  const handlers = {}, dir = path.join(tmp, name);
  fs.mkdirSync(dir);
  const ipc = { handle: (n, f) => { assert(!handlers[n], n); handlers[n] = f; } };
  const ctx = { unlocked: {}, mode: 'real', vaultKey: crypto.randomBytes(32), vaultBroken: false,
    favorites: [], logins: [], watchLater: [], ownRules: [], settings: { filterLists: [], localChoice: name },
    videoPrefs: {}, autofillData: { addresses: [], cards: [] }, sidePanels: [], pinnedTabs: [],
    workspaceList: [], savedTabs: [], syncData: null, keptHistory: [], spaceData: {},
    fromUI: () => true, T: s => s, userFile: n => path.join(dir, n),
    writeFileSafe: (p, value) => fs.writeFileSync(p, value),
    takeFilters: () => {},
    // Actual encrypted IO for the fixture; not the main.js vault format.
    saveVault() { fs.writeFileSync(path.join(dir, 'fixture-state'), require(path.join(source, 'sync.js')).seal(ctx.vaultKey, ctx.syncData)); }
  };
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    const req = n => {
      if (n === 'electron') return { app: {}, ipcMain: ipc, dialog: { showOpenDialog: async () => ({ filePaths: [folder] }) } };
      if (n === './extension-host') return () => ({ startExtensions() {} });
      if (n.startsWith('.')) return load(path.join(path.dirname(file), n.endsWith('.js') ? n : n + '.js'));
      return require(n);
    };
    new Function('module','exports','require','process','setInterval','setTimeout', fs.readFileSync(file, 'utf8'))(
      mod, mod.exports, req, { env: {} }, () => ({ unref() {} }), () => ({ unref() {} }));
    return mod.exports;
  }
  const api = load(path.join(source, 'backup-sync.js'))(ctx);
  const call = (n, ...args) => handlers[n]({}, ...args);
  async function now() { const got = await api.syncNow(); assert(got.ok, JSON.stringify(got)); return got; }
  return { ctx, call, now, source };
}
const set = (name, value, at) => ({ name, at, tabs: [{ url: url(value), title: value }] });
const local = c => clone({ choice: c.settings.localChoice, keptHistory: c.keptHistory, workspaceList: c.workspaceList, spaceData: c.spaceData, pinnedTabs: c.pinnedTabs });
const seen = c => ({ favorites: c.favorites.map(x => [x.url,x.title]), logins: c.logins.map(x => [x.origin,x.username,x.password]), later: c.watchLater.map(x=>x.url), rules: c.ownRules, lists: c.settings.filterLists, sets: c.savedTabs.map(x=>[x.name,x.tabs[0].url]) });
const pause = () => new Promise(resolve => setTimeout(resolve, 15));
async function run() {
  const folder = path.join(tmp, 'sync'); fs.mkdirSync(folder);
  const a = pc(root, 'newer', folder), b = pc(oldSource(), 'older', folder);
  const A = a.ctx, B = b.ctx, at = Date.now() - 1000;
  A.favorites = [{ url:url('bookmark'), title:'first' }];
  A.logins = [{ origin:url('login'), username:'fictional', password:'invented', updated:at }];
  A.watchLater = [{ url:url('later'), title:'Later', added:at }];
  A.ownRules = ['||ads.invalid^']; A.settings.filterLists = [url('list')+'filters.txt'];
  A.savedTabs = [set('Saved','tab-one',at)];
  A.keptHistory=[{url:url('history-a')}]; B.keptHistory=[{url:url('history-b')}];
  A.workspaceList=[{id:1,name:'only A',own:true},{id:2,name:'shared A'}]; B.workspaceList=[{id:3,name:'only B',own:true}];
  A.spaceData={1:{storage:{[url('space')]:{items:{k:'fictional'}}}}};
  B.spaceData={3:{storage:{[url('other')]:{items:{k:'fictional B'}}}}};
  A.pinnedTabs=[{url:url('pin-a'),ws:1}]; B.pinnedTabs=[{url:url('pin-b'),ws:3}];
  const la=local(A), lb=local(B);
  assert((await a.call('sync:start')).ok); assert((await b.call('sync:start',A.syncData.code)).ok);
  assert.deepEqual(seen(A),seen(B)); assert.deepEqual(local(A),la); assert.deepEqual(local(B),lb);
  console.log('PASS initial import + local-only fields');
  await pause(); B.favorites[0].title='changed by older'; B.logins[0].password='changed fictional'; B.logins[0].updated=Date.now();
  B.savedTabs=[set('Saved','tab-two',Date.now())]; B.ownRules.push('||another.invalid^');
  await b.now(); await a.now(); assert.deepEqual(seen(A),seen(B)); assert.equal(A.logins[0].password,'changed fictional'); assert.equal(A.savedTabs[0].tabs[0].url,url('tab-two'));
  console.log('PASS older edits reach newer');
  await pause(); A.favorites.push({url:url('newer-extra'),title:'added by newer'}); A.logins.push({origin:url('extra-login'),username:'fictional',password:'more invented',updated:Date.now()}); A.savedTabs.push(set('Extra','extra-tab',Date.now())); A.settings.filterLists.push(url('extra-list')+'filters.txt');
  await a.now(); await b.now(); assert.deepEqual(seen(A),seen(B)); assert(B.favorites.some(x=>x.url===url('newer-extra')));
  await pause(); B.favorites=B.favorites.filter(x=>x.url!==url('newer-extra')); B.logins=B.logins.filter(x=>x.origin!==url('extra-login')); B.savedTabs=B.savedTabs.filter(x=>x.name!=='Extra'); B.settings.filterLists=B.settings.filterLists.filter(x=>!x.includes('extra-list')); await b.now(); await a.now(); assert.deepEqual(seen(A),seen(B)); assert.equal(A.favorites.length,1); assert.equal(A.savedTabs.length,1);
  console.log('PASS newer additions and older deletions');
  // Simultaneous conflicting edits by both PCs; convergence after turns.
  await pause(); A.favorites[0].title='A change'; A.savedTabs=[set('Saved','a-choice',Date.now())];
  await pause(); B.favorites[0].title='B change'; B.savedTabs=[set('Saved','b-choice',Date.now())];
  await a.now(); await b.now(); await a.now(); await b.now();
  assert.deepEqual(seen(A),seen(B)); assert.equal(A.savedTabs[0].tabs[0].url,url('b-choice'));
  console.log('PASS competing changes converge');
  const stale = fs.readFileSync(path.join(folder,'sultan-'+B.syncData.id+'.sultansync'));
  await pause(); A.favorites=[]; A.logins=[]; A.watchLater=[]; A.ownRules=[]; A.settings.filterLists=[]; A.savedTabs=[];
  await a.now(); await b.now(); await a.now(); assert.deepEqual(seen(A),seen(B));
  assert(Object.values(seen(B)).every(list=>list.length===0));
  fs.writeFileSync(path.join(folder,'archived.sultansync (1)'),stale);
  await b.now(); await a.now(); assert(Object.values(seen(A)).every(list=>list.length===0)); assert.deepEqual(seen(A),seen(B));
  console.log('PASS established peers keep deletions despite stale conflict copy');
  // Local-only values can be edited/deleted independently while sync continues.
  A.keptHistory=[]; A.workspaceList=[]; A.spaceData={}; A.pinnedTabs=[]; A.settings.localChoice='new A';
  B.keptHistory.push({url:url('extra-history')}); B.workspaceList[0].name='edited B'; B.pinnedTabs=[];
  const aa=local(A), bb=local(B); await a.now(); await b.now();
  assert.deepEqual(local(A),aa); assert.deepEqual(local(B),bb);
  console.log('PASS independent history/settings/workspaces/own sign-ins/pins');
  // A new cloud conflict file must actually be read, not only ignored.
  const source = require(path.join(b.source,'sync.js'));
  const r = source.stamp(B.syncData.state,{favorites:[{url:url('conflict'),title:'Conflict copy'}],logins:[],watchLater:[],ownRules:[],ownLists:[],savedTabs:[]},Date.now());
  fs.writeFileSync(path.join(folder,'fresh.sultansync-cloud conflict'),source.seal(B.syncData.code,r));
  await a.now(); assert(A.favorites.some(x=>x.url===url('conflict'))); await b.now();
  assert.deepEqual(seen(A),seen(B)); console.log('PASS fresh supported conflict suffix imported');
  console.log(tag + ' seven integration cases PASS');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
