'use strict';
// Run with the real app: node test/native-list-refresh.js
// All filter, resource and page fixtures are local; each part is bounded to 60s.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const http = require('node:http'), crypto = require('node:crypto');
const { start, sleep } = require('./app');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-refresh-'));
const file = n => path.join(dir, n);
const stateFile = file('adblock-refresh.json');
const engine = file('adblock-engine-3.bin'), popups = file('adblock-popups-2.json'), key = file('adblock-lists.json');
const resources = file('test-resources.json');
fs.writeFileSync(resources, JSON.stringify({ scriptlets: [], redirects: [] }));
const counts = { a: 0, b: 0, adA: 0, adB: 0 };
let mode = 'well', s, m, nonce = 0;
const rules = id => '! local list\n/fixture-ad-' + id + '.png$image\nlocalhost##.fixture-ad-' + id +
  '\nlocalhost##.fixture-extra-' + id + '\n';
const server = http.createServer((q, r) => {
  const name = new URL(q.url, 'http://localhost').pathname;
  if (name === '/a' || name === '/b') {
    const id = name.slice(1); counts[id]++;
    if (mode === 'all-down' || (id === 'b' && mode === '503')) { r.writeHead(503); return r.end('offline'); }
    if (id === 'b' && mode === 'empty') return r.end('');
    if (id === 'b' && mode === 'broken') {
      r.writeHead(200, { 'content-length': Buffer.byteLength(rules(id)) });
      r.write('! local list\n'); return setTimeout(() => r.destroy(), 30);
    }
    return r.end(rules(id));
  }
  if (name === '/fixture-ad-a.png' || name === '/fixture-ad-b.png') {
    counts[name.includes('-a.') ? 'adA' : 'adB']++;
    return r.end('image');
  }
  r.setHeader('content-type', 'text/html');
  r.end('<title>Refresh fixture</title><div class="fixture-ad-a">A</div><div class="fixture-ad-b">B</div><div id="clean">Clean</div>' +
    '<img src="/fixture-ad-a.png?' + nonce + '"><img src="/fixture-ad-b.png?' + nonce + '">');
});
const hash = n => crypto.createHash('sha256').update(fs.readFileSync(n)).digest('hex');
const cached = () => [hash(engine), hash(popups), hash(key)];
const state = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const due = (change = {}) => fs.writeFileSync(stateFile, JSON.stringify({ ...state(), next: Date.now() - 1, ...change })); // the time to ask again has come
const aged = () => { const t = new Date(Date.now() - 2 * 86400000); fs.utimesSync(engine, t, t); };
const until = async (fn, description, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await fn()) return; } catch {} await sleep(100); }
  throw Error('Timed out: ' + description);
};
let origin, env;
async function boot(first = false) {
  s = await start(dir, { env });
  m = await s.unlock('refresh-native-1234', first);
}
async function quit() { assert(await s.quit(), 'Sultan did not close normally'); s = null; }
async function check(a, b) {
  const before = [counts.adA, counts.adB];
  const url = origin + '/page?' + (++nonce);
  await m.evaluate(u => newTab(u), url);
  await until(() => m.evaluate(() => current().view.executeJavaScript('!!document.getElementById("clean")')), 'fixture page');
  await until(() => m.evaluate(() => current().view.executeJavaScript(
    'JSON.stringify([".fixture-ad-a",".fixture-ad-b","#clean"].map(s=>getComputedStyle(document.querySelector(s)).display))'))
    .then(x => x === JSON.stringify([a ? 'none' : 'block', b ? 'none' : 'block', 'block'])), 'cosmetic rules');
  await sleep(700);
  assert.deepEqual([counts.adA - before[0], counts.adB - before[1]], [a ? 0 : 1, b ? 0 : 1], 'network rules');
  assert.deepEqual(s.errors, [], 'renderer errors');
}
const requests = () => [counts.a, counts.b];
const delta = before => requests().map((n, i) => n - before[i]);
async function part(name, run) {
  let timer;
  try {
    await Promise.race([run(), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('60s part timeout')), 60000); })]);
    console.log('PASS', name, 'total list requests:', requests());
  } finally { clearTimeout(timer); }
}
(async () => {
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  origin = 'http://localhost:' + server.address().port;
  env = { SULTAN_FILTER_LISTS: origin + '/a,' + origin + '/b', SULTAN_RESOURCES: resources,
    SULTAN_SITE_LISTS: '{}', SULTAN_LIST_RETRY: '18000' };
  await part('all well', async () => {
    await boot(true);
    await until(() => fs.existsSync(key), 'first install');
    await check(true, true); assert.deepEqual(requests(), [1, 1]);
    await quit();
  });
  await part('fresh restart: no new requests', async () => {
    await boot(); await check(true, true); assert.deepEqual(requests(), [1, 1]); await quit();
  });
  const retained = cached();
  for (const failure of ['503', 'empty', 'broken', 'all-down']) {
    await part(failure + ': preserve both installed lists', async () => {
      mode = failure; aged(); if (state().next) due(); const before = requests();
      await boot(); await until(() => delta(before).every(n => n >= 1) && state().gone.length > 0, 'failed refresh');
      await check(true, true); assert.deepEqual(cached(), retained);
      assert.deepEqual(delta(before), [1, 1]); await quit();
    });
  }
  await part('a restart within the hour asks nobody', async () => {
    const before = requests(); await boot(); await check(true, true); assert.deepEqual(delta(before), [0, 0]); await quit();
  });
  await part('15 days: accept available rules', async () => {
    mode = '503'; aged(); due({ gone: state().gone.map(([u]) => [u, Date.now() - 15 * 86400000]) });
    const before = requests(); await boot();
    await until(() => hash(engine) !== retained[0], 'expired hold');
    await check(true, false); assert.deepEqual(delta(before), [1, 1]); await quit();
  });
  await part('everything well again', async () => {
    mode = 'well'; aged(); const before = requests(); await boot();
    await until(() => state().gone.length === 0, 'recovered');
    await check(true, true); assert.deepEqual(delta(before), [1, 1]); await quit();
  });
  let update;
  await part('format update once', async () => {
    fs.writeFileSync(key, JSON.stringify([0, ...env.SULTAN_FILTER_LISTS.split(',')]));
    update = requests(); await boot();
    await until(() => JSON.parse(fs.readFileSync(key, 'utf8'))[0] !== 0, 'format update');
    await check(true, true); assert.deepEqual(delta(update), [1, 1]); await quit();
  });
  await part('format update is not repeated', async () => {
    await boot(); await check(true, true); assert.deepEqual(delta(update), [1, 1]); await quit();
  });
  await part('hourly retry (accelerated): recovery without restart', async () => {
    mode = '503'; aged(); const before = requests(); await boot();
    await until(() => state().gone.length > 0, 'hold start');
    await check(true, true); mode = 'well'; due();
    await until(() => state().gone.length === 0 && delta(before).every(n => n >= 2), 'retry recovery', 25000);
    await check(true, true); assert.deepEqual(delta(before), [2, 2]); await quit();
  });
})().then(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); })
  .catch(async e => {
    console.error('FAIL', e, 'requests:', counts, 'app log:', s?.log.slice(-1500));
    if (s) await s.kill().catch(() => {});
    server.close(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(1);
  });
