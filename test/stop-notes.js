// Why Sultan stopped is written down, without anything about you. Run: node --test test/stop-notes.js
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-why-')), 'why.txt');
const note = require('../stop-notes')(() => file, '9.9.9');
const lines = () => fs.readFileSync(file, 'utf8').trim().split('\n');
test('time, version and reason, twenty at most', () => {
  for (let i = 0; i < 25; i++) note('the window stopped', 'crashed ' + i);
  assert.equal(lines().length, 20);
  assert.match(lines().at(-1), /^\d{4}-\d\d-\d\dT[\d:]{8}Z \| Sultan 9\.9\.9 \| the window stopped \| crashed 24$/);
});
test('an error leaves its kind and place, never its words', () => {
  const e = new TypeError('Cannot open https://my-private-site.test/?q=secret'); e.stack = 'TypeError: https://my-private-site.test\n at go (C:\\Users\\Jo\\app\\main.js:12:3)';
  note('an error inside Sultan', e);
  assert.match(lines().at(-1), /TypeError main\.js:12$/); assert.doesNotMatch(lines().join(), /private|secret|Jo/);
});
test('a place that cannot be written to is no problem', () => { assert.doesNotThrow(() => require('../stop-notes')(() => path.join(file, 'no', 'x'), '1')('x')); });
