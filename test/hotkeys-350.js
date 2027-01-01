// A pure module split: verify its loading boundary and simulated shell keyboard behavior.
// Run node test/hotkeys-350.js (no Electron or internet required).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const main = read('main.js');
assert.ok(main.includes("const { hotkeyHandler, pageKeyHandler } = require('./main-hotkeys')(ctx);"), 'Load the extracted module at its original boundary');
assert.ok(main.length < 116000, 'Leave useful room in main.js');
assert.ok(require('../package.json').build.files.includes('main-hotkeys.js'), 'The extracted runtime file ships');
let win, nextTimer = 0;
const handlers = new Map(), timers = new Map(), actions = [];
const ipcMain = { on(name, fn) { assert.ok(!handlers.has(name)); handlers.set(name, fn); } };
const moduleBox = { exports: {} };
vm.runInNewContext(read('main-hotkeys.js'), {
  module: moduleBox,
  require(name) { assert.equal(name, 'electron'); return { ipcMain }; },
  setTimeout(fn, duration) { assert.equal(duration, 400); timers.set(++nextTimer, fn); return nextTimer; },
  clearTimeout(id) { timers.delete(id); },
}, { filename: 'main-hotkeys.js' });
const { hotkeyHandler, pageKeyHandler } = moduleBox.exports({ get mainWin() { return win; } });
const makeWindow = label => ({
  isDestroyed: () => false,
  isFullScreen: () => false,
  setFullScreen(value) { actions.push([label, 'fullscreen', value]); },
  webContents: { send(channel, action) { actions.push([label, channel, action]); } },
});
const press = (key, extra = {}) => ({ type: 'keyDown', key, code: '', control: false, alt: false, shift: false, ...extra });
function event() { return { prevented: 0, preventDefault() { this.prevented++; } }; }
function shell(input, prevented, expected) {
  const e = event(); actions.length = 0; hotkeyHandler(e, input);
  assert.equal(e.prevented, prevented); assert.deepEqual(actions, expected);
}
win = makeWindow('one');
shell(press('l', { control: true }), 1, [['one', 'hotkey', 'focus-url']]);
shell(press('F11'), 1, [['one', 'fullscreen', true]]);
shell(press('x'), 0, []);
shell(press('l', { control: true, type: 'keyUp' }), 0, []);
win = makeWindow('two');
shell(press('t', { control: true }), 1, [['two', 'hotkey', 'new-tab']]);
win = null;
shell(press('t', { control: true }), 0, []);
win = makeWindow('three');
let e = event(); actions.length = 0;
pageKeyHandler({ id: 1 }, e, press('l', { control: true, code: 'KeyL' }));
assert.equal(e.prevented, 1); assert.deepEqual(actions, [['three', 'hotkey', 'focus-url']]);
assert.equal(timers.size, 0);
e = event(); actions.length = 0;
pageKeyHandler({ id: 2 }, e, press('s', { control: true, code: 'KeyS' }));
assert.equal(e.prevented, 0); assert.equal(actions.length, 0); assert.equal(timers.size, 1);
// A page-consumed shortcut remains consumed; an unconsumed one is sent to the shell.
assert.equal(handlers.size, 1); const pageKey = handlers.get('page-key'); assert.equal(typeof pageKey, 'function');
pageKey({ sender: { id: 2 } }, 'KeyS', true);
assert.equal(timers.size, 0); assert.equal(actions.length, 0);
pageKeyHandler({ id: 2 }, event(), press('s', { control: true, code: 'KeyS' }));
pageKey({ sender: { id: 2 } }, 'KeyS', false);
assert.equal(timers.size, 0); assert.deepEqual(actions, [['three', 'hotkey', 'save-page']]);
actions.length = 0;
pageKeyHandler({ id: 3 }, event(), press('s', { control: true, code: 'KeyS' }));
const settle = [...timers.values()][0]; settle(); settle();
assert.equal(timers.size, 0); assert.deepEqual(actions, [['three', 'hotkey', 'save-page']]);
console.log('PASS extraction boundary, packaging, shell and guest keyboard routing, live window and timer cleanup');
