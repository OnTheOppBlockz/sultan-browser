'use strict';
// Regression: classic settings parts stay adjacent and packaged; the shared globals remain available.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const scripts = require('./source').parts('renderer.js');
const parts = ['ui-settings.js', 'ui-settings-guide.js', 'ui-settings-refresh.js'];
const at = scripts.indexOf(parts[0]);
assert.deepEqual(scripts.slice(at, at + parts.length), parts, 'keep settings scripts together in their original order');
const packed = require('../package.json').build.files;
for (const part of parts) assert.equal(packed.filter(f => f === part).length, 1, part + ' must be packaged exactly once');
const calls = [];
const sandbox = vm.createContext({ T: s => s, windowsLight: { addEventListener(event, callback) { calls.push(['windowsLight',event,typeof callback]); } }, document: { getElementById(id) { return { addEventListener(event, callback) { calls.push([id,event,typeof callback]); } }; } } });
for (const part of parts) new vm.Script(fs.readFileSync(path.join(root, part), 'utf8'), { filename: part }).runInContext(sandbox);
assert.deepEqual(calls, [['windowsLight','change','function'],['btn-settings','click','function']], 'settings click handler registered once');
for (const name of ['renderSettings','saveSetting','openTour','hasWhatsNew','openWhatsNew','appendWhatsNewAbout','prettyKey','refreshKeyHints','refreshOpenStartPages','onSettings']) {
  assert.equal(vm.runInContext('typeof ' + name, sandbox), 'function', name + ' stays global');
}
assert.equal(vm.runInContext("prettyKey('CommandOrControl+Shift+X')", sandbox), 'Ctrl+Shift+X');
assert.equal(vm.runInContext("hasWhatsNew('3.4.1')", sandbox), true);
assert.equal(vm.runInContext("hasWhatsNew('0.0.0')", sandbox), false);
assert.equal(vm.runInContext('releaseNotesVersion', sandbox), '');
assert.equal(vm.runInContext('lastLook', sandbox), '');
console.log('PASS settings split order, packaging and shared classic-script initialization');
