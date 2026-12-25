// Run: node --test test/snapshot-coordinate-entry.js
// Actual snapshot controller with simulated DOM, clipboard and canvas.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(path.resolve(__dirname, '../snapshot-ui.js'), 'utf8');

async function fixture() {
  let dialog, active;
  const copied = [], canvases = [];
  const view = { getWebContentsId: () => 1, addEventListener() {}, removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }) };
  function el(tag, props = {}, ...children) {
    const ops = [];
    const ctx = Object.fromEntries(['clearRect','drawImage','strokeRect','fillRect','beginPath','moveTo','lineTo','stroke']
      .map(name => [name, (...args) => ops.push([name, ...args])]));
    const node = {
      tag, ...props, ops, children, disabled: false,
      append(...nodes) { this.children.push(...nodes); },
      replaceChildren(...nodes) { this.children = nodes; },
      setAttribute(name,value) { (this.attrs ||= {})[name] = value; }, focus() { active = this; },
      showModal() { dialog = this; }, close() {}, remove() {},
      getContext: () => ctx,
      setPointerCapture() {},
      getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; },
      toBlob(fn) { fn(this); }
    };
    if (tag === 'canvas') canvases.push(node);
    return node;
  }
  const document = { body: el('body'), get activeElement() { return active; } };
  const ctx = {
    el, document, T: s => s, current: () => ({ view }), safeUrl: () => 'https://example.test/',
    mode: 'real', bossOn: false, closePanel() {}, closeQuick() {}, closeModal() {}, closeGxMenu() {}, toast() {},
    setTimeout: () => 0, clearTimeout() {},
    getComputedStyle: () => ({ getPropertyValue: () => '#123456' }),
    Image: class { width = 300; height = 200; async decode() {} },
    ClipboardItem: class { constructor(data) { this.data = data; } },
    navigator: { clipboard: { async write(items) { copied.push(items[0].data['image/png']); } } },
    window: { sultan: { snapshot: async () => 'fixture' } }
  };
  await vm.runInNewContext(source + '\npageSnapshotImpl.open()', ctx);
  const buttons = () => dialog.children[1].children[1].children;
  const button = name => buttons().find(b => b.textContent === name);
  const surface = () => dialog.children[0].children[0];
  const event = (id, x, y, isPrimary = true) => ({ pointerId: id, clientX: x, clientY: y, isPrimary, button: 0 });
  const fields = () => buttons().filter(b => b.tag === 'label').map(b => b.children[0]);
  const set = values => fields().forEach((f,i) => { f.value = String(values[i]); f.oninput(); });
  const key = (node,key,props={}) => node.onkeydown({ key, preventDefault() {}, ...props });
  return { surface, button, event, fields, set, key, copied, canvases, active: () => active };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
function checkPart(f,w,h,x,y) {
  assert.equal(f.copied.length,1);
  const part=f.copied[0];
  assert.equal(part.width,w);
  assert.equal(part.height,h);
  assert.deepEqual(part.ops.find(op=>op[0]==='drawImage').slice(2),[-x,-y]);
}
test('pixel fields preview reversed corners and copy the exact image rectangle', async () => {
  const f=await fixture();
  assert.equal(f.active(),f.surface());
  assert.deepEqual(f.fields().map(n=>n.value),['0','0','300','200']);
  f.set([50,70,10,20]);
  assert.deepEqual(f.surface().ops.at(-1),['strokeRect',10,20,40,50]);
  assert.equal(f.button('OK').disabled,false);
  await f.button('OK').onclick();
  checkPart(f,40,50,10,20);
});
test('invalid, empty, fractional and zero-area coordinates cannot confirm', async () => {
  const f=await fixture();
  const field=f.fields()[0], old=f.surface();
  for (const value of ['', '-1','301','1.5','300']) {
    field.value=value; field.oninput();
    assert.equal(field.attrs['aria-invalid'],'true');
    assert.equal(f.button('OK').disabled,true);
    await f.button('OK').onclick();
    await f.key(field,'Enter');
    await f.key(old,'Enter');
    assert.equal(f.surface(),old);
    assert.equal(f.copied.length,0);
  }
  field.value='10'; field.oninput();
  assert.equal(f.button('OK').disabled,false);
  await f.key(field,'Enter');
  checkPart(f,290,200,10,0);
});
test('arrow controls retain original initial selection and sync numeric fields', async () => {
  const f=await fixture();
  await f.key(f.surface(),'ArrowRight');
  assert.deepEqual(f.fields().map(n=>n.value),['75','50','225','150']);
  await f.key(f.surface(),'ArrowRight',{ctrlKey:true});
  await f.key(f.surface(),'ArrowDown',{shiftKey:true,ctrlKey:true});
  assert.deepEqual(f.fields().map(n=>n.value),['76','50','226','151']);
  await f.key(f.surface(),'Enter');
  checkPart(f,150,101,76,50);
});
test('pointer crop remains immediate and stale confirmation cannot copy twice', async () => {
  const f=await fixture(), old=f.surface(), button=f.button('OK');
  old.onpointerdown(f.event(1,70,80));
  old.onpointermove(f.event(2,200,100));
  old.onpointerup(f.event(2,200,100));
  assert.equal(f.copied.length,0);
  old.onpointerup(f.event(1,30,20));
  await settle();
  checkPart(f,40,60,30,20);
  await button.onclick();
  assert.equal(f.copied.length,1);
});
test('untouched canvas Enter still copies the entire visible area', async () => {
  const f=await fixture();
  await f.key(f.surface(),'Enter');
  checkPart(f,300,200,0,0);
});
