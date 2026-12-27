const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const tabs = source('ui-tabs.js');
assert.match(tabs, /class="close" title="Close tab"/);
const js = source('ui-address-bar.js');
const block = js.slice(js.indexOf('let tooltipTab;'), js.indexOf('for (const [button, step] of navButtons)'));
const reload = {};
const makeTab = () => {
  const close = { title: 'Close tab' };
  const t = { loading: false, sleeping: false, view: {}, tab: { querySelector: () => close, classList: { contains: () => t.loading } }, close };
  return t;
};
const first = makeTab(), second = makeTab();
let active = first, observe;
const ctx = { current: () => active, document: { getElementById: () => reload }, T: s => 'localized:' + s, navButtons: [],
  MutationObserver: class { constructor(cb) { observe = cb; } disconnect() {} observe() {} } };
const run = vm.runInNewContext(block + '\nupdateNav', ctx);
run(); assert.equal(first.close.title, 'localized:Close tab (Ctrl+W)');
first.loading = true; observe(); assert.match(reload.title, /localized:Cancel.*localized:Loading/);
active = second; run(); assert.equal(first.close.title, 'localized:Close tab'); assert.equal(second.close.title, 'localized:Close tab (Ctrl+W)'); assert.equal(reload.title,'localized:Reload (F5)');
second.loading = true; second.sleeping = true; observe(); assert.equal(reload.title, 'localized:Reload (F5)');
const toolbar = source('toolbar-ui.js');
const snippet = toolbar.slice(toolbar.indexOf('  for (const [id, label, keys, shortcut]'), toolbar.indexOf("  let last = '';"));
const buttons = new Map();
vm.runInNewContext(snippet, { T: s => 'localized:' + s, document: { getElementById: id => {
  const button = { setAttribute(key, value) { this[key] = value; } }; buttons.set(id, button); return button;
} } });
for (const [id, title, shortcut] of [
  ['btn-home','Start page','Alt+Home'], ['btn-history','History','Control+H'], ['btn-downloads','Downloads','Control+J'], ['btn-snapshot','Page snapshot','Control+Shift+S']
]) {
  assert.match(buttons.get(id).title, new RegExp('localized:' + title));
  assert.equal(buttons.get(id)['aria-keyshortcuts'], shortcut);
}
assert.match(toolbar, /T\('Move list item'\)/);
console.log('PASS: active vs background close, loading/sleeping, 4 shortcuts, move item label source');
