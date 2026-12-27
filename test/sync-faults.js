'use strict';
// Fault injection around the real folder-sync handlers and encrypted files. Local vault owner and Electron are simulated.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const crypto = require('node:crypto'), Module = require('node:module');
const sync = require('../sync');
const HOUR = 3600000, DAY = 24 * HOUR, START = 1704067200000;
const login = (i, updated = START + i, suffix = 'initial') => ({ origin: 'https://service-' + Math.floor(i / 5) + '.example.test', username: 'test-' + i, password: 'invented-' + i + '-' + suffix, updated });
const key = l => JSON.stringify([l.origin, l.username]);
const map = list => new Map(list.map(l => [key(l), l]));
const copy = structuredClone;
function fixture(root, name, initial = []) {
  const local = path.join(root, name); fs.mkdirSync(local);
  let picked;
  const handlers = {}, ctx = {
    fromUI: () => true, mode: 'real', vaultKey: crypto.randomBytes(32), unlocked: {}, vaultBroken: false,
    favorites: [], logins: copy(initial), watchLater: [], ownRules: [], settings: { filterLists: [] },
    videoPrefs: {}, autofillData: { addresses: [], cards: [] }, sidePanels: [], pinnedTabs: [], workspaceList: [], savedTabs: [], syncData: null,
    isWebUrl: s => /^https?:\/\//.test(s), T: s => s, userFile: name => path.join(local, name),
    writeFileSafe(file, data) { fs.writeFileSync(file + '.tmp', data); fs.renameSync(file + '.tmp', file); },
    saveVault() {
      this.saved = copy({ logins: this.logins, syncData: this.syncData });
      this.writeFileSafe(path.join(local, 'local.json'), JSON.stringify(this.saved));
    },
    takeFilters(rules, lists) { this.ownRules = rules; this.settings.filterLists = lists; },
  };
  const loader = Module._load; let host;
  try {
    Module._load = function (n, ...args) {
      if (n === 'electron') return { app: {}, dialog: { showOpenDialog: async () => ({ filePaths: [picked] }) }, ipcMain: { handle: (name, fn) => handlers[name] = fn, on() {} } };
      if (n === './extension-host') return () => ({ startExtensions() {} });
      return loader.call(this, n, ...args);
    };
    for (const f of ['../backup-sync', '../folder-sync']) delete require.cache[require.resolve(f)];
    host = require('../backup-sync')(ctx);
  } finally { Module._load = loader; }
  return { name, local, ctx, host, start(folder, code) { picked = folder; return handlers['sync:start']({}, code); },
    file: () => path.join(ctx.syncData.folder, 'sultan-' + ctx.syncData.id + '.sultansync') };
}
function exact(pc, expected) {
  const got = map(pc.ctx.logins);
  assert.equal(got.size, pc.ctx.logins.length, pc.name + ' no duplicates');
  assert.equal(got.size, expected.size, pc.name + ' exact count');
  for (const [k,v] of expected) assert(require('node:util').isDeepStrictEqual(got.get(k),v), pc.name + ' differs at synthetic login key ' + k);
  assert.equal(pc.ctx.syncData.deferred.length, 0, 'no unsynced-capacity backlog');
  assert.deepEqual(map(pc.ctx.saved.logins), expected, 'persisted owner exact records');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(pc.local, 'local.json'),'utf8')).logins, pc.ctx.saved.logins, 'owner disk snapshot equals acknowledged state');
}
const codeError = name => Object.assign(new Error('simulated cloud '+name), { code:name });
function faultOn(folder, peerFile, ownFile, step, errorCode) {
  const pro = fs.promises, originals = { readdir:pro.readdir, open:pro.open, rename:fs.renameSync, unlink:pro.unlink };
  let hits = 0, peerStat = 0;
  const fail = () => { hits++; throw codeError(errorCode); };
  pro.readdir = async (...a) => {if (a[0]===folder && step==='enumerate') fail(); return originals.readdir(...a);};
  pro.open = async (file, flags, ...a) => {
    const peer = file===peerFile, own = file===ownFile, staged = file.startsWith(ownFile+'.') && flags==='wx';
    if ((peer && step==='peer-open') || (own && step==='own-read') || (staged && step==='stage-open')) fail();
    const fd = await originals.open(file, flags, ...a);
    if (!peer && !staged) return fd;
    return {
      async stat(...a) {
        if(peer && ((++peerStat===1 && step==='peer-stat-before') || (peerStat===2 && step==='peer-stat-after'))) fail();
        return fd.stat(...a);
      },
      async read(...a) { if(peer && step==='peer-read') fail(); return fd.read(...a); },
      async writeFile(bytes,...a) {
        if(staged && step==='stage-write') { await fd.writeFile(bytes.subarray(0,Math.floor(bytes.length/2)),...a); fail(); }
        return fd.writeFile(bytes,...a);
      },
      async sync() { if(staged && step==='stage-flush') fail(); return fd.sync(); },
      async close() {
        await fd.close();
        if((peer && step==='peer-close') || (staged && step==='stage-close')) fail();
      },
    };
  };
  fs.renameSync = (from,to) => { if(to===ownFile && step==='publish') fail(); return originals.rename(from,to); };
  return { hits:()=>hits, restore(){pro.readdir=originals.readdir;pro.open=originals.open;fs.renameSync=originals.rename;} };
}
const cases = [
 ...['enumerate','peer-open','peer-stat-before','peer-read','peer-stat-after','peer-close','stage-open','stage-write','stage-flush','stage-close','publish'].map(s=>['missing folder',s,'ENOENT']),
 ...['stage-open','stage-write','stage-flush','stage-close','publish'].map(s=>['full folder',s,'ENOSPC']),
 ...['stage-open','stage-write','stage-flush','publish'].map(s=>['read-only folder',s,'EROFS']),
 ['missing own copy','own-read','ENOENT'],
 ['half-written peer','truncate-peer',null],
 ['zero-filled peer','zeros-peer',null],
];
for (const [kind,step,errorCode] of cases) test(kind+' / '+step, {timeout: 20000}, async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-sync-faults-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const folder=path.join(root,'cloud');fs.mkdirSync(folder);
  const old=process.env.SULTAN_DIALOG_PATH;delete process.env.SULTAN_DIALOG_PATH;
  t.after(()=>{if(old===undefined)delete process.env.SULTAN_DIALOG_PATH;else process.env.SULTAN_DIALOG_PATH=old;});
  const initial=Array.from({length:24},(_,i)=>login(i)), a=fixture(root,'A',initial), b=fixture(root,'B'), c=fixture(root,'C');
  const clean=async(pc,fn=()=>pc.host.syncNow())=>{const r=await fn();assert.equal(r.ok,true);assert.equal(r.status.error,'');};
  await clean(a,()=>a.start(folder)); const code=a.ctx.syncData.code;
  await clean(b,()=>b.start(folder,code)); await clean(c,()=>c.start(folder,code));
  for(const pc of [a,b,c]) exact(pc,map(initial));
  // Peers each acknowledge different edits before the failing PC tries its round.
  const rowB=login(50,START+50,'B-new'), rowC=login(51,START+51,'C-new'), rowA=login(52,START+52,'A-new');
  c.ctx.logins.push(rowC);c.ctx.saveVault();await clean(c);
  b.ctx.logins.push(rowB);b.ctx.logins=b.ctx.logins.filter(l=>key(l)!==key(initial[0]));b.ctx.saveVault();await clean(b);
  if(step!=='own-read'){a.ctx.logins.push(rowA);a.ctx.saveVault();}
  const originalA=map(a.ctx.logins), beforeB=map(b.ctx.logins), beforeC=map(c.ctx.logins), beforeFile=fs.readFileSync(a.file());
  const wanted=map(initial.slice(1).concat(rowB,rowC,step==='own-read'?[]:[rowA]));
  if(step==='own-read'){ // bring A up to date then fail only the no-op self-copy verification
    await clean(a); await clean(a); await clean(a); assert.deepEqual(map(a.ctx.logins),wanted);
  }
  let guard;
  if(step==='truncate-peer'||step==='zeros-peer'){
    const bytes=fs.readFileSync(b.file());fs.writeFileSync(b.file(),step==='truncate-peer'?bytes.subarray(0,bytes.length>>1):Buffer.alloc(bytes.length));
    // C has not seen B's change; A must refuse the broken copy and retry later.
  }else guard=faultOn(folder,b.file(),a.file(),step,errorCode);
  let result;
  try { result=await a.host.syncNow(); } finally {guard?.restore();}
  if(guard) assert(guard.hits()>0,'fault was reached');
  if(step==='own-read'){assert.equal(result.ok,true);assert.equal(result.status.error,'');}
  else if(step.startsWith('peer-')||step.endsWith('-peer')){assert.equal(result.ok,true);assert.notEqual(result.status.error,'');}
  else {assert.equal(result.ok,false);assert.equal(typeof result.error,'string');}
  // A is either on the old acknowledged state or the complete merge, never a partial or empty vault.
  const stateA=map(a.ctx.logins);
  if(step==='own-read') exact(a,wanted);
  else if(step==='publish') exact(a,wanted);
  else if(step.startsWith('peer-')||step.endsWith('-peer')) exact(a,map(initial.concat(rowC,rowA)));
  else exact(a,originalA);
  exact(b,beforeB);exact(c,beforeC);
  assert.deepEqual(stateA,map(a.ctx.saved.logins));
  assert(fs.readdirSync(folder).every(n=>!n.endsWith('.tmp')),'no staged files after failure');
  if(step!=='own-read'&&!step.startsWith('peer-')&&!step.endsWith('-peer'))assert(fs.readFileSync(a.file()).equals(beforeFile),'prior published encrypted file intact');
  // Each PC gets one healthy round; B must repair its own corrupt file, if any.
  await clean(b);await clean(a);await clean(c);await clean(b);
  for(const pc of [a,b,c]){
    exact(pc,wanted);const decoded=sync.open(code,fs.readFileSync(pc.file()));
    const persisted=Object.values(decoded).filter(v=>v[1]&&v[1].origin&&Object.hasOwn(v[1],'username')).map(v=>v[1]);
    assert.deepEqual(map(persisted),wanted,'exact published encrypted data');
  }
});
