// node --test test/translation-batches.js. No network or provider account.
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const test = require('node:test'), { EventEmitter } = require('node:events');
const source = fs.readFileSync(require.resolve('../page-services'), 'utf8');
const section = source.slice(source.indexOf('const TRANSLATE_URL'), source.indexOf("ipcMain.on('sultan:translate-target'"));
const result = text => ({ ok: true, json: async () => [[[text]], null, 'en'] });
function setup(answer = text => result(text)) {
  const calls = [], partition = {}, mainWin = { webContents: {} };
  const ctx = { spaces: { idOf: (ses) => (ses === partition ? 0 : -1) }, PARTITION: 'test', settings: {}, mainWin, tLang: 'ar', unlocked: Symbol() };
  const sender = Object.assign(new EventEmitter(), { session: partition, hostWebContents: mainWin.webContents, isDestroyed: () => false });
  let handle;
  const cache = vm.runInNewContext(section + '\ntrCache;', {
    process: { env: {} }, ctx, AbortController, AbortSignal, clearTimeout, setTimeout, URL,
    i18n: { CODES: ['ar', 'he'] }, session: { fromPartition: () => partition },
    ipcMain: { handle: (_, f) => { handle = f; } },
    net: { fetch: async (url, opts) => {
      const q = new URL(url).searchParams;
      calls.push({ text: q.get('q'), lang: q.get('tl') });
      return answer(q.get('q'), opts);
    } },
  });
  return { send: (texts, to = 'ar') => handle({ sender }, { texts, to }), calls, cache, sender, ctx };
}

test('long text, repeated strings and surrogate pairs keep every position', async () => {
  const { send, calls } = setup();
  const inputs = ['word '.repeat(830) + 'end', 'a'.repeat(1399) + '😀' + 'ب'.repeat(2800), 'again', 'again'];
  const r = await send(inputs);
  assert.equal(r.ok, true);
  assert.deepEqual([...r.out], inputs);
  assert.ok(calls.every(c => c.text.length <= 1400));
  assert.equal(calls.flatMap(c => c.text.split('\n')).filter(v => v === 'again').length, 1);
});

test('missing or empty lines fall back to individual answers without shifting nodes', async () => {
  for (const combined of ['merged', 'one\n\nthree']) {
    const { send } = setup(q => result(q.includes('\n') ? combined : q.toUpperCase()));
    assert.deepEqual([...(await send(['one','two','three'])).out], ['ONE','TWO','THREE']);
  }
  const { send } = setup(() => result('line one\nline two'));
  assert.equal((await send(['long sentence'])).out[0], 'line one\nline two');
});

test('provider failures do not cache blanks or cause a retry per node', async () => {
  for (const answer of [() => result('  '), () => ({ ok: true, json: async () => null }),
    () => ({ ok: false, status: 503 }), () => { throw new Error('offline'); }]) {
    const { send, calls, cache } = setup(answer);
    assert.equal((await send(['one', 'two'])).ok, false);
    assert.equal(cache.size, 0);
    assert.equal(calls.length, 1);
  }
});

test('Arabic and Hebrew use separate caches and target codes', async () => {
  const { send, calls } = setup();
  for (const to of ['he', 'ar', 'ar', 'he']) assert.equal((await send(['Hello'], to)).ok, true);
  assert.deepEqual(calls.map(c => c.lang), ['iw','ar']);
});

test('document changes stop slow batches and remove listeners', async () => {
  for (const event of ['did-navigate', 'destroyed', 'render-process-gone']) {
    let finish;
    const { send, sender, calls, cache } = setup(() => new Promise(resolve => { finish = resolve; }));
    const pending = send(['word']);
    sender.emit(event);
    finish(result('late'));
    assert.equal((await pending).ok, false);
    assert.equal(calls.length, 1);
    assert.equal(cache.size, 0);
    assert.equal(sender.eventNames().length, 0);
  }
});
test('a late response does not repopulate a cleared session cache', async () => {
  let finish;
  const { send, ctx, cache } = setup(() => new Promise(resolve => { finish = resolve; }));
  const pending = send(['word']);
  ctx.unlocked = Symbol();
  cache.clear();
  finish(result('late'));
  assert.equal((await pending).ok, false);
  assert.equal(cache.size, 0);
});

test('out-of-order completion preserves order with at most three active requests', async () => {
  let count = 0, peak = 0;
  const { send } = setup(async (q, { signal }) => {
    assert.ok(signal instanceof AbortSignal);
    peak = Math.max(peak, ++count);
    await new Promise(resolve => setTimeout(resolve, q.startsWith('0') ? 20 : 2));
    count--; return result(q.toUpperCase());
  });
  const input = Array.from({ length: 120 }, (_, i) => i + 'abc'.repeat(250));
  const resultRows = await send(input);
  assert.deepEqual([...resultRows.out], input.map(t => t.toUpperCase()));
  assert.equal(peak, 3);
});

test('reject out-of-bounds inputs as a unit without shifting other nodes', async () => {
  const { send, calls } = setup();
  for (const texts of [['a', 1, 'b'], Array(301).fill('a'), ['x'.repeat(600001)]]) {
    assert.equal((await send(texts)).ok, false);
  }
  assert.equal(calls.length, 0);
});
