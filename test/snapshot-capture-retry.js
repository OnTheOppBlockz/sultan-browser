// Run: node --test test/snapshot-capture-retry.js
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
  let dialog, firstTile = true, focused;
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
      setAttribute() {}, focus() { focused = this; }, showModal() { dialog = this; }, close() {}, remove() {},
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
      if (op === 'measure') return { width: 300, height: 200, total: 400, y: 37 };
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
  return { calls, tile, restore, open, focused: () => focused, cancel: () => implementation.cancel(), switchView: () => { activeView = alternateView; }, navigate: () => { for (const fn of [...listeners]) fn({isMainFrame:true}); }, listenerCount: () => listeners.size };
}

test('failed visible capture offers the three original choices and keyboard retry', async () => {
  const f = fixture();
  const first = f.open('Visible area');
  await tick();
  f.tile.resolve(null);
  await first.completion;
  assert.equal(first.dialog.children[1].children[0].textContent, 'Snapshot failed');
  const options = first.dialog.children[1].children[1].children;
  assert.deepEqual(options.map(b => b.textContent), ['Visible area', 'Select region', 'Full page']);
  assert.equal(f.focused(), options[0]);
  await options[0].onclick();
  assert.equal(first.dialog.children[0].children[0].height, 200);
  assert.deepEqual(f.calls, ['tile', 'tile']);
});

test('failed full page restore offers alternate capture without retaining old editor stage', async () => {
  const f = fixture();
  const first = f.open('Full page');
  await tick();
  f.tile.resolve('fixture');
  await tick();
  f.restore.reject(Error('synthetic restore failure'));
  await first.completion;
  assert.equal(first.dialog.children[1].children[0].textContent, 'Snapshot failed');
  const options = first.dialog.children[1].children[1].children;
  assert.equal(f.focused(), options[2]);
  assert.equal(first.dialog.children[0].children.length, 0);
  await options[0].onclick();
  assert.equal(first.dialog.children[0].children[0].height, 200);
});

test('cancelled failed capture never revives its controls or changes replacement focus', async () => {
  const f = fixture();
  const first = f.open('Visible area');
  await tick();
  f.cancel();
  const next = f.open('Visible area');
  f.tile.resolve(null);
  await Promise.all([first.completion, next.completion]);
  assert.equal(first.dialog.children[1].children[1].children.length, 0);
  assert.equal(next.dialog.children[0].children[0].height, 200);
  assert.equal(f.focused(), next.dialog.children[1].children[1].children[0]);
});

test('a stale capture-choice event cannot start a second capture after the choice is consumed', async () => {
  const f = fixture();
  const first = f.open('Visible area');
  await tick();
  f.tile.resolve(null);
  await first.completion;
  const [retry] = first.dialog.children[1].children[1].children;
  await Promise.all([retry.onclick(), retry.onclick()]);
  assert.deepEqual(f.calls, ['tile', 'tile']);
  assert.deepEqual(first.dialog.children[1].children[1].children.map(b => b.textContent), ['Pen','Arrow','Undo','Copy','Save']);
});
