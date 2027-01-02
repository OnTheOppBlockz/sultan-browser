// Shortcuts that extensions bring along. Run: node --test test/extension-keys.js
'use strict';
const assert = require('node:assert/strict'), test = require('node:test');
const { shortcuts, pressed } = require('../extension-keys');
const key = (k, code, more = {}) => pressed({ type: 'keyDown', key: k, code, control: false, alt: false, shift: false, meta: false, ...more });
test('reads what the manifest wishes for', () => {
  const list = shortcuts({ commands: { a: { suggested_key: { default: 'Alt+Shift+D' } }, b: { suggested_key: 'Ctrl+Shift+L' }, c: { suggested_key: { default: 'Ctrl+M', windows: 'Alt+M' } }, d: { suggested_key: 'Shift+Alt+A' },
    e: { suggested_key: 'Ctrl+9' }, f: {}, g: { suggested_key: 'Q' } } });
  assert.deepEqual(list.map((x) => x[1]), ['Alt+Shift+D', 'Ctrl+Shift+L', 'Alt+M', 'Alt+Shift+A', '', '', '']); // four at most
  for (const odd of [{}, { commands: null }, { commands: { x: null } }, { commands: { x: { suggested_key: 7 } } }]) assert.ok(shortcuts(odd).every((x) => x[1] === ''));
});
test('writes a key press the same way, whatever the keyboard', () => {
  assert.equal(key('d', 'KeyD', { alt: true, shift: true }), 'Alt+Shift+D');
  assert.equal(key('\u0432', 'KeyD', { alt: true }), 'Alt+D');
  assert.equal(key('!', 'Digit1', { control: true, shift: true }), 'Ctrl+Shift+1');
  assert.equal(key('.', 'Period', { control: true }), 'Ctrl+Period');
  assert.equal(key('ArrowUp', 'ArrowUp', { alt: true }), 'Alt+Up');
});
test('never plain typing, AltGr or a key held down', () => {
  assert.equal(key('d', 'KeyD'), ''); assert.equal(key('D', 'KeyD', { shift: true }), '');
  assert.equal(key('@', 'KeyQ', { control: true, alt: true }), ''); assert.equal(key('d', 'KeyD', { alt: true, isAutoRepeat: true }), '');
});
