// Runs the actual search helpers without Electron: node test/settings-search-policy.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../settings-layout.js'), 'utf8');
const document = { activeElement: null };
const context = vm.createContext({ SULTAN_LANG: 'en-US', interactive: 'button', document });
vm.runInContext(source, context);
const run = code => vm.runInContext(code, context);
assert(run("settingsMatches('Compact tabs', settingsSearchWords('tabs compact'))"));
assert(run("settingsMatches('Café', settingsSearchWords('cafe'))"));
assert(run("settingsMatches('Ctrl+−', settingsSearchWords('CTRL + -'))"));
assert(run("settingsMatches('Look and feel Spacing', settingsSearchWords('spacing look'))"));
assert(!run("settingsMatches('Compact tabs', settingsSearchWords('tabs wallpaper'))"));
assert.equal(run("normalizeSettingsSearch('عَرَبِيّ', 'ar')"), 'عَرَبِيّ');
assert.equal(run("normalizeSettingsSearch('İSTANBUL', 'tr')"), 'istanbul');
const node = (textContent, attrs = {}, children = []) => ({
  textContent, id: attrs.id || '', dataset: { setting: attrs.setting },
  getAttribute: name => attrs[name] || null,
  querySelectorAll: () => children,
});
context.row = node('Size of buttons and menus', {}, [
  node('', { id: 'look-shellScale', 'aria-label': 'Interface scale' }),
  Object.assign(node('', { placeholder: 'Search engine address' }), { value: 'private-test-value' }),
]);
assert(run("settingsMatches(settingsSearchText({ textContent: 'Check downloads for viruses', dataset: {}, id: '', getAttribute: () => null, querySelectorAll: () => [] }), settingsSearchWords('antivirus'))"), 'everyday words');
assert(run("settingsMatches(settingsSearchText(row), settingsSearchWords('zoom menus'))"));
assert(run("settingsMatches(settingsSearchText(row), settingsSearchWords('interface scale'))"));
assert(run("settingsMatches(settingsSearchText(row), settingsSearchWords('address engine'))"));
assert(!run("settingsMatches(settingsSearchText(row), settingsSearchWords('private-test-value'))"));
// Hidden, disabled and unfocusable candidates must not swallow Enter.
const candidate = (visible, disabled, focusable) => ({
  disabled, getClientRects: () => visible ? [1] : [],
  getAttribute: () => null,
  focus() { if (focusable) document.activeElement = this; },
});
const last = candidate(true, false, true);
context.root = { querySelectorAll: () => [
  candidate(false, false, true), candidate(true, true, true),
  candidate(true, false, false), last,
] };
let prevented = false;
context.event = { key: 'Enter', target: {}, preventDefault: () => { prevented = true; } };
run('focusSettingsResult(root, event)');
assert(prevented);
assert.equal(document.activeElement, last);
console.log('PASS settings search normalization, aliases, input privacy, and focus');
