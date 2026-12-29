// Extensions with less than they ask for: chosen sites, single permissions off. node --test test/extension-limits.js
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { cleanLimits, narrow, limitManifest, readManifest, allowsHost } = require('../extension-files');
const M = { manifest_version: 3, name: 'E', version: '1', permissions: ['storage', 'tabs', 'cookies', 'activeTab'], host_permissions: ['<all_urls>'], optional_host_permissions: ['*://*/*'],
  content_scripts: [{ matches: ['*://*/*'], js: ['a.js'] }, { matches: ['https://www.video.test/watch*'], js: ['b.js'] }, { matches: ['https://other.test/*'], js: ['c.js'] }] };

test('only real site names are kept', () => {
  assert.deepEqual(cleanLimits({ sites: ['https://www.Video.test/watch?x=1', 'video.test', '*', 'a b', 'file:///etc', ''] }), { sites: ['video.test'], off: [] });
  assert.deepEqual(cleanLimits({ sites: [], off: ['cookies', 'storage', '__proto__'] }), { sites: [], off: ['cookies'] });
  for (const nothing of [null, {}, 'x', { sites: 'all', off: [] }]) assert.equal(cleanLimits(nothing), null);
});
test('chosen sites reach the engine: access and scripts', () => {
  const m = narrow(M, { sites: ['video.test'], off: [] });
  assert.deepEqual(m.host_permissions, ['*://*.video.test/*']); assert.equal(m.optional_host_permissions, undefined);
  assert.deepEqual(m.content_scripts.map((c) => c.matches), [['*://*.video.test/*'], ['https://www.video.test/watch*']]);
  assert(allowsHost(m, 'https://www.video.test/') && allowsHost(m, 'http://video.test/') && !allowsHost(m, 'https://other.test/') && !allowsHost(m, 'https://notvideo.test/'));
  assert.deepEqual(narrow({ ...M, host_permissions: ['https://a.test/*'] }, { sites: ['b.test'], off: [] }).host_permissions, [], 'choosing never adds a site');
  const none = narrow(M, { sites: [], off: [] }); assert.deepEqual([none.host_permissions, none.content_scripts], [[], []]);
  assert.deepEqual(narrow(M, { sites: ['127.0.0.1'], off: [] }).host_permissions, ['*://127.0.0.1/*']);
});
test('single permissions: the engine keeps what Sultan answers itself', () => {
  const l = { sites: null, off: ['tabs', 'cookies'] };
  assert.deepEqual(narrow(M, l).permissions, ['storage', 'cookies', 'activeTab']);
  assert.deepEqual(narrow(M, l, true).permissions, ['storage', 'activeTab']);
  assert.deepEqual(M.permissions.length, 4, 'the original stays');
});
test('on the disk: smaller, still whole for Sultan, and back again', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-limits-')), file = path.join(dir, 'manifest.json'), was = JSON.stringify(M, null, 2);
  try {
    fs.writeFileSync(file, was);
    limitManifest(dir, null); assert.deepEqual(fs.readdirSync(dir), ['manifest.json']);
    for (const site of ['a.test', 'b.test']) { limitManifest(dir, { sites: [site], off: [] }); assert.deepEqual(JSON.parse(fs.readFileSync(file)).host_permissions, ['*://*.' + site + '/*']); }
    assert.deepEqual(readManifest(dir).host_permissions, ['<all_urls>']);
    limitManifest(dir, null); assert.equal(fs.readFileSync(file, 'utf8'), was);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
