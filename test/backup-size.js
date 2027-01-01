'use strict';
// Real encrypted files, real handlers and actual atomic replacement; only Electron,
// an unlocked vault and injected disk faults are simulated. No live profile.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { makeRecord, openBackup, sealBackup } = require('../password');
const replaceFile = require('../replace-file');
const MiB = 1024 * 1024, LIMIT = 50 * MiB;
const PW = 'synthetic-backup-fixture-12', auth = makeRecord(PW);
const url = 'https://fixture.test/';
const noSpace = () => Object.assign(new Error('synthetic disk full'), { code: 'ENOSPC' });
const ctxOf = root => ({
  fromUI: () => true, mode: 'real', vaultKey: Buffer.alloc(32, 1), unlocked: {}, vaultBroken: false,
  readAuth: () => auth, userFile: name => path.join(root, name), T: x => x, mainWin: null,
  settings: { filterLists: [] }, favorites: [], logins: [], watchLater: [], ownRules: [],
  videoPrefs: {}, autofillData: { addresses: [], cards: [] }, sidePanels: [], pinnedTabs: [],
  workspaceList: [], savedTabs: [], syncData: null, AF_ADDRESS: [],
  cleanAutofill: () => null, isWebUrl: u => /^https?:\/\//i.test(u),
  saveVault() { this.saved = (this.saved || 0) + 1; }, writeFileSafe: (p, b) => fs.writeFileSync(p, b), takeFilters() {}
});
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-backup-size-'));
  const file = path.join(root, 'test.sultanbackup');
  const previous = process.env.SULTAN_DIALOG_PATH; process.env.SULTAN_DIALOG_PATH = file;
  t.after(() => {
    if (previous === undefined) delete process.env.SULTAN_DIALOG_PATH; else process.env.SULTAN_DIALOG_PATH = previous;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const control = { fault: '', writeOpens: 0, replacements: 0, stages: new Set() };
  const faults = {
    ...fs,
    openSync(p, flags, mode) {
      if (flags === 'wx') {
        control.writeOpens++;
        if (control.fault === 'open') throw noSpace();
        const fd = fs.openSync(p, flags, mode);
        control.stages.add(fd);
        return fd;
      }
      return fs.openSync(p, flags, mode);
    },
    writeFileSync(p, b, ...args) {
      if (control.stages.has(p) && control.fault === 'write') {
        fs.writeSync(p, b.subarray(0, 128)); // real partial staged write
        throw noSpace();
      }
      return fs.writeFileSync(p, b, ...args);
    },
    fsyncSync(fd) {
      if (control.stages.has(fd) && control.fault === 'flush') throw noSpace();
      return fs.fsyncSync(fd);
    },
    closeSync(fd) { control.stages.delete(fd); return fs.closeSync(fd); }
  };
  function bind(ctx) {
    const handlers = new Map(), original = Module._load;
    try {
      Module._load = function (request, parent, ...args) {
        if (request === 'electron') return { app: {}, dialog: {}, ipcMain: { handle: (name, fn) => handlers.set(name, fn) } };
        if (request === './extension-host') return () => ({ startExtensions() {} });
        if (parent?.filename.endsWith(path.sep + 'backup-sync.js')) {
          if (request === 'fs') return faults;
          if (request === './replace-file') return Object.assign((a, b) => {
            control.replacements++;
            if (control.fault === 'replace') throw noSpace();
            return replaceFile(a, b);
          }, replaceFile);
        }
        return original.call(this, request, parent, ...args);
      };
      for (const f of ['../backup-sync', '../folder-sync']) delete require.cache[require.resolve(f)];
      require('../backup-sync')(ctx);
    } finally { Module._load = original; }
    return {
      export: () => handlers.get('backup:export')({}, PW),
      import: () => handlers.get('backup:import')({}, PW)
    };
  }
  const old = sealBackup(PW, { app: 'Sultan', version: 1, favorites: [{ url: url + 'older', title: 'Older' }] });
  fs.writeFileSync(file, old);
  const oldIntact = () => {
    assert(fs.readFileSync(file).equals(old), 'old ciphertext unchanged');
    assert.equal(openBackup(PW, fs.readFileSync(file)).favorites[0].title, 'Older');
    assert.deepEqual(fs.readdirSync(root).sort(), [path.basename(file)]);
    assert.equal(control.stages.size, 0);
  };
  return { root, file, ctx: ctxOf(root), control, bind, old, oldIntact };
}
// Compute valid ASCII saved tabs whose encrypted file, with current BK2 overhead,
// is exactly the requested number of bytes. The timestamp is 13 digits.
function tabsForSize(bytes) {
  const set = { name: 'Large fixture', at: 1700000000000, tabs: Array.from({ length: 550 }, (_, i) => ({ url: url + i + '/', title: 'Tab ' + i })) };
  const payload = { app: 'Sultan', version: 1, created: Date.now(), favorites: [], logins: [], watchLater: [], videoPrefs: {},
    ownRules: [], ownLists: [], autofill: { addresses: [], cards: [] }, sidePanels: [], pinnedTabs: [], workspacePins: [], workspaces: [], savedTabs: [set] };
  const overhead = 9 + 16 + 12 + 16; // current SULTANBK2 magic/salt/IV/tag
  let left = bytes - overhead - Buffer.byteLength(JSON.stringify(payload));
  for (const t of set.tabs) { const add = Math.min(100000 - t.url.length, left); t.url += 'x'.repeat(add); left -= add; }
  assert.equal(left, 0);
  assert(set.tabs.every(t => t.url.length <= 100000 && URL.canParse(t.url)));
  return [set];
}

test('oversize by one byte fails before opening a file or replacing a readable old backup, then retry succeeds', async t => {
  const f = fixture(t), run = f.bind(f.ctx);
  f.ctx.savedTabs = tabsForSize(LIMIT + 1);
  const res = await run.export();
  assert.equal(res.ok, false);
  assert.match(res.error, /too large/i);
  assert.equal(f.control.writeOpens, 0);
  assert.equal(f.control.replacements, 0);
  f.oldIntact();
  f.ctx.savedTabs = [];
  f.ctx.favorites = [{ url: url + 'retry', title: 'Retry' }];
  assert.equal((await run.export()).ok, true);
  assert.equal(openBackup(PW, fs.readFileSync(f.file)).favorites[0].title, 'Retry');
  assert.deepEqual(fs.readdirSync(f.root).sort(), ['backup-status.bin', path.basename(f.file)].sort());
});

test('exact encrypted size limit saves and restores; a larger prior file explains refusal without changing it', async t => {
  const f = fixture(t), run = f.bind(f.ctx);
  f.ctx.savedTabs = tabsForSize(LIMIT);
  assert.equal((await run.export()).ok, true);
  assert.equal(fs.statSync(f.file).size, LIMIT);
  const other = ctxOf(f.root), restore = f.bind(other);
  const got = await restore.import();
  assert.equal(got.ok, true, got.error);
  assert.equal(other.savedTabs.length, 1);
  assert.equal(other.savedTabs[0].tabs.length, 550);
  assert.equal(other.saved, 1);
  // Versions up to 3.1.4 could save more than the limit: such a backup still opens
  fs.writeFileSync(f.file, sealBackup(PW, { app: 'Sultan', version: 1, savedTabs: tabsForSize(LIMIT + 1000) }));
  assert(fs.statSync(f.file).size > LIMIT);
  const late = ctxOf(f.root), big = await f.bind(late).import();
  assert.equal(big.ok, true, big.error);
  assert.equal(late.savedTabs[0].tabs.length, 550);
  // Beyond what memory allows: refused with the reason, the file untouched
  fs.truncateSync(f.file, 2 * LIMIT + 1);
  const result = await restore.import();
  assert.equal(result.ok, false);
  assert.match(result.error, /too large/i);
  assert.equal(fs.statSync(f.file).size, 2 * LIMIT + 1);
  assert.equal(other.saved, 1);
});

test('disk full opening, partially writing or flushing a temp file, or replacing it: old file readable; next try works', async t => {
  const f = fixture(t), run = f.bind(f.ctx);
  f.ctx.favorites = [{ url: url + 'updated', title: 'Updated' }];
  for (const fault of ['open', 'write', 'flush', 'replace']) {
    f.control.fault = fault;
    const res = await run.export();
    assert.equal(res.ok, false, fault);
    f.oldIntact();
  }
  f.control.fault = '';
  assert.equal((await run.export()).ok, true);
  const restored = ctxOf(f.root);
  assert.equal((await f.bind(restored).import()).ok, true);
  assert.equal(restored.favorites[0].title, 'Updated');
  assert.deepEqual(fs.readdirSync(f.root).sort(), ['backup-status.bin', path.basename(f.file)].sort());
});
