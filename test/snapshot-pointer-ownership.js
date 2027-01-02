// Run: node --test test/snapshot-pointer-ownership.js
// Actual snapshot UI controller, simulated DOM and canvas. No native capture or raster claims.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(path.resolve(__dirname, '../snapshot-ui.js'), 'utf8');

function fixture() {
  let dialog, active;
  const captures = [];
  const view = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }), getWebContentsId: () => 1, addEventListener() {}, removeEventListener() {} };
  function el(tag, props = {}, ...children) {
    const ops = [];
    const ctx = Object.fromEntries(['clearRect','fillRect','drawImage','strokeRect','beginPath','moveTo','lineTo','stroke','measureText','fillText']
      .map(name => [name, (...args) => ops.push([name, ...args])]));
    return {
      tag, ...props, ops, children, disabled: false,
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      setAttribute() {}, focus() { active = this; },
      showModal() { dialog = this; }, close() {}, remove() {},
      getContext: () => ctx,
      setPointerCapture(id) { captures.push(id); },
      getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
    };
  }
  const document = { body: el('body'), get activeElement() { return active; } };
  const ctx = {
    el, document, T: s => s, current: () => ({ view }), safeUrl: () => 'https://example.test/',
    clearTimeout() {}, mode: 'real', bossOn: false, closePanel() {}, closeQuick() {}, closeModal() {}, closeGxMenu() {}, closeTabSearch() {}, commandPalette: { close() {} }, ResizeObserver: class { observe() {} disconnect() {} }, toast() {},
    getComputedStyle: () => ({ getPropertyValue: () => '#123456' }),
    Image: class { width = 300; height = 200; async decode() {} },
    window: { addEventListener() {}, removeEventListener() {}, sultan: { snapshot: async () => 'fixture' } }
  };
  const implementation = vm.runInNewContext(source + '\npageSnapshotImpl', ctx);
  const buttons = () => dialog.children[1].children[1].children;
  const button = name => buttons().find(b => b.textContent === name);
  const choose = name => implementation.open(name);
  const surface = () => dialog.children[0].children[0];
  const event = (id, x, y, isPrimary = true) => ({ pointerId: id, clientX: x, clientY: y, isPrimary, button: 0 });
  return { choose, surface, button, event, captures };
}

test('another primary pointer cannot take over a crop', async () => {
  const f = fixture();
  await f.choose('Select region');
  const c = f.surface();
  c.onpointerdown(f.event(1, 10, 20));
  c.onpointerdown(f.event(2, 100, 100)); // E.g. mouse and touch each report primary.
  c.onpointermove(f.event(2, 150, 150));
  c.onpointerup(f.event(2, 150, 150));
  assert.equal(f.surface(), c);
  assert.deepEqual(f.captures, [1]);
  await c.onpointerup(f.event(1, 50, 70));
  assert.equal(f.surface().width, 40);
  assert.equal(f.surface().height, 50);
});

test('unrelated cancellation cannot discard the active crop', async () => {
  const f = fixture();
  await f.choose('Select region');
  const c = f.surface();
  c.onpointerdown(f.event(1, 10, 20));
  c.onpointermove(f.event(1, 30, 40));
  c.onpointercancel(f.event(2, 50, 60, false));
  await c.onpointerup(f.event(1, 50, 70));
  assert.equal(f.surface().width, 40);
  assert.equal(f.surface().height, 50);
});

test('lost capture discards only the unfinished annotation, allowing a new stroke', async () => {
  const f = fixture();
  await f.choose('Visible area');
  const c = f.surface();
  const undo = f.button('Undo');
  // One committed mark.
  c.onpointerdown(f.event(1, 10, 10));
  c.onpointerup(f.event(1, 20, 20));
  assert.equal(undo.disabled, false);
  c.onpointerdown(f.event(2, 30, 30));
  c.onpointermove(f.event(2, 40, 40));
  assert.equal(typeof c.onlostpointercapture, 'function');
  c.onlostpointercapture(f.event(2, 40, 40));
  c.onpointerup(f.event(2, 50, 50)); // Late up must not commit an abandoned mark.
  await undo.onclick();
  assert.equal(undo.disabled, true);
  c.onpointerdown(f.event(3, 60, 60));
  c.onpointerup(f.event(3, 70, 70));
  c.onlostpointercapture(f.event(3, 70, 70)); // Normal implicit release after up.
  assert.equal(undo.disabled, false);
  await undo.onclick();
  assert.equal(undo.disabled, true);
});

test('matching pointercancel discards a crop and allows another selection', async () => {
  const f = fixture();
  await f.choose('Select region');
  const c = f.surface();
  c.onpointerdown(f.event(1, 10, 20));
  c.onpointermove(f.event(1, 20, 40));
  c.onpointercancel(f.event(1, 20, 40));
  c.onpointerup(f.event(1, 30, 50));
  assert.equal(f.surface(), c);
  c.onpointerdown(f.event(2, 100, 100));
  await c.onpointerup(f.event(2, 140, 150));
  assert.equal(f.surface().width, 40);
  assert.equal(f.surface().height, 50);
});
