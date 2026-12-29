// Not run in the real app. Actual backup IPC/encryption and local files,
// plus a simulated settings-view surface; no real user data or network.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { openBackup, passwordRecord } = require('../password');
const replaceFile = require('../replace-file');

test('verified export only, persistence, failed/canceled export, decoy, lock, erase and authentication', async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-351-habit-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const file = path.join(temp, 'backup.sultanbackup'), marker = path.join(temp, 'backup-status.bin');
  const handlers = {}, password = 'synthetic password only', key = Buffer.alloc(32, 7);
  const auth = passwordRecord(password, key);
  let picked = file, cancel = false, onPick = () => {}, failMarker = false;
  const ctx = { unlocked: Symbol(), mode: 'real', vaultKey: key, vaultBroken: false,
    favorites: [{ url: 'https://synthetic.invalid/', title: 'Example' }], logins: [], watchLater: [],
    settings: { filterLists: [] }, ownRules: [], videoPrefs: {}, autofillData: { addresses: [], cards: [] },
    sidePanels: [], pinnedTabs: [], workspaceList: [], savedTabs: [], syncData: null,
    userFile: name => path.join(temp, name), fromUI: e => e === 'UI', T: s => s, readAuth: () => auth,
    isWebUrl: () => true, saveVault() {}, takeFilters() {},
    writeFileSafe(file, data) {
      if (failMarker && file === marker) throw Error('disk full');
      const fd = fs.openSync(file + '.tmp', 'w');
      try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      replaceFile(file + '.tmp', file);
    }
  };
  const electron = { app: { getPath: () => temp }, ipcMain: { handle: (name, fn) => handlers[name] = fn },
    dialog: { showSaveDialog: async () => { onPick(); return { canceled: cancel, filePath: picked }; },
      showOpenDialog: async () => ({ canceled: cancel, filePaths: [picked] }) }
  };
  const load = name => {
    if (name === 'electron') return electron;
    if (name === './extension-host') return () => ({ startExtensions() {} });
    if (name === './folder-sync') return () => ({ syncSoon() {}, syncNow() {} });
    return name.startsWith('.') ? require(path.join(__dirname, '..', name)) : require(name);
  };
  const init = () => new Function('module', 'require', 'process', fs.readFileSync(path.join(__dirname, '..', 'backup-sync.js'), 'utf8'))(
    { set exports(fn) { fn(ctx); } }, load, { env: {} });
  init();
  const status = (e = 'UI') => handlers['backup:status'](e);
  const save = (pass = password) => handlers['backup:export']('UI', pass);
  assert.deepEqual(status(), { ok: true, at: null });
  assert.deepEqual(status('webview'), { ok: false });
  assert.equal((await save('wrong synthetic password')).ok, false);
  assert(!fs.existsSync(marker));
  cancel = true;
  assert((await save()).cancelled);
  assert(!fs.existsSync(marker));
  cancel = false;
  picked = path.join(temp, 'absent', 'backup.sultanbackup');
  assert.equal((await save()).ok, false);
  assert(!fs.existsSync(marker));
  picked = file;
  const first = Date.now();
  assert((await save()).statusSaved);
  const stamp = status().at;
  assert(stamp >= first && stamp <= Date.now());
  const encrypted = fs.readFileSync(marker), backup = fs.readFileSync(file);
  assert.equal(encrypted.length, 36);
  const plain = openBackup(password, backup);
  assert.deepEqual(plain.favorites, ctx.favorites);
  assert(!Object.keys(plain).some(k => /status|habit|lastBackup/i.test(k)));
  init(); // new handler closure, same profile and vault key
  assert.equal(status().at, stamp);
  cancel = true;
  assert((await save()).cancelled);
  assert.deepEqual(fs.readFileSync(marker), encrypted);
  cancel = false;
  onPick = () => { ctx.unlocked = Symbol(); };
  assert.equal((await save()).ok, false);
  assert.deepEqual(fs.readFileSync(marker), encrypted);
  assert.deepEqual(fs.readFileSync(file), backup);
  onPick = () => {};
  ctx.mode = 'decoy';
  assert.deepEqual(status(), { ok: false });
  assert.equal((await save()).ok, false);
  ctx.mode = 'real'; ctx.vaultBroken = true;
  assert.deepEqual(status(), { ok: false });
  assert.equal((await save()).ok, false);
  ctx.vaultBroken = false; ctx.unlocked = null;
  assert.deepEqual(status(), { ok: false });
  ctx.unlocked = Symbol();
  const restore = await handlers['backup:import']('UI', password);
  assert(restore.ok);
  assert.equal(status().at, stamp);
  failMarker = true;
  const stillSaved = await save();
  assert(stillSaved.ok && stillSaved.statusSaved === false);
  assert.equal(status().at, stamp);
  failMarker = false;
  // A new vault key cannot read a stale marker, even if a physical erase fails.
  ctx.vaultKey = Buffer.alloc(32, 9);
  assert.deepEqual(status(), { ok: true, at: null });
  ctx.vaultKey = key;
  fs.writeFileSync(marker, Buffer.from(encrypted).fill(0, 0, 3));
  assert.deepEqual(status(), { ok: true, at: null });
  fs.writeFileSync(marker, encrypted);
  // Simulate the owner-provided wipe-list entries (native wipe not exercised).
  fs.unlinkSync(marker);
  assert.deepEqual(status(), { ok: true, at: null });
});

test('settings status strings and stale or unavailable response handling', async () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'ui-settings.js'), 'utf8');
  const start = source.indexOf('  const bkHabit ='), end = source.indexOf('  const plural =', start);
  assert(start >= 0 && end > start);
  const fake = { hidden: true, textContent: '', isConnected: true };
  const window = { sultan: { backupStatus: async () => ({ ok: true, at: null }) } };
  const harness = new Function('el', 'window', 'T', 'SULTAN_LANG', "let mode = 'real';\n" + source.slice(start, end) + '\nreturn {refreshBackupHabit, setMode: value => mode = value};')(() => fake, window, s => s, 'en');
  await harness.refreshBackupHabit();
  assert.equal(fake.textContent, 'No backup saved yet on this PC');
  assert.equal(fake.hidden, false);
  window.sultan.backupStatus = async () => ({ ok: true, at: Date.now() - 3 * 86400000 });
  await harness.refreshBackupHabit();
  assert.match(fake.textContent, /^Last backup: /);
  assert(!fake.textContent.includes('fresh'));
  window.sultan.backupStatus = async () => ({ ok: true, at: Date.now() - 31 * 86400000 });
  await harness.refreshBackupHabit();
  assert.match(fake.textContent, /Save a fresh backup\./);
  let resolve;
  window.sultan.backupStatus = () => new Promise(r => resolve = r);
  const pending = harness.refreshBackupHabit();
  harness.setMode('decoy');
  resolve({ ok: true, at: Date.now() });
  await pending;
  assert(fake.hidden);
  assert.equal(fake.textContent, '');
});
