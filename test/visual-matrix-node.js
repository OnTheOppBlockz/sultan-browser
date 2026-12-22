// Node-only checks for visual-matrix metadata and byte-identical PNG comparisons.
// This complements visual-matrix-check.js, which still needs Chromium for pixel decoding.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { compare, report, readMetadata } = require('./visual-matrix');

async function run() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-visual-node-'));
  try {
    const before = path.join(root, 'before'), after = path.join(root, 'after');
    const metadataFile = dir => path.join(dir, 'metadata.json');
    const save = (dir, data) => fs.writeFileSync(metadataFile(dir), JSON.stringify(data));
    // Identical synthetic 1x1 PNG bytes take the no-decode fast path.
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0/oAAAAASUVORK5CYII=', 'base64');
    const names = ['same.png', 'font-change.png', 'orphan.png', 'missing.png'];
    const metadata = { version: 1, browser: 'test', platform: 'test', arch: 'test', timezone: 'UTC', instant: '2026-06-15T12:00:00.000Z',
      views: Object.fromEntries(names.map(name => [name, { font: 'FixtureFont' }])) };
    for (const dir of [before, after]) {
      fs.mkdirSync(dir);
      save(dir, metadata);
      for (const name of names) fs.writeFileSync(path.join(dir, name), png);
    }
    const neverDecode = { evaluate() { throw Error('Byte-identical PNGs must not be decoded'); } };
    const clean = await compare(neverDecode, after, before);
    assert(clean.rows.every(row => row.status === 'match'));
    assert.deepEqual(clean.problems, []);
    const changed = structuredClone(metadata);
    changed.views['font-change.png'].font = 'OtherFont';
    delete changed.views['orphan.png'];
    changed.browser = 'other-test';
    save(after, changed);
    fs.unlinkSync(path.join(after, 'missing.png'));
    const result = await compare(neverDecode, after, before);
    const byName = Object.fromEntries(result.rows.map(row => [row.file, row.status]));
    assert.deepEqual(byName, {
      'font-change.png': 'metadata mismatch', 'missing.png': 'missing current',
      'orphan.png': 'missing metadata', 'same.png': 'match',
    });
    assert(result.problems.includes('Environment mismatch for browser'));
    assert(report(after, before, result, 'Node-only comparison'));
    const gallery = fs.readFileSync(path.join(after, 'index.html'), 'utf8');
    assert.match(gallery, /3 differences across 4 views/);
    assert.match(gallery, /3 validation issues/);
    assert(gallery.indexOf('font-change.png') < gallery.indexOf('same.png'));
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(after, 'report.json'))), result);
    for (const invalid of [null, [], { version: 1, views: ['x'] }, { version: 1, views: 'x' }]) {
      save(after, invalid);
      assert.throws(() => readMetadata(after), /Unsupported or empty visual baseline/);
    }
    fs.writeFileSync(metadataFile(after), '{');
    assert.throws(() => readMetadata(after), /Invalid baseline metadata.*metadata\.json/);
    console.log('PASS Node-only metadata, missing PNG, malformed baseline, image identity and gallery classification');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
