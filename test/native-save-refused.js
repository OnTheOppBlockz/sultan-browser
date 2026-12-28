'use strict';
// node test/native-save-refused.js   Writing is refused (a folder stands where the unfinished file goes), then allowed again:
// Sultan only says "done" when it is, and the same thing can be done again afterwards.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { start, sleep } = require('./app');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-refused-')), PASS = 'refused-123456';
const full = (on) => { for (const n of ['settings.json.tmp', 'vault.bin.tmp']) { const f = path.join(dir, n); fs.rmSync(f, { recursive: true, force: true }); if (on) fs.mkdirSync(f); } };
const saved = () => JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
let s;
(async () => {
  const env = { SULTAN_FILTER_LISTS: 'http://localhost:9/none', SULTAN_SITE_LISTS: '{}' };
  s = await start(dir, { env }); let m = await s.unlock(PASS, true); await sleep(1500);
  const text = () => m.evaluate(() => document.body.innerText.includes(T('Could not save')));
  await m.evaluate(async () => { await saveSetting({ keepHistory: true }); await window.sultan.vaultAdd({ title: 'Before', url: 'https://before.test/' }); });
  await m.evaluate(() => window.sultan.historyKeep([{ url: 'https://visited.test/', title: 'Visited', at: Date.now() }]));

  full(true);
  assert.equal(await m.evaluate(() => saveSetting({ keepHistory: false })), false, 'the switch says no');
  assert.equal(await m.evaluate(() => settings.keepHistory), true, 'and stays where it was');
  await sleep(300); assert(await text(), '"Could not save" shows');
  assert.equal(saved().keepHistory, true);
  const key = await m.evaluate(() => window.sultan.setKey('bossKey', 'Alt+Shift+K').catch((e) => String(e)));
  assert.equal(key.ok, false, 'shortcut: ' + JSON.stringify(key));
  assert.equal(await m.evaluate(() => window.sultan.vaultAdd({ title: 'New', url: 'https://new.test/' }).then(() => 'added', () => 'refused')), 'refused');
  const own = { lists: '', rules: 'example.test##.box' };
  assert.equal(await m.evaluate((d) => window.sultan.saveFilters(d).then(() => 'saved', () => 'refused'), own), 'refused');
  const pins = [{ url: 'https://pinned.test/', title: 'Pinned' }];
  assert.equal(await m.evaluate((p) => window.sultan.pinsSet(p).then(() => 'saved', () => 'refused'), pins), 'refused');
  assert.equal(await m.evaluate((p) => window.sultan.pinsSet(p).then(() => 'saved', () => 'refused'), pins), 'refused', 'the same again is not "done" either');
  console.log('PASS nothing says "done" while writing is refused');

  full(false);
  assert.equal(await m.evaluate((p) => window.sultan.pinsSet(p), pins), true);
  assert.equal(await m.evaluate(() => window.sultan.setKey('bossKey', 'Alt+Shift+K').then((r) => r.ok)), true);
  assert.equal(await m.evaluate((d) => window.sultan.saveFilters(d).then((r) => r.rules.length), own), 1);
  assert(await m.evaluate(() => window.sultan.vaultAdd({ title: 'New', url: 'https://new.test/' }).then((f) => f.some((x) => x.url === 'https://new.test/'))));
  assert(await s.quit()); s = await start(dir, { env }); m = await s.unlock(PASS); await sleep(1500);
  const now = await m.evaluate(async () => ({ f: favorites.map((x) => x.url), key: settings.bossKey, keep: settings.keepHistory, pins: [...tabs].filter((t) => t.pinned).map((t) => String(tabUrl(t))) }));
  assert.deepEqual([now.f.includes('https://before.test/'), now.f.includes('https://new.test/'), now.key, now.keep], [true, true, 'Alt+Shift+K', true], JSON.stringify(now));
  assert(now.pins.some((u) => u.startsWith('https://pinned.test')), JSON.stringify(now));
  console.log('PASS the same again works once there is room, and is there after a restart');
  await s.quit(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(0);
})().catch(async (e) => { console.log('FAIL', e.message, s?.log.slice(-600)); if (s) await s.kill(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(1); });
