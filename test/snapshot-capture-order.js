// Run: node --test test/snapshot-capture-order.js
// Actual snapshot UI controller, simulated IPC/DOM. No native capture claims.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(path.resolve(__dirname, '../snapshot-ui.js'), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
function fixture() {
  let dialog, firstTile = true, at = 37;
  const calls = [];
  const tile = deferred(), restore = deferred();
  const listeners = new Set();
  const view = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }), isConnected: true, getWebContentsId: () => 1,
    addEventListener(name, fn) { if (name === 'did-start-navigation') listeners.add(fn); },
    removeEventListener(name, fn) { if (name === 'did-start-navigation') listeners.delete(fn); } };
  let activeView = view;
  const alternateView = { ...view, getWebContentsId: () => 2 };
  function el(tag, props = {}, ...children) {
    const ctx = { clearRect() {}, drawImage() {}, fillRect() {} };
    return {
      tag, ...props, children,
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      setAttribute() {}, focus() {}, showModal() { dialog = this; }, close() {}, remove() {},
      getContext: () => ctx
    };
  }
  const document = { body: el('body') };
  const ctx = {
    el, document, T: s => s, current: () => ({ view: activeView }), safeUrl: () => 'https://example.test/',
    clearTimeout() {}, mode: 'real', bossOn: false, closePanel() {}, closeQuick() {}, closeModal() {}, closeGxMenu() {}, closeTabSearch() {}, commandPalette: { close() {} }, ResizeObserver: class { observe() {} disconnect() {} }, toast() {},
    getComputedStyle: () => ({ getPropertyValue: () => '#123456' }),
    setTimeout: fn => fn(),
    Image: class { width = 300; height = 200; async decode() {} },
    window: { addEventListener() {}, removeEventListener() {}, sultan: { snapshot: async (_, op, value) => {
      calls.push(op === 'scroll' ? 'scroll:' + value : op);
      if (op === 'measure') return { width: 300, height: 200, total: 400, y: at };
      if (op === 'scroll') at = value;
      if (op === 'scroll') return value === 37 ? restore.promise : value;
      if (op === 'tile') {
        if (firstTile) { firstTile = false; return tile.promise; }
        return 'fixture';
      }
      throw Error('Unexpected operation');
    } } }
  };
  const implementation = vm.runInNewContext(source + '\npageSnapshotImpl', ctx);
  function open(label) {
    const completion = implementation.open(label);
    return { completion, dialog };
  }
  return { calls, tile, restore, open, cancel: () => implementation.cancel(), switchView: () => { activeView = alternateView; }, navigate: () => { for (const fn of [...listeners]) fn({isMainFrame:true}); }, listenerCount: () => listeners.size };
}

test('reopened visible capture waits for cancelled full-page scroll restoration', async () => {
  const f = fixture();
  const old = f.open('Full page');
  await tick();
  assert.deepEqual(f.calls, ['measure','scroll:0','tile']);
  f.cancel();
  const next = f.open('Visible area');
  await tick();
  const beforeTileCompletes = [...f.calls];
  f.tile.resolve('fixture');
  await tick();
  const whileRestoring = [...f.calls];
  f.restore.resolve(37);
  await Promise.all([old.completion, next.completion]);
  assert.deepEqual(beforeTileCompletes, ['measure','scroll:0','tile']);
  assert.deepEqual(whileRestoring, ['measure','scroll:0','tile','scroll:37']);
  assert.deepEqual(f.calls, ['measure','scroll:0','tile','scroll:37','tile']);
  assert.equal(next.dialog.children[0].children[0].height, 200);
});

test('a queued and cancelled capture never acquires an IPC tile', async () => {
  const f = fixture();
  const old = f.open('Full page');
  await tick();
  f.cancel();
  const skipped = f.open('Visible area');
  f.cancel();
  const next = f.open('Visible area');
  await tick();
  f.tile.resolve('fixture');
  await tick();
  f.restore.resolve(37);
  await Promise.all([old.completion, skipped.completion, next.completion]);
  assert.deepEqual(f.calls, ['measure','scroll:0','tile','scroll:37','tile']);
  assert.equal(skipped.dialog.children[0].children.length, 0);
  assert.equal(next.dialog.children[0].children[0].height, 200);
});

test('failed restoration releases the queued capture rather than deadlocking it', async () => {
  const f = fixture();
  const old = f.open('Full page');
  await tick();
  f.cancel();
  const next = f.open('Visible area');
  f.tile.resolve('fixture');
  await tick();
  f.restore.reject(Error('synthetic scroll failure'));
  await Promise.all([old.completion, next.completion]);
  assert.deepEqual(f.calls, ['measure','scroll:0','tile','scroll:37','tile']);
  assert.equal(next.dialog.children[0].children[0].height, 200);
});

test('a different guest is not blocked by an abandoned capture', async () => {
  const f = fixture();
  const old = f.open('Full page');
  await tick();
  f.cancel();
  f.switchView();
  const next = f.open('Visible area');
  await tick();
  const completedIndependently = next.dialog.children[0].children[0]?.height;
  f.tile.resolve('fixture');
  await tick();
  f.restore.resolve(37);
  await Promise.all([old.completion, next.completion]);
  assert.equal(completedIndependently, 200);
});

test('same-URL main-frame navigation does not restore old document scroll', async () => {
  const f = fixture();
  const old = f.open('Full page');
  await tick();
  f.navigate();
  f.tile.resolve('fixture');
  await tick();
  f.restore.resolve(37);
  await old.completion;
  assert.deepEqual(f.calls, ['measure','scroll:0','tile']);
  assert.equal(f.listenerCount(), 0);
});

test('same-URL navigation after manual cancellation also suppresses stale restoration', async () => {
  const f = fixture();
  const old = f.open('Full page');
  await tick();
  f.cancel();
  f.navigate();
  f.tile.resolve('fixture');
  await tick();
  f.restore.resolve(37);
  await old.completion;
  assert.deepEqual(f.calls, ['measure','scroll:0','tile']);
  assert.equal(f.listenerCount(), 0);
});
