'use strict';
// Deterministic, small, synthetic corruption corpus. No personal data or network.
// Run this file separately (node --test test/reader-mutations.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const Module = require('node:module');
const sync = require('../sync');
const unfinished = require('../unfinished');
const { unpack, readManifest, PackageError } = require('../extension-files');
const rules = require('../extension-rules');

const CASES = 2000;
function* mutations(input, seed) {
  let n = seed >>> 0;
  function rand(max) { n ^= n << 13; n ^= n >>> 17; n ^= n << 5; return (n >>> 0) % max; }
  for (let i = 0; i < CASES; i++) {
    let v = Buffer.from(input);
    switch (i % 5) {
      case 0: v = v.subarray(0, rand(v.length + 1)); break;
      case 1: v[rand(v.length)] ^= 1 << rand(8); break;
      case 2: for (let j = 0; j < 3; j++) v[rand(v.length)] = rand(256); break;
      case 3: v = Buffer.concat([v, Buffer.from([rand(256), rand(256)])]); break;
      case 4: { const at = rand(v.length); v = Buffer.concat([v.subarray(0, at), v.subarray(at + 1)]); break; }
    }
    yield v;
  }
}
function temp(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-readers-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
function encrypted(t, seal, open, seed) {
  const value = { sample: ['local synthetic data', 123] };
  const input = seal(value);
  assert.deepEqual(open(input), value);
  let accepted = 0, rejected = 0;
  for (const damaged of mutations(input, seed)) {
    let result;
    try { result = open(damaged); }
    catch (e) { assert.ok(e instanceof Error); rejected++; continue; }
    assert.deepEqual(result, value); accepted++;
  }
  assert.equal(accepted + rejected, CASES);
  assert.ok(rejected > 0);
  t.diagnostic(accepted + ' accepted; ' + rejected + ' rejected');
}
test('sync file: 2,000 mutations', t => {
  const key = Buffer.alloc(20, 7);
  encrypted(t, x => sync.seal(key, x), b => sync.open(key, b), 0x72695f31);
});
test('backup file: 2,000 mutations (test-only fast KDF)', t => {
  // Mock only the expensive KDF in this isolated require. Real backup header,
  // salt handling, AEAD authentication and JSON decoding remain in use.
  const original = Module._load;
  const filename = require.resolve('../password');
  const previous = require.cache[filename];
  delete require.cache[filename];
  let backup;
  try {
    Module._load = function(request, parent, ...args) {
      if (request === 'node:crypto' && parent?.filename === filename) return {
        ...crypto, scryptSync(p, salt, size, opts) {
          return crypto.createHash('sha256').update(p).update(salt).update(String(opts.N)).digest().subarray(0, size);
        },
      };
      return original.call(this, request, parent, ...args);
    };
    backup = require('../password');
  } finally { Module._load = original; delete require.cache[filename]; if (previous) require.cache[filename] = previous; }
  encrypted(t, x => backup.sealBackup('synthetic-password', x), b => backup.openBackup('synthetic-password', b), 0x72695f32);
});
test('unfinished journal: 2,000 mutations', t => {
  const dir = temp(t), note = path.join(dir, 'journal.json'), sentinel = path.join(dir, 'keep.txt');
  fs.writeFileSync(sentinel, 'keep');
  const source = Buffer.from(JSON.stringify([{ file: 'relative-fixture', identity: { kind: 'file', ino: '2' } }, null, 'old-relative-fixture']));
  for (const damaged of mutations(source, 0x72695f33)) {
    fs.writeFileSync(note, damaged);
    unfinished(() => note).clean();
    assert.equal(fs.readFileSync(sentinel, 'utf8'), 'keep');
  }
});
const manifest = { manifest_version: 3, name: 'Fixture', version: '1', permissions: ['storage'] };
function zip() {
  const n = Buffer.from('manifest.json'), data = Buffer.from(JSON.stringify(manifest)), crc = zlib.crc32(data);
  const local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(n.length, 28);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + n.length, 12); end.writeUInt32LE(local.length + n.length + data.length, 16);
  return Buffer.concat([local, n, data, central, n, end]);
}
for (const kind of ['zip', 'crx']) test(kind + ' package: 2,000 mutations', t => {
  const dir = temp(t), target = path.join(dir, 'unpacked');
  const bytes = kind === 'zip' ? zip() : Buffer.concat([Buffer.from('Cr24'), Buffer.from([3,0,0,0,0,0,0,0]), zip()]);
  fs.mkdirSync(target); unpack(bytes, target); assert.deepEqual(readManifest(target), manifest);
  for (const damaged of mutations(bytes, kind === 'zip' ? 0x72695f34 : 0x72695f35)) {
    fs.rmSync(target, { recursive: true, force: true }); fs.mkdirSync(target);
    try { unpack(damaged, target); }
    catch (e) { assert.ok(e instanceof PackageError, String(e)); continue; }
    assert.deepEqual(readManifest(target), manifest);
  }
});
test('extension manifest: 2,000 mutations', t => {
  const dir = temp(t), file = path.join(dir, 'manifest.json');
  for (const damaged of mutations(Buffer.from(JSON.stringify(manifest)), 0x72695f36)) {
    fs.writeFileSync(file, damaged);
    let result;
    try { result = readManifest(dir); }
    catch (e) { assert.ok(e instanceof PackageError, String(e)); continue; }
    assert.equal(result.manifest_version, 3);
    assert.equal(typeof result.name, 'string');
    assert.equal(typeof result.version, 'string');
  }
});
test('extension rules: 2,000 mutations', () => {
  const source = Buffer.from(JSON.stringify([{ id: 1, priority: 1, action: { type: 'block' }, condition: { urlFilter: '||example.invalid^', resourceTypes: ['script'] } }]));
  for (const damaged of mutations(source, 0x72695f37)) {
    let raw;
    try { raw = JSON.parse(damaged); }
    catch (e) { assert.ok(e instanceof SyntaxError); continue; }
    const result = rules.decide([rules.build(raw)], { url: 'https://example.invalid/a.js', type: 'script', method: 'GET', from: 'https://other.invalid/' }, () => false, 'chrome-extension://fixture');
    assert.ok(result === null || result.cancel === true || typeof result.redirectURL === 'string');
  }
});
