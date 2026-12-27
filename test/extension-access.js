// Extra access of extensions: only what is still listed, and never half saved. node --test test/extension-access.js
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
function setup(manifest, allowed, answer = 0) {
  const x = { dir: 'd', m: { name: 'E', permissions: [], ...manifest }, ext: { id: 'i', name: 'E' } }, disk = { full: false, saves: 0 };
  const h = { list: { d: { allowed } }, running: new Map([['i', x]]), real: () => true, win: () => null, T: (s) => s, emit() {}, notify() {},
    dialog: { showMessageBox: async () => ({ response: answer }) }, saveList() { if (disk.full) throw new Error('disk full'); disk.saves++; } };
  const { answer: call, has } = require('../extension-calls')(h);
  return { x, h, has, disk, call: (name, ...a) => call(x, name, a) };
}
const want = { permissions: ['cookies'] };
test('an old yes ends when the extension no longer lists the access', async () => {
  const e = setup({ optional_permissions: ['notifications'] }, ['cookies', 'notifications']);
  assert.equal(e.has(e.x, 'cookies'), false); assert.equal(e.has(e.x, 'notifications'), true);
  assert.deepEqual((await e.call('permissions.getAll')).value?.permissions ?? 'no host', ['notifications']);
});
test('yes and no', async () => {
  const yes = setup({ optional_permissions: ['cookies'] }, []), no = setup({ optional_permissions: ['cookies'] }, [], 1);
  assert.equal((await yes.call('permissions.request', want)).value, true); assert.equal(yes.has(yes.x, 'cookies'), true);
  assert.equal((await no.call('permissions.request', want)).value, false); assert.equal(no.has(no.x, 'cookies'), false);
});
test('a full disk changes nothing, in both directions', async () => {
  const e = setup({ optional_permissions: ['cookies'] }, []); e.disk.full = true;
  assert.match((await e.call('permissions.request', want)).error, /disk full/); assert.equal(e.has(e.x, 'cookies'), false);
  e.disk.full = false; await e.call('permissions.request', want); e.disk.full = true;
  assert.match((await e.call('permissions.remove', want)).error, /disk full/); assert.equal(e.has(e.x, 'cookies'), true);
});
