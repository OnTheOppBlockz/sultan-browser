// Files an extension saves: what it may ask for, and what it learns. Run: node --test test/extension-downloads.js
'use strict';
const assert = require('node:assert/strict'), test = require('node:test');
const create = require('../extension-downloads');
function setup(more = {}) {
  const saved = [], events = [];
  const calls = create({ save: (url, name, tell) => saved.push({ url, name, tell }), emit: (name, make, x) => events.push([name, make(x)[0]]), fail: (m) => { throw new Error(m); }, has: (x) => x.may !== false });
  const x = { m: { host_permissions: ['https://chosen.test/*'] }, ...more };
  return { saved, events, x, get: (o, who = x) => calls['downloads.download'](who, o), find: (q, who = x) => calls['downloads.search'](who, q), cancel: (id, who = x) => calls['downloads.cancel'](who, id) };
}
test('only the name of a path counts, without signs Windows refuses', async () => {
  assert.equal(create.cleanName('../../a/b\\\\c: d?.jpg'), 'c_ d_.jpg'); assert.equal(create.cleanName(undefined), '');
});
test('addresses that are no files of the web are refused, and so is an extension without the permission', async () => {
  const s = setup();
  for (const url of ['file:///C:/x', 'javascript:1', 'sultan-video://1', 'chrome://x', '', null, 7, {}]) await assert.rejects(s.get({ url }), /Invalid URL/);
  await assert.rejects(s.get(null), /Invalid URL/); await assert.rejects(s.get({ url: 'https://a.test/', method: 'POST' }), /Not supported/);
  await assert.rejects(setup({ may: false }).get({ url: 'https://a.test/' }), /no permission/); assert.equal(s.saved.length, 0);
});
test('"only on sites I choose" counts for downloads too', async () => {
  const s = setup({ limited: true });
  await assert.rejects(s.get({ url: 'https://elsewhere.test/?what=you+read' }), /this site/);
  s.get({ url: 'https://chosen.test/a' }); s.get({ url: 'data:text/plain,a' }); assert.equal(s.saved.length, 2);
});
test('it hears how its own file goes, and nothing of the files of others', async () => {
  const s = setup(), other = { m: {} }, p = s.get({ url: 'https://a.test/f', filename: 'x/f.bin' });
  let stopped = 0; s.saved[0].tell({ id: 5, name: 'f.bin', cancel: () => stopped++ }); assert.equal(await p, 5);
  s.saved[0].tell({ id: 5, state: 'progressing', received: 3, total: 9 }); await s.cancel(5, other); assert.equal(stopped, 0); await s.cancel(5); assert.equal(stopped, 1);
  s.saved[0].tell({ id: 5, state: 'completed', received: 9, total: 9 }); s.saved[0].tell({ id: 5, state: 'completed', received: 9, total: 9, check: 'clean' });
  assert.deepEqual(s.events.map((e) => e[0]), ['downloads.onCreated', 'downloads.onChanged']); assert.deepEqual(s.events[1][1].state, { previous: 'in_progress', current: 'complete' });
  const [file] = await s.find({ id: 5 }); assert.equal(file.filename, 'f.bin'); assert.ok(!('cancel' in file)); assert.deepEqual(await s.find({}, other), []);
});
test('a refused program and too many at once', async () => {
  const s = setup(), p = s.get({ url: 'https://a.test/t.exe' }); s.saved[0].tell({ refused: true }); await assert.rejects(p, /USER_CANCELED/);
  for (let i = 1; i <= 20; i++) { s.get({ url: 'https://a.test/' + i }); s.saved[i].tell({ id: i, name: String(i), cancel() {} }); }
  await assert.rejects(s.get({ url: 'https://a.test/21' }), /Too many/);
});
