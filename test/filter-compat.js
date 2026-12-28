// node --test test/filter-compat.js. Local fixtures only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { FiltersEngine, Request } = require('@ghostery/adblocker');
const F = require('../filter-lists');

test('each fixture is distinct and contains four resources and two trackers', () => {
  const pages = require('./score-pages'), urls = new Set();
  for (const p of pages) {
    assert.equal(p.needed.length, 4);
    assert.equal(p.ads.length, 2);
    for (const r of [...p.needed, ...p.ads]) {
      assert.ok(new URL(r.sourceUrl).hostname.includes('example.'));
      assert.ok(new URL(r.url).protocol === 'https:');
      assert.ok(!urls.has(r.url));
      urls.add(r.url);
    }
  }
  assert.equal(urls.size, 72);
});

test('desktop conditions select the right blocks, exceptions and nested fallbacks', () => {
  const text = [
    '!#if env_chromium', '||stats.example^', '||pay.example^',
    '!#if cap_html_filtering', '||player.example^', '!#else', '||ad.example^', '!#endif',
    '!#else', '@@||stats.example^', '!#endif',
    '!#if !env_mobile', '@@||pay.example^', '!#endif',
    '!#if env_firefox', '||captcha.example^', '!#endif',
  ].join('\r\n');
  const engine = FiltersEngine.parse(F.clean(text, F.CORE[2]));
  for (const host of ['stats', 'pay', 'player', 'ad', 'captcha']) {
    const req = Request.fromRawDetails({ url: 'https://' + host + '.example/a.js', type: 'script', sourceUrl: 'https://news.test/' });
    assert.equal(engine.match(req).match, ['stats', 'ad'].includes(host), host);
  }
  assert.equal(F.clean('!#if env_mobile\n||ad.test^', F.CORE[2]), '!#if env_mobile\n||ad.test^'); // one broken list must not stop the others
  assert.equal(F.clean(text, 'https://custom.test/list'), text.replaceAll('\r', ''));
  assert.equal(F.clean('!#if unknown\n||x.test^\n!#else\n||y.test^\n!#endif', F.CORE[2]), '||x.test^\n||y.test^');
});

test('reject incomplete options without stripping exceptions, selectors or regexes', () => {
  const ok = ['||good.test^$script', '@@||good.test^$image', 'example.test##.ad', '/foo$/'];
  assert.deepEqual(F.rules([...ok, '||bad.test^$', '||bad.test^$script,', ok[1], 'x'.repeat(2001)]), ok);
  assert.equal(F.rules(Array.from({ length: 6000 }, (_, i) => '||ads' + i + '.test^')).length, 5000);
  assert.equal(F.clean('||a.test^$method=POST\n||b.test^$script'), '||b.test^$script');
});

test('incomplete, oversized or non-list responses are rejected, including a chunked body', async () => {
  for (const r of [new Response(''), new Response('! note\n[Adblock Plus 1.1]\n  '),
    new Response('<html>busy</html>'), new Response('||cut.test^', { status: 206 }),
    new Response('||a.test^', { headers: { 'Content-Length': '20000000' } })]) {
    await assert.rejects(F.readList(r));
  }
  let cancelled = false;
  const bytes = new Uint8Array(1024 * 1024).fill(97);
  const stream = new ReadableStream({ pull(c) { c.enqueue(bytes); }, cancel() { cancelled = true; } });
  await assert.rejects(F.readList(new Response(stream)), /size limit/);
  assert.equal(cancelled, true);
  const text = '[Adblock Plus 2.0]\n! néws\n||ads.test^';
  const data = new TextEncoder().encode(text), split = data.indexOf(195) + 1;
  const r = new Response(new ReadableStream({ start(c) { c.enqueue(data.slice(0, split)); c.enqueue(data.slice(split)); c.close(); } }));
  assert.equal(await F.readList(r), text);
});

test('large changing pages keep bounded selector samples and ignore a previous document', async () => {
  const app = new EventEmitter(), wc = new EventEmitter(), mod = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../ad-hiding'), 'utf8'), {
    module: mod, require: (id) => id === 'electron' ? { app, ipcMain: { handle() {} } } : require(id), URL,
  });
  const samples = [], rows = Array.from({ length: 10000 }, (_, i) => ({
    classList: ['item-' + i], id: String(i), tagName: 'A', href: 'https://shop.test/' + i,
  }));
  mod.exports({ isPage: (wc) => wc.getType() === 'webview', settings: { adblock: true }, siteKey: (s) => s, videoPrefs: {}, blockedCount: new Map(),
    blocker: { matchCosmeticFilters(s) { samples.push(s); return { matches: [] }; }, injectCosmeticFilters: () => ({ styles: '', extended: [] }) } });
  Object.assign(wc, { ipc: new EventEmitter(), mainFrame: {}, id: 2, getType: () => 'webview', isDestroyed: () => false,
    getURL: () => 'https://shop.test/', executeJavaScript: async (code) =>
      vm.runInNewContext(code, { document: { querySelectorAll: () => rows } }) });
  app.emit('web-contents-created', null, wc);
  wc.emit('dom-ready');
  await new Promise(setImmediate);
  assert.deepEqual([samples[0].classes.length, samples[0].ids.length, samples[0].hrefs.length], [4000, 4000, 500]);
  wc.emit('did-finish-load');
  wc.mainFrame = {};
  await new Promise(setImmediate);
  assert.equal(samples.length, 1);
});

test('two simulated hours of mutations reuse one observer and one pending scan', async () => {
  const app = new EventEmitter(), wc = new EventEmitter(), mod = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../ad-hiding'), 'utf8'), {
    module: mod, require: Object.assign((id) => id === 'electron' ? { app, ipcMain: { handle() {} } } : require(id), { resolve: require.resolve }), URL,
  });
  let notify, observers = 0, pending, scans = 0;
  const world = vm.createContext({
    document: { documentElement: {} },
    __sultanSX: { querySelectorAll() { scans++; return []; } },
    MutationObserver: class { constructor(cb) { notify = cb; observers++; } observe() {} },
    setTimeout(cb, delay) { assert.equal(delay, 500); assert.ok(!pending); pending = cb; return 1; },
  });
  mod.exports({ isPage: (wc) => wc.getType() === 'webview', settings: { adblock: true }, siteKey: (s) => s, videoPrefs: {}, blockedCount: new Map(),
    blocker: { matchCosmeticFilters: () => ({ matches: [{ filter: { isGenericHide: () => false } }] }),
      injectCosmeticFilters: (list) => ({ styles: '', extended: list.map(() => ({ ast: {}, attribute: 'hidden' })) }) } });
  Object.assign(wc, { ipc: new EventEmitter(), mainFrame: {}, id: 1, getType: () => 'webview', isDestroyed: () => false,
    getURL: () => 'https://news.test/', executeJavaScript: async () => ({}),
    executeJavaScriptInIsolatedWorld: async (_, [script]) => vm.runInContext(script.code, world) });
  app.emit('web-contents-created', null, wc);
  wc.emit('dom-ready');
  wc.emit('did-finish-load');
  await new Promise(setImmediate);
  assert.equal(observers, 1);
  for (let tick = 0; tick < 14400; tick++) {
    for (let i = 0; i < 10; i++) notify();
    const run = pending; pending = null; run();
  }
  assert.equal(scans, 14402);
  assert.equal(pending, null);
});
