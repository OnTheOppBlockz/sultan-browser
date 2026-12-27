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

const { matches, coversSites, allowsHost, reach } = require('../extension-files');
const scopes = [
  [['https://a.test/*'], 'https://a.test/x', true, 'https://a.test/other/*', true, ['https://a.test']],
  [['https://a.test/*'], 'http://a.test/x', false, '*://a.test/*', false, ['https://a.test']],
  [['*://*.a.test/*'], 'https://x.a.test/', true, 'http://*.x.a.test/*', true, ['*://*.a.test']],
  [['*://*.a.test/*'], 'https://a.test/', true, 'https://a.test/*', true, ['*://*.a.test']],
  [['*://*.a.test/*'], 'https://ba.test/', false, 'https://ba.test/*', false, ['*://*.a.test']],
  [['https://a.test/*'], 'https://x.a.test/', false, 'https://*.a.test/*', false, ['https://a.test']],
  [['https://*/*'], 'https://z.test/', true, 'https://*.z.test/*', true, ['https://*']],
  [['https://*/*'], 'http://z.test/', false, '*://*/*', false, ['https://*']],
  [['http://*/*', 'https://*/*'], 'http://z.test/', true, '*://*/*', true, 'all'],
  [['http://a.test/*', 'https://a.test/*'], 'https://a.test/', true, '*://a.test/*', true, ['http://a.test', 'https://a.test']],
  [['<all_urls>'], 'https://z.test/', true, 'file:///*', false, 'all'],
  [['<all_urls>'], 'file:///local', false, 'not a pattern', false, 'all'],
  [['ftp://a.test/*'], 'ftp://a.test/', false, 'ftp://a.test/*', false, ['ftp://a.test/*']],
  [['http://localhost:9000/*'], 'http://localhost:9001/', true, 'http://localhost/*', true, ['http://localhost']],
  [['https://*.a.test/*'], 'https://a.test.evil.test/', false, 'https://a.test.evil.test/*', false, ['https://*.a.test']],
  [['http://[::1]:8000/*'], 'http://[::1]:8001/', true, 'http://[::1]/*', true, ['http://[::1]']],
];
for (const [grants, url, access, requested, contained, warning] of scopes) {
  test(grants.join(' + ') + ' / ' + requested + ' / ' + url, async () => {
    const m = { host_permissions: grants }, e = setup(m, []);
    assert.equal(grants.some(p => matches(p, url)), access);
    assert.equal(allowsHost(m, url), access);
    assert.equal(coversSites(grants, requested), contained);
    assert.equal((await e.call('permissions.contains', { origins: [requested] })).value, contained);
    assert.equal((await e.call('permissions.request', { origins: [requested] })).value, contained);
    assert.deepEqual(reach(m), warning);
  });
}
test('legacy declarations, optional sites and content scripts in the warning', async () => {
  const m = { permissions: ['https://a.test/*'], optional_host_permissions: ['https://b.test/*'],
    content_scripts: [{ matches: ['http://c.test/folder/*'] }] };
  const e = setup(m, []);
  assert.equal(allowsHost(m, 'https://b.test/'), false);
  assert.equal((await e.call('permissions.contains', { origins: ['http://c.test/*'] })).value, false);
  assert.deepEqual(reach(m), ['https://a.test', 'https://b.test', 'http://c.test']);
});
