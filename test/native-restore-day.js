// Disaster recovery on two disposable native profiles; never point this at real user data.
// Run: node test/native-restore-day.js (four isolated parts, <=60 s each).
// Pure fixture/checker sanity: node test/native-restore-day.js --self-check
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { sealBackup, openBackup } = require('../password');
const OLD = 'restore-fixture-source-2026', NEW = 'restore-fixture-target-2026';
const AT = 1735689600000;
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const num = i => String(i).padStart(3, '0');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const EXPECTED = {
  app: 'Sultan', version: 1, created: AT,
  logins: times(200, i => ({ origin: 'https://login-' + num(Math.floor(i / 2)) + '.example.test', username: 'test-' + num(i), password: 'synthetic-only,"' + num(i) + 'é', updated: AT + i })),
  favorites: times(5, f => [
    { type: 'folder', id: 'group-' + f, folderId: '', title: 'Folder ' + f },
    ...times(100, i => ({ title: 'Favorite ' + num(f * 100 + i), url: 'https://bookmarks.example.test/' + num(f * 100 + i) + '?x=1#item', folderId: 'group-' + f })),
  ]).flat(),
  savedTabs: times(5, i => ({ name: 'Set ' + i, at: AT + i, tabs: times(4, j => ({
    url: 'https://tabs.example.test/' + i + '/' + j, title: 'Tab ' + j + ' é', ...(j === 2 ? { active: true } : {}), ...(j === 1 ? { tabMuted: true } : {}),
  })) })),
  autofill: { addresses: times(8, i => ({ id: 'fixture' + num(i), name: 'Test ' + i, org: 'Fictional', street: i + ' Sample Lane', zip: 'A' + num(i), city: 'Example', state: 'Test', country: 'DE', email: 'test' + i + '@example.test', phone: '' })), cards: [] },
  ownRules: times(12, i => '||ads-' + i + '.example.test^'),
  videoPrefs: Object.fromEntries(times(6, i => ['media-' + i + '.example.test', { rate: 1.5, volume: (i + 1) / 10, zoom: 1.2 }])),
  ownLists: [], watchLater: [], pinnedTabs: [], sidePanels: [], workspaces: [],
};
// Compare independently of the product's merge, tree, or export implementation.
// Folder IDs are regenerated; compare exact ordered hierarchy, contents and counts instead.
function favorites(rows) {
  assert(Array.isArray(rows));
  const result = [], byId = new Map(), visited = new Set();
  for (const x of rows) if (x.type === 'folder') {
    assert(x.id && !byId.has(x.id), 'unique folder ID');
    byId.set(x.id, { folder: x.title, children: [] });
  }
  for (const x of rows) {
    const parent = x.folderId ? byId.get(x.folderId)?.children : result;
    assert(parent, 'folder parent exists');
    if (x.type === 'folder') parent.push(byId.get(x.id));
    else { assert(typeof x.url === 'string'); parent.push({ url: x.url, title: x.title }); }
  }
  const walk = list => { for (const x of list) { assert(!visited.has(x), 'no cycle'); visited.add(x); if (x.children) walk(x.children); } };
  walk(result); assert.equal(visited.size, rows.length, 'all records reachable');
  return result;
}
function compare(actual) {
  assert.equal(actual.app, 'Sultan'); assert.equal(actual.version, 1);
  // Do not leak login values in normal/failure output.
  const same = (name, a, b) => assert(require('node:util').isDeepStrictEqual(a, b), name + ' differs');
  same('favorite hierarchy/order/URLs/titles', favorites(actual.favorites), favorites(EXPECTED.favorites));
  for (const name of ['logins', 'savedTabs', 'autofill', 'ownRules', 'videoPrefs', 'ownLists', 'watchLater', 'pinnedTabs', 'sidePanels', 'workspaces']) same(name, actual[name], EXPECTED[name]);
  assert(!Object.hasOwn(actual, 'settings'), 'general settings intentionally not in the backup format');
}
const count = 505 + 200 + 5 + 8 + 12 + 6;
function selfCheck() {
  assert.equal(EXPECTED.logins.length, 200); assert.equal(EXPECTED.favorites.filter(x => x.url).length, 500);
  assert.equal(EXPECTED.savedTabs.length, 5); compare(openBackup(OLD, sealBackup(OLD, EXPECTED)));
  for (const mutate of [x => x.logins.pop(), x => x.logins[12].password += 'x', x => x.favorites[5].folderId = '', x => x.savedTabs[1].tabs.reverse(), x => x.autofill.addresses.push(x.autofill.addresses[0]), x => x.ownRules.pop(), x => x.videoPrefs['media-0.example.test'].volume = .9]) {
    const altered = structuredClone(EXPECTED); mutate(altered); assert.throws(() => compare(altered));
  }
  console.log('PASS  generated records, encrypted round trip and seven negative checker probes (not native)');
}
function verifyRoot(root) {
  assert(root && path.isAbsolute(root));
  assert.equal(fs.realpathSync(root), root);
  assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()));
  assert(/^sultan-restore-day-/.test(path.basename(root)));
  assert.equal(fs.readFileSync(path.join(root, 'marker'), 'utf8'), 'native-restore-day-v1');
  for (const name of ['source', 'target', 'transport.sultanbackup', 'original.sultanbackup', 'digest', 'stage']) {
    const p = path.join(root, name);
    if (fs.existsSync(p)) assert(!fs.lstatSync(p).isSymbolicLink(), 'disposable files must not be links');
  }
}
async function worker(root, part) {
  verifyRoot(root);
  const { start, step, done } = require('./app');
  const source = path.join(root, 'source'), target = path.join(root, 'target');
  const transport = path.join(root, 'transport.sultanbackup'), original = path.join(root, 'original.sultanbackup');
  const stage = path.join(root, 'stage'), digest = path.join(root, 'digest');
  assert.equal(+fs.readFileSync(stage, 'utf8'), part - 1);
  let s, failed = false;
  const check = async (label, fn) => {
    let passed = false;
    await step(label, async () => { await fn(); passed = true; return true; }, 25000);
    if (!passed) throw Error('Stopped after failed phase check: ' + label);
  };
  const backupOK = () => {
    const bytes = fs.readFileSync(original);
    assert.equal(hash(bytes), fs.readFileSync(digest, 'utf8'));
    compare(openBackup(OLD, bytes));
    return bytes;
  };
  const launch = async (dir, pw, first) => {
    if (first) fs.mkdirSync(dir); else assert(fs.existsSync(path.join(dir, 'auth.json')));
    s = await start(dir, { env: { SULTAN_DIALOG_PATH: transport } });
    return s.unlock(pw, first);
  };
  const exportAndCompare = async (m, pw) => {
    const result = await m.evaluate(p => window.sultan.backupExport(p), pw);
    assert(result?.ok, 'native export succeeded');
    assert.equal(result.counts.logins, 200); assert.equal(result.counts.favorites, 500);
    const bytes = fs.readFileSync(transport); compare(openBackup(pw, bytes)); return bytes;
  };
  const restore = async (m, again) => {
    const result = await m.evaluate(p => window.sultan.backupImport(p), OLD);
    assert(result?.ok, 'native restore succeeded');
    assert.deepEqual(result.summary, { new: again ? 0 : count, same: again ? count : 0, different: 0, full: 0, invalid: 0 });
  };
  try {
    if (part === 1) {
      // Bulk native import seeds the profile efficiently; the expected fixture is independent.
      const seed = sealBackup(OLD, EXPECTED); fs.writeFileSync(transport, seed);
      const m = await launch(source, OLD, true);
      await check('seed source then back up every entry', async () => {
        await restore(m, false);
        const settings = await m.evaluate(() => window.sultan.setSettings({ volumeCap: 83 }));
        assert.equal(settings.volumeCap, 83);
        const bytes = await exportAndCompare(m, OLD); assert.notEqual(hash(bytes), hash(seed));
        fs.copyFileSync(transport, original, fs.constants.COPYFILE_EXCL);
        fs.writeFileSync(digest, hash(backupOKBytes(bytes)));
      });
    } else if (part === 2) {
      backupOK(); const m = await launch(source, OLD, false);
      await check('verified external backup, erase disposable source, return to setup', async () => {
        // Only this fresh, marker-guarded test source is ever wiped.
        assert(fs.existsSync(path.join(source, 'vault.bin')));
        const result = await m.evaluate(p => window.sultan.wipeNow(p), OLD).catch(() => ({ ok: true })); // erasing closes this window
        assert(result?.ok, 'native wipe succeeded');
        const lock = await s.find('lock.html');
        assert.equal((await lock.evaluate(() => window.sultan.authState())).hasPassword, false);
        for (const f of ['auth.json', 'auth.copy.json', 'vault.bin', 'vault.prev.bin']) assert(!fs.existsSync(path.join(source, f)), f + ' erased');
        backupOK();
      });
    } else if (part === 3 || part === 4) {
      fs.writeFileSync(transport, backupOK());
      const m = await launch(target, NEW, part === 3);
      await check(part === 3 ? 'restore into fresh profile with different password' : 'restart then restore same backup a second time', async () => {
        const before = await m.evaluate(() => window.sultan.init());
        assert.notEqual(before.settings.volumeCap, 83, 'general setting is not supposed to be restored');
        if (part === 3) assert.equal(before.favorites.length, 0);
        // Keep the original encrypted source untouched between restores.
        await restore(m, part === 4);
        const bytes = await exportAndCompare(m, NEW);
        assert.throws(() => openBackup(OLD, bytes), 'new backup must not open with old password');
        assert.equal((await m.evaluate(() => window.sultan.init())).settings.volumeCap, before.settings.volumeCap);
        backupOK();
      });
    } else throw Error('invalid phase');
    await check('no renderer errors', () => assert.equal(s.errors.length, 0));
    if (part !== 2) assert(await s.quit(), 'clean shutdown'); else await s.kill();
    s = null; fs.writeFileSync(stage, String(part));
  } catch (e) { failed = true; console.error('FAIL  phase ' + part + ': ' + require('./error-detail').errorDetail(e)); }
  finally { if (s) await s.kill().catch(() => {}); }
  if (failed) process.exit(1); done();
}
function backupOKBytes(bytes) { compare(openBackup(OLD, bytes)); return bytes; }
function runPart(root, part) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [__filename, '--worker', root, String(part)], { stdio: 'inherit', detached: process.platform !== 'win32' });
    const timer = setTimeout(() => {
      if (process.platform === 'win32') {
        try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { timeout: 3000, stdio: 'ignore' }); } catch { child.kill(); }
      } else { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } }
      reject(Error('phase ' + part + ' exceeded 55 seconds'));
    }, 55000);
    child.once('error', e => { clearTimeout(timer); reject(e); });
    child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(Error('phase ' + part + ' failed')); });
  });
}
async function main() {
  if (process.argv[2] === '--self-check') return selfCheck();
  if (process.argv[2] === '--worker') return worker(process.argv[3], Number(process.argv[4]));
  assert.equal(process.argv.length, 2, 'no profile path argument accepted');
  selfCheck();
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-restore-day-')));
  fs.writeFileSync(path.join(root, 'marker'), 'native-restore-day-v1'); fs.writeFileSync(path.join(root, 'stage'), '0');
  console.log('Disposable fixture root:', root);
  for (let part = 1; part <= 4; part++) { console.log('Part ' + part + '/4'); await runPart(root, part); }
  // All data in the disposable root was generated by this test, never a customer profile.
  verifyRoot(root); fs.rmSync(root, { recursive: true, force: true });
  console.log('All four native recovery phases passed.');
}
main().catch(e => { console.error('FAIL  ' + require('./error-detail').errorDetail(e)); process.exit(1); });
