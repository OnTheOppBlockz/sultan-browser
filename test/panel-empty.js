// Source-level contract for empty panel presentation, no browser requirements.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const renderer = require('./source')('renderer.js');
const a = renderer.indexOf('function panelEmpty('), b = renderer.indexOf('/* ---------- drag rows', a);
assert(a >= 0 && b > a, 'shared empty state helper');
function node(tag, props = {}, ...children) {
  return { tag, ...props, children, attrs: {}, append(...items) { this.children.push(...items); },
    setAttribute(key, value) { this.attrs[key] = value; } };
}
const context = vm.createContext({el: node, document: { createElementNS(ns, tag) {
  assert.equal(ns, 'http://www.w3.org/2000/svg'); return node(tag);
}}});
vm.runInContext(renderer.slice(a, b) + '\nthis.make = panelEmpty;', context);
const kinds = ['favorites', 'later', 'downloads', 'history', 'videos', 'logins'];
const paths = new Set();
const action = node('button');
for (const kind of kinds) {
  const box = context.make(kind, 'translated <text>', action, kind === 'downloads');
  assert.equal(box.className, 'empty panel-empty');
  const [icon, text, button] = box.children;
  assert.equal(icon.tag, 'svg');
  assert.equal(icon.attrs['aria-hidden'], 'true');
  assert.equal(icon.attrs.focusable, 'false');
  assert(icon.children[0].attrs.d);
  paths.add(icon.children[0].attrs.d);
  assert.equal(text.textContent, 'translated <text>');
  assert.equal(button, action, 'reuse the original button and its handler');
  assert.equal(box.attrs.role, kind === 'downloads' ? 'status' : undefined);
  assert.equal(context.make(kind, 'Text').children.length, 2);
}
assert.equal(paths.size, kinds.length, 'six individual icons');
assert(renderer.includes("list.length\n      ? el('div', { className: 'empty quiet-empty quiet-empty--search', textContent: T('No matches.') })"));
assert(renderer.includes("mode === 'real' && !watchLater.length"));
assert(renderer.includes("mode === 'real' && !privateVideos.length"));
assert(read('bookmarks-ui.js').includes("!q && !favorites.length\n        ? panelEmpty('favorites'"));
assert(read('downloads-ui.js').includes("!query && mode === 'real'\n    ? panelEmpty('downloads'"));
assert(read('history-ui.js').includes("mode === 'real' && !history.length && !query && ranges.value === 'all'"));
assert(require('./source')('styles.css').includes('body:not(.plain) .panel-empty'));
assert(require('./source')('styles.css').includes('.panel-empty-copy { margin: 0; max-width: 32ch; overflow-wrap: anywhere; }'));
console.log('PASS: six unique decorative icons; safe text, reused action, status semantics, true empty-state guards, decoy and wrapping scopes');
