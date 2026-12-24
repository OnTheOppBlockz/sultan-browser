// Run: node --test test/snapshot-keyboard-crop.js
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
  const view = { getWebContentsId: () => 1, addEventListener() {}, removeEventListener() {} };
  function el(tag, props = {}) {
    const ops = [];
    const ctx = Object.fromEntries(['clearRect','drawImage','strokeRect','beginPath','moveTo','lineTo','stroke']
      .map(name => [name, (...args) => ops.push([name, ...args])]));
    return {
      tag, ...props, ops, children: [], disabled: false,
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      setAttribute(name,value) { (this.attrs ||= {})[name] = value; }, focus() { active = this; },
      showModal() { dialog = this; }, close() {}, remove() {},
      getContext: () => ctx,
      setPointerCapture(id) { captures.push(id); },
      getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
    };
  }
  const document = { body: el('body'), get activeElement() { return active; } };
  const ctx = {
    el, document, T: s => s, current: () => ({ view }), safeUrl: () => 'https://example.test/',
    mode: 'real', bossOn: false, closePanel() {}, closeQuick() {}, closeModal() {}, closeGxMenu() {},
    getComputedStyle: () => ({ getPropertyValue: () => '#123456' }),
    Image: class { width = 300; height = 200; async decode() {} },
    window: { sultan: { snapshot: async () => 'fixture' } }
  };
  vm.runInNewContext(source + '\npageSnapshotImpl.open()', ctx);
  const buttons = () => dialog.children[2].children;
  const button = name => buttons().find(b => b.textContent === name);
  const choose = name => button(name).onclick();
  const surface = () => dialog.children[1].children[0];
  const event = (id, x, y, isPrimary = true) => ({ pointerId: id, clientX: x, clientY: y, isPrimary, button: 0 });
  return { choose, surface, button, event, captures, fields: () => buttons().filter(b => b.tag === "label").map(b => b.children[0]), active: () => active };
}

test('keyboard region entry focuses coordinates, previews and commits exact crop', async () => {
  const f = fixture();
  await f.choose('Select region');
  const fields = f.fields();
  assert.equal(fields.length, 4);
  assert.equal(f.active(), fields[0]);
  ['10','20','50','70'].forEach((value,i) => { fields[i].value = value; fields[i].oninput(); });
  assert.deepEqual(f.surface().ops.at(-1), ['strokeRect',10,20,40,50]);
  assert.equal(f.button('OK').disabled,false);
  await f.button('OK').onclick();
  assert.equal(f.surface().width,40);
  assert.equal(f.surface().height,50);
  const part = f.surface().ops.find(op=>op[0]==='drawImage')[1];
  assert.deepEqual(part.ops.find(op=>op[0]==='drawImage').slice(2),[-10,-20]);
  assert.equal(f.fields().length,0);
  assert.equal(f.active(),f.button('Pen'));
});

test('invalid, out-of-bounds, fractional and empty coordinates cannot confirm', async () => {
  const f = fixture();
  await f.choose('Select region');
  const fields = f.fields();
  const old = f.surface();
  for (const value of ['', '-1','301','1.5',String(fields[2].value)]) {
    fields[0].value=value; fields[0].oninput();
    assert.equal(f.button('OK').disabled,true);
    await f.button('OK').onclick();
    assert.equal(f.surface(),old);
  }
  fields[0].value='0'; fields[0].oninput();
  assert.equal(f.button('OK').disabled,false);
});

test('pointer drag still crops, removes coordinate controls and ignores stale confirmation', async () => {
  const f=fixture();
  await f.choose('Select region');
  const old=f.surface(), button=f.button('OK');
  old.onpointerdown(f.event(1,70,80));
  old.onpointerup(f.event(1,30,20));
  const result=f.surface();
  assert.equal(result.width,40); assert.equal(result.height,60);
  assert.equal(f.fields().length,0);
  await button.onclick();
  assert.equal(f.surface(),result);
});

test('keyboard confirmation cannot steal an active pointer crop; matching cancel restores it', async () => {
  const f=fixture();
  await f.choose('Select region');
  const old=f.surface(), ok=f.button('OK');
  const fields=f.fields();
  ['10','20','50','70'].forEach((value,i)=>{fields[i].value=value;fields[i].oninput();});
  old.onpointerdown(f.event(1,70,80));
  old.onpointerdown(f.event(2,100,100));
  old.onpointercancel(f.event(2,100,100));
  await ok.onclick();
  assert.equal(f.surface(),old);
  assert.deepEqual(f.captures,[1]);
  old.onpointercancel(f.event(1,70,80));
  await ok.onclick();
  assert.equal(f.surface().width,40);
  assert.equal(f.surface().height,50);
});

test('stale crop canvas cannot capture another pointer after keyboard confirmation', async () => {
  const f=fixture();
  await f.choose('Select region');
  const old=f.surface();
  await f.button('OK').onclick();
  const cropped=f.surface();
  old.onpointerdown(f.event(1,10,20));
  old.onpointerup(f.event(1,30,40));
  assert.equal(f.surface(),cropped);
  assert.deepEqual(f.captures,[]);
});
