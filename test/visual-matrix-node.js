// Node-only checks for visual-matrix metadata and byte-identical PNG comparisons.
// This complements visual-matrix-check.js, which still needs Chromium for pixel decoding.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { compare, difference, report, readMetadata, parseOptions } = require('./visual-matrix');

async function pixelBounds() {
  // Run the actual page-side scanner with a minimal image-decoding stand-in.
  // These are synthetic RGBA arrays, not encoded PNGs or a browser claim.
  const first = Buffer.alloc(3*3*4, 17);
  const second = Buffer.from(first);
  second[(0*3+2)*4]++;
  second[(2*3+1)*4+3]--;
  const saved = [globalThis.createImageBitmap,globalThis.OffscreenCanvas];
  globalThis.createImageBitmap = async blob => ({width:3,height:3,data:new Uint8Array(await blob.arrayBuffer()),close(){}});
  globalThis.OffscreenCanvas = class {
    getContext() {
      let data;
      return {drawImage(bitmap){data=bitmap.data;},getImageData(){return {data};}};
    }
  };
  try {
    const result = await difference({evaluate:(fn,...args) => fn(...args)},first,second);
    assert.equal(result.pixels,2);
    assert.equal(result.maxDelta,1,'A one-channel one-level difference must still fail');
    assert.equal(result.percent,200/9);
    assert.deepEqual(result.bounds,{minX:1,minY:0,maxX:2,maxY:2});
    return result;
  } finally {
    for (const [i,key] of ['createImageBitmap','OffscreenCanvas'].entries()) {
      if (saved[i] === undefined) delete globalThis[key]; else globalThis[key] = saved[i];
    }
  }
}

async function run() {
  assert.deepEqual(parseOptions([]),{baseline:undefined,quick:false,cases:[],view:undefined,repeat:1});
  assert.deepEqual(parseOptions(['reference','--case=en-US-1100x760-1','--case=he-1100x760-1','--view=site-dark','--repeat=3']),
    {baseline:'reference',quick:false,cases:['en-US-1100x760-1','he-1100x760-1'],view:'site-dark',repeat:3});
  for (const args of [['--case=unknown'],['--quick','--case=he-1100x760-1'],['--view=../bad'],['--repeat=0'],['--repeat=2','--repeat=3']]) {
    assert.throws(() => parseOptions(args),/Usage:/);
  }
  const tinyChange = await pixelBounds();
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
    // Check bounds appear in both machine and human-readable diagnostics.
    const diagnostic = path.join(root,'diagnostic');
    fs.mkdirSync(diagnostic);
    fs.writeFileSync(path.join(diagnostic,'same.png'),png);
    const reportResult = {problems:[],rows:[{file:'same.png',before:true,after:true,status:'unstable',...tinyChange}]};
    assert(report(diagnostic,before,reportResult,'One-level changes'));
    assert.match(fs.readFileSync(path.join(diagnostic,'index.html'),'utf8'), /pixel bounds x1–2, y0–2/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(diagnostic,'report.json'))), reportResult);
    for (const invalid of [null, [], { version: 1, views: ['x'] }, { version: 1, views: 'x' }]) {
      save(after, invalid);
      assert.throws(() => readMetadata(after), /Unsupported or empty visual baseline/);
    }
    fs.writeFileSync(metadataFile(after), '{');
    assert.throws(() => readMetadata(after), /Invalid baseline metadata.*metadata\.json/);
    console.log('PASS Node-only metadata, missing PNG, malformed baseline, image identity, exact pixel bounds, focused options and gallery classification');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
