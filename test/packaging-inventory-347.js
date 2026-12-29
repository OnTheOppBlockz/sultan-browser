'use strict';
// Offline, read-only accounting check. Run from a checkout: node test/packaging-inventory-347.js.
// Optional first argument is a directory containing the three source manifests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const manifest = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const notices = read('notices.html');
const rootPackage = lock.packages[''];
assert.deepEqual(rootPackage.dependencies, manifest.dependencies, 'direct dependency declaration drift');
assert.deepEqual(rootPackage.devDependencies, manifest.devDependencies, 'development declaration drift');
const names = new Map();
const decode = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
for (const match of notices.slice(notices.indexOf('Full license notices')).matchAll(/<summary>([^<]+)<\/summary>/g)) {
  const row = decode(match[1]).match(/^(\S+) (\S+) \(.+\)$/);
  assert.ok(row, 'unexpected notice heading format');
  const key = `${row[1]}@${row[2]}`;
  names.set(key, (names.get(key) || 0) + 1);
}
assert.ok(names.size > 0, 'notices must not be empty');
const listed = new Map();
for (const [dir, pkg] of Object.entries(lock.packages)) {
  if (!dir || pkg.dev) continue;
  const key = `${dir.split('node_modules/').pop()}@${pkg.version}`;
  listed.set(key, (listed.get(key) || 0) + 1);
}
// All notice rows must correspond to exact runtime-capable lock entries.
for (const [key, count] of names) assert.ok((listed.get(key) || 0) >= count, `notice/version mismatch: ${key}`);
// Non-optional entries should be accounted for. Optional entries may be platform-specific.
const required = new Map();
for (const [dir, pkg] of Object.entries(lock.packages)) {
  if (!dir || pkg.dev || pkg.optional) continue;
  const key = `${dir.split('node_modules/').pop()}@${pkg.version}`;
  required.set(key, (required.get(key) || 0) + 1);
}
for (const [key, count] of required) assert.ok((names.get(key) || 0) >= count, `required runtime entry missing notice: ${key}`);
assert.ok(manifest.build.files.includes('*.html') || manifest.build.files.includes('notices.html'), 'notices must be included in packaging configuration');
console.log(`PASS source manifests agree: ${names.size} distinct notice entries; ${required.size} required, ${listed.size - required.size} optional runtime-capable lock entries.`);
console.log('Scope: source accounting only, not installer inspection, advisory scan, or runtime testing.');
