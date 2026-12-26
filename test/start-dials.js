// Run: node --test test/start-dials.js. Uses the real dial handlers in a small DOM stand-in.
// Real browser layout, screen-reader and Electron integration are separate checks.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const bookmarks = require('../bookmarks');
const source = fs.readFileSync(process.env.START_SOURCE || path.join(__dirname, '../start.js'), 'utf8');
function page() {
  let created = 0, direction = 'ltr';
  const sent = [], doc = {};
  class Node {
    constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.dataset = {}; this.style = { setProperty() {} }; this.classList = { add() {}, remove() {} }; this.textContent = ''; this.parts = {}; }
    set innerHTML(_) { for (const tag of ['b','span','small']) this.parts[tag] = new Node(tag); }
    get textContent() { return this.value + Object.values(this.parts || {}).map(x => x.textContent).join(''); }
    set textContent(v) { this.value = v; }
    querySelector(tag) { return this.parts[tag]; }
    querySelectorAll(tag) { return this.children.filter(n => n.tag === tag); }
    addEventListener(name, fn) { this.events[name] = fn; }
    setAttribute() {}
    after() {}
    hidePopover() {}
    contains(node) { for (let n = node; n; n = n.parentElement || n.parentNode || n.parent) if (n === this) return true; return false; }
    focus() { doc.activeElement = this; }
    getBoundingClientRect() { return { left: 0, top: 0 }; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
    insertBefore(from, to) { this.children.splice(this.children.indexOf(from), 1); const i = this.children.indexOf(to); this.children.splice(i < 0 ? this.children.length : i, 0, from); }
    get previousElementSibling() { return this.parent.children[this.parent.children.indexOf(this) - 1]; }
    get nextElementSibling() { return this.parent.children[this.parent.children.indexOf(this) + 1]; }
    get nextSibling() { return this.nextElementSibling; }
  }
  const dials = new Node('div'), menu = new Node('div');
  doc.getElementById = id => id === 'dials' ? dials : menu;
  doc.createElement = tag => { created++; return new Node(tag); };
  const ctx = vm.createContext({ document: doc, window: { postMessage: m => sent.push(m) }, URL, T: s => s, still: true, getComputedStyle: () => ({ direction }) });
  vm.runInContext(source.split('/* ---------------- speed dial ---------------- */')[1].split('drawDials(Array.isArray(data.d)')[0], ctx);
  return { dials, sent, doc, draw: items => { ctx.items = items; vm.runInContext('drawDials(items)', ctx); }, count: () => created, rtl: () => { direction = 'rtl'; } };
}
const items = Array.from({ length: 500 }, (_, i) => ({ title: 'Site ' + i, url: 'https://example.test/' + i, folderId: i % 2 ? 'folder-1' : '' }));
test('500 items: cap the grid, skip redundant DOM construction and keep focus', () => {
  const p = page(); p.draw(items);
  assert.equal(p.dials.children.length, 12);
  const a = p.dials.children[0]; a.focus();
  const count = p.count(); p.draw(items);
  assert.equal(p.count(), count); assert.equal(p.doc.activeElement, a);
});
test('title change past character 60 updates full label and restores focus', () => {
  const p = page(), title = 'a'.repeat(100);
  p.draw([{ ...items[0], title: title + ' old' }]);
  p.dials.children[0].focus();
  p.draw([{ ...items[0], title: title + ' new' }]);
  const a = p.dials.children[0];
  assert.equal(a.title, title + ' new');
  assert.equal(a.querySelector('span').textContent, title + ' new');
  assert.equal(p.doc.activeElement, a);
});
test('keyboard moves visually left in RTL and retains focus', () => {
  const p = page(); p.draw(items); p.rtl();
  const a = p.dials.children[0];
  a.events.keydown({ key: 'ArrowLeft', ctrlKey: true, shiftKey: true, preventDefault() {} });
  assert.equal(p.dials.children[1], a); assert.equal(p.doc.activeElement, a);
  assert.equal(p.sent[0].value[1], items[0].url);
});
test('drag reorder keeps 500 links, folder records and the tail in the store', () => {
  const folder = { type: 'folder', id: 'folder-1', title: 'Folder' };
  const original = [items[0], folder, ...items.slice(1)];
  const p = page(); p.draw(original.filter(x => x.url));
  const a = p.dials.children[0], b = p.dials.children[11];
  a.events.dragstart({ dataTransfer: { clearData() {}, setData() {} } });
  b.events.drop({ preventDefault() {} });
  const result = bookmarks.change(original, { op: 'dial-order', order: p.sent[0].value });
  assert.equal(result.length, 501); assert.equal(result[1], folder);
  assert.equal(result[12], a.dataset.key === items[0].url ? items[0] : null);
  assert.deepEqual(result.slice(13), original.slice(13));
  assert.deepEqual(new Set(result), new Set(original));
});
