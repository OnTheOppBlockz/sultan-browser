const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { readManifest } = require('../extensions');
const manifest = { name: 'Example', manifest_version: 3, version: '1.2' };

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sultan-manifest-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'manifest.json');
  return { dir, file, write: patch => fs.writeFile(file, JSON.stringify({ ...manifest, ...patch })) };
}

test('permission review separates required, optional and script access without returning paths or code', async t => {
  const { dir, write } = await fixture(t);
  await write({ permissions: ['storage', 'storage'], host_permissions: ['<all_urls>'],
    optional_permissions: ['tabs'], optional_host_permissions: ['https://example.org/*'],
    content_scripts: [{ matches: ['https://example.com/*'], js: ['ignored.js'] }] });
  assert.deepEqual(await readManifest(dir), { name: 'Example', version: '1.2', groups: {
    permissions: ['storage'], host_permissions: ['<all_urls>'], optional_permissions: ['tabs'],
    optional_host_permissions: ['https://example.org/*'], 'content_scripts.matches': ['https://example.com/*'],
  } });
  await write({ manifest_version: 2, permissions: ['https://example.com/*'] });
  assert.deepEqual((await readManifest(dir)).groups.permissions, ['https://example.com/*']);
});

test('rejects missing, invalid, oversized and misleading manifests', async t => {
  const { dir, file, write } = await fixture(t);
  await assert.rejects(readManifest(dir));
  for (const patch of [{ name: 'x\u202ey' }, { version: null }, { manifest_version: 1 },
    { permissions: [42] }, { host_permissions: null }, { content_scripts: [{}] }]) {
    await write(patch);
    await assert.rejects(readManifest(dir));
  }
  for (const raw of ['{', Buffer.alloc(1024 * 1024 + 1)]) {
    await fs.writeFile(file, raw);
    await assert.rejects(readManifest(dir));
  }
});

test('does not follow a linked manifest', { skip: process.platform === 'win32' }, async t => {
  const { dir, file } = await fixture(t);
  const target = path.join(dir, 'other.json');
  await fs.writeFile(target, JSON.stringify(manifest));
  await fs.symlink(target, file);
  await assert.rejects(readManifest(dir));
});
