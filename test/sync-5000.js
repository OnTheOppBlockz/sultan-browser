'use strict';
// Three simulated PCs, real encrypted sync files and actual backup/sync IPC handlers.
// Electron dialog/session and local vault owner are substitutes. No real profile/app.
// node --expose-gc --test test/sync-5000.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const crypto = require('node:crypto'), Module = require('node:module');
const { performance } = require('node:perf_hooks'), sync = require('../sync');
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
    saveVault() { this.saved = copy({ logins: this.logins, syncData: this.syncData }); },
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
  return { name, ctx, host, start(folder, code) { picked = folder; return handlers['sync:start']({}, code); },
    file: () => path.join(ctx.syncData.folder, 'sultan-' + ctx.syncData.id + '.sultansync') };
}
function exact(pc, expected) {
  const got = map(pc.ctx.logins);
  assert.equal(got.size, pc.ctx.logins.length, pc.name + ' no duplicates');
  assert.equal(got.size, expected.size, pc.name + ' exact count');
  for (const [k,v] of expected) assert(require('node:util').isDeepStrictEqual(got.get(k),v), pc.name + ' differs at synthetic login key ' + k);
  assert.equal(pc.ctx.syncData.deferred.length, 0, 'no unsynced-capacity backlog');
  assert.equal(pc.ctx.saved.logins.length, expected.size, 'persisted owner snapshot count');
}
const mem = () => { const m = process.memoryUsage(); return { rss: m.rss, heap: m.heapUsed }; };
const mib = x => Math.round(x / 1048576 * 10) / 10;
test('5000 records, three PCs, month-offline PC, slow/fast clocks, durable tombstones', { timeout: 50000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-sync-5000-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, 'shared'); fs.mkdirSync(folder);
  const oldEnv = process.env.SULTAN_DIALOG_PATH; delete process.env.SULTAN_DIALOG_PATH;
  t.after(() => { if (oldEnv === undefined) delete process.env.SULTAN_DIALOG_PATH; else process.env.SULTAN_DIALOG_PATH = oldEnv; });
  const expected = map(Array.from({ length: 5000 }, (_,i) => login(i)));
  const a = fixture(root, 'A', [...expected.values()]), b = fixture(root, 'B'), c = fixture(root, 'C');
  global.gc?.();
  const metrics = [], before = mem(), overall = performance.now(), wall = Date.now;
  let now = START + 10 * HOUR;
  const call = async (label, pc, time, fn) => {
    Date.now = () => time;
    const start = performance.now(), initial = mem();
    try {
      const result = await fn();
      assert.equal(result?.ok, true, label);
      assert.equal(result.status.error, '', label + ' clean folder');
      const final = mem();
      metrics.push({ label, pc: pc.name, ms: Math.round((performance.now() - start) * 10) / 10, heapDeltaMiB: mib(final.heap - initial.heap), rssMiB: mib(final.rss) });
      return result;
    } finally { Date.now = wall; }
  };
  const pass = (pc, skew = 0, label = 'sync') => call(label, pc, now + skew, () => pc.host.syncNow());
  await call('initial writer', a, now, () => a.start(folder));
  const code = a.ctx.syncData.code;
  await call('join fast B', b, now + HOUR, () => b.start(folder, code));
  await call('join slow C', c, now - HOUR, () => c.start(folder, code));
  for (const pc of [a,b,c]) exact(pc, expected);
  const cOffline = fs.readFileSync(c.file());
  now += 30 * DAY;
  function set(pc, i, updated, suffix) {
    const row = login(i, updated, suffix), k = key(row), ix = pc.ctx.logins.findIndex(l => key(l) === k);
    if (ix >= 0) pc.ctx.logins[ix] = row; else pc.ctx.logins.push(row);
    expected.set(k, row);
  }
  // C does not make a single sync call for one month; its stale published file remains.
  for (let i=0;i<200;i++) set(a,i,now,'A-updated');
  const gone = new Set(Array.from({length:200},(_,i)=>key(login(i+200))));
  a.ctx.logins = a.ctx.logins.filter(l => !gone.has(key(l)));
  for (const k of gone) expected.delete(k);
  for (let i=5000;i<5100;i++) set(a,i,now,'A-new');
  await pass(a,0,'A while C offline');
  await pass(b,HOUR,'fast B receives changes');
  for (let i=400;i<600;i++) set(b,i,now + HOUR,'B-updated');
  await pass(b,HOUR,'fast B writes');
  await pass(a,0,'A receives fast B');
  assert.equal(c.ctx.logins.length,5000);
  assert(fs.readFileSync(c.file()).equals(cOffline),'C has not published for a month');
  // New disjoint records created on C offline, with its one-hour slow clock.
  for (let i=5100;i<5200;i++) set(c,i,now-HOUR,'C-offline-new');
  await pass(c,-HOUR,'C returns after one month');
  await pass(a,0,'A receives C');
  await pass(b,HOUR,'B receives C');
  assert.equal(expected.size,5000);
  for (const pc of [a,b,c]) exact(pc, expected);
  // A genuinely newer edit by the slow PC *after it observed* fast B's revision.
  now += 2000;
  set(c,450,now-HOUR,'C-causal-edit');
  await pass(c,-HOUR,'slow causal edit');
  await pass(a,0,'A receives causal edit');
  await pass(b,HOUR,'B receives causal edit');
  for (const pc of [a,b,c]) exact(pc,expected);
  // Replay an authentic month-old file, in addition to the three live files.
  const replay = path.join(folder,'copied-month-old.sultansync'); fs.writeFileSync(replay,cOffline);
  for (const [pc,skew] of [[a,0],[b,HOUR],[c,-HOUR]]) { await pass(pc,skew,'replay stale'); exact(pc,expected); }
  fs.unlinkSync(replay);
  // A no-change pass must leave every login and ciphertext unchanged.
  for (const [pc,skew] of [[a,0],[b,HOUR],[c,-HOUR]]) {
    const bytes=fs.readFileSync(pc.file()); await pass(pc,skew,'quiescent'); exact(pc,expected);
    assert(fs.readFileSync(pc.file()).equals(bytes),'no-op writes no new ciphertext');
    const decoded=sync.open(code,bytes);
    assert.equal(Object.keys(decoded).filter(k=>k.startsWith('l:') && decoded[k][1]).length,5000);
    assert.equal(Object.keys(decoded).filter(k=>k.startsWith('l:') && decoded[k][1]===null).length,200);
  }
  const after = mem(), rssPeak = Math.max(mib(after.rss), ...metrics.map(m=>m.rssMiB));
  global.gc?.(); const retained = mem();
  console.log(JSON.stringify({ records: expected.size, tombstones: gone.size, passes: metrics.length,
    elapsedMs: Math.round(performance.now()-overall), minMs:Math.min(...metrics.map(m=>m.ms)),
    maxMs:Math.max(...metrics.map(m=>m.ms)), averageMs:Math.round(metrics.reduce((n,m)=>n+m.ms,0)/metrics.length*10)/10,
    rssInitialMiB:mib(before.rss),rssSampledPeakMiB:rssPeak,rssEndMiB:mib(after.rss),heapInitialMiB:mib(before.heap),heapEndMiB:mib(after.heap), heapAfterOptionalGcMiB:mib(retained.heap), metrics }));
});
