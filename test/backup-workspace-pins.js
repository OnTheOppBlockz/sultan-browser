'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const root = path.join(__dirname, '..');
const url = 'https://example.test/';
const pin = (ws, title = 'Account') => ({ url, title, ...(ws ? { ws } : {}) });
const ws = (id, name, own = true) => ({ id, name, ...(own ? { own } : {}) });
const make = (workspaces = [], pins = []) => ({ favorites: [], logins: [], watchLater: [], ownRules: [], ownLists: [], videoPrefs: {}, autofill: { addresses: [], cards: [] }, sidePanels: [], pinnedTabs: pins, workspaces, savedTabs: [] });
function load(file = path.join(root, 'backup-sync.js')) {
  const local = createRequire(path.join(root, 'backup-sync.js'));
  // Only test-local Electron/host substitutes. The merge, files and encryption are production code.
  const handlers = {}, password = 'local-backup-test-password', keys = local('./password');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-pin-test-'));
  const backup = path.join(folder, 'backup.sultanbackup');
  const ctx = { vaultKey: true, mode: 'real', unlocked: {}, fromUI: () => true, isWebUrl: u => /^https?:\/\//.test(u), T: x => x, saveVault() {}, readAuth: () => auth,
    settings: { filterLists: [] }, favorites: [], logins: [], watchLater: [], ownRules: [], videoPrefs: {}, autofillData: { addresses: [], cards: [] }, sidePanels: [], pinnedTabs: [], workspaceList: [], savedTabs: [], syncData: null };
  const auth = keys.makeRecord(password);
  const electron = { app: { getPath: () => folder }, ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, dialog: { showSaveDialog: async () => ({ filePath: backup }), showOpenDialog: async () => ({ filePaths: [backup] }) } };
  const module = { exports: {} };
  const req = name => name === 'electron' ? electron : ['./extension-host','./folder-sync'].includes(name) ? () => ({}) : local(name);
  vm.runInThisContext('(function(require,module,exports){'+fs.readFileSync(file,'utf8')+'\n})')(req,module,module.exports);
  module.exports(ctx);
  return { ctx, backup, keys, password, merge: async data => { fs.writeFileSync(backup, keys.sealBackup(password, data)); return handlers['backup:import']({}, password); }, export: async () => { const r = await handlers['backup:export']({}, password); assert.equal(r.ok,true); return keys.openBackup(password,fs.readFileSync(backup)); }, clean: () => fs.rmSync(folder,{recursive:true,force:true}) };
}
async function using(fn) { const h = load(); try { await fn(h); } finally { h.clean(); } }
test('remap workspace IDs, keep same URL separately and restore idempotently', () => using(async h => {
  h.ctx.workspaceList.push(ws(2,'Existing'),ws(9,'Work'));
  h.ctx.pinnedTabs.push(pin(0,'Main'));
  const data = make([ws(2,'Work'),ws(3,'Other')],[pin(0,'Main'),pin(2),pin(3)]);
  assert.equal((await h.merge(data)).ok,true);
  assert.deepEqual(h.ctx.pinnedTabs,[pin(0,'Main'),pin(9),pin(10)]);
  assert.equal((await h.merge(data)).summary.new,0);
  assert.equal(h.ctx.workspaceList.length,3); assert.equal(h.ctx.pinnedTabs.length,3);
}));
test('same name and different sign-in mode never substitutes shared space', () => using(async h => {
  h.ctx.workspaceList.push(ws(1,'Work',false));
  await h.merge(make([ws(1,'Work')],[pin(1)]));
  assert.deepEqual(h.ctx.workspaceList,[ws(1,'Work',false),ws(2,'Work')]);
  assert.deepEqual(h.ctx.pinnedTabs,[pin(2)]);
}));
test('missing, duplicate and full workspace mappings skip pins, never Main', () => using(async h => {
  h.ctx.workspaceList.push(...Array.from({length:7},(_,i)=>ws(i+1,'Space '+i)));
  const result = await h.merge(make([ws(80,'No slot'),ws(90,'Space 0'),ws(90,'Space 1')],[pin(80),pin(90),pin(100),pin(0,'Main')]));
  assert.deepEqual(h.ctx.pinnedTabs,[pin(0,'Main')]); assert.equal(result.skipped.pinnedTabs,3);
}));
test('same-named own workspaces match separately and pin limit is global', () => using(async h => {
  h.ctx.workspaceList.push(ws(5,'Work'),ws(9,'Work'));
  h.ctx.pinnedTabs.push(...Array.from({length:19},(_,i)=>({url:url+i,title:'Pin'})));
  const data = make([ws(1,'Work'),ws(2,'Work')],[pin(1),pin(2)]);
  const result = await h.merge(data); assert.deepEqual(h.ctx.pinnedTabs.at(-1),pin(5)); assert.equal(result.skipped.pinnedTabs,1);
}));
test('encrypted export leaves legacy pin list readable; new reader restores all', () => using(async h => {
  h.ctx.workspaceList.push(ws(3,'Two')); h.ctx.pinnedTabs.push(pin(0,'Main'),pin(3));
  const data = await h.export(); assert.equal(data.version,1); assert.deepEqual(data.pinnedTabs,[pin(0,'Main')]); assert.deepEqual(data.workspacePins,[pin(3)]);
  h.ctx.workspaceList.length=0; h.ctx.pinnedTabs.length=0;
  assert.equal((await h.merge(data)).ok,true); assert.deepEqual(h.ctx.pinnedTabs,[pin(0,'Main'),pin(1)]);
  // Optional actual legacy merge code, using a local git archive of v3.2.0.
  if(process.env.SULTAN_OLD_ROOT) { const old = load(path.join(process.env.SULTAN_OLD_ROOT,'backup-sync.js')); try { assert.equal((await old.merge(data)).ok,true); assert.deepEqual(old.ctx.pinnedTabs,[pin(0,'Main')]); const oldData=await old.export(); h.ctx.pinnedTabs.length=0; h.ctx.workspaceList.length=0; assert.equal((await h.merge(oldData)).ok,true); assert.deepEqual(h.ctx.pinnedTabs,[pin(0,'Main')]); } finally { old.clean(); } }
}));
