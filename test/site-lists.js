// node --test test/site-lists.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { build, has } = require('../site-lists');
test('names and their subdomains match, look-alikes and comments do not', () => {
  const list = build(['# Title: x.test\nbad.test\r\nother.co.uk\n1.2.3.4\nnot a name\n', 'more.test']);
  assert.equal(list.length, 3);
  for (const h of ['bad.test', 'a.b.bad.test', 'other.co.uk', 'more.test']) assert.ok(has(list, h), h);
  for (const h of ['notbad.test', 'bad.test.evil.example', 'co.uk', 'test', 'x.test', '1.2.3.4', '']) assert.ok(!has(list, h), h);
  assert.ok(!has(build([]), 'bad.test'));
});
test('200,000 names keep separate fingerprints', () => {
  const names = Array.from({ length: 200000 }, (_, i) => 'site' + i.toString(36) + (i % 7) + '.test');
  assert.equal(new Set(build([names.join('\n')])).size, new Set(names).size);
});
