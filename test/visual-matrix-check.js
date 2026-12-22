// Exercise comparator failure paths with 2x2 synthetic PNGs, never real baselines.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { compare, report, readMetadata } = require('./visual-matrix');
const { setup, settle } = require('./visual-regression');

async function run(executablePath) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'sultan-matrix-'));
  const before = path.join(root,'before'), after = path.join(root,'after');
  const browser = await puppeteer.launch({executablePath,pipe:true});
  try {
    const page = await browser.newPage();
    await setup(page);
    const fixture = path.join(root,'clock.html');
    fs.writeFileSync(fixture,'<!doctype html><body>Offline</body>');
    await page.goto(require('node:url').pathToFileURL(fixture).href);
    await settle(page);
    assert(await page.evaluate(() => Date.now() === Date.UTC(2026,5,15,12) &&
      Date() === new Date().toString() && new Date(5).getTime() === 5));
    const make = async (changed,width = 2) => Buffer.from(await page.evaluate((changed,width) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'black';
      ctx.fillRect(0,0,width,2);
      if (changed) {
        ctx.fillStyle = 'red';
        ctx.fillRect(0,0,1,1);
      }
      return canvas.toDataURL().split(',')[1];
    },changed,width),'base64');
    const original = await make(false);
    const files = ['match.png','change.png','resize.png','new.png','gone.png'];
    const metadata = {version:1,views:Object.fromEntries(files.map(file => [file,{}]))};
    assert.throws(() => readMetadata(before),/Missing baseline metadata/);
    for (const dir of [before,after]) {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir,'metadata.json'),JSON.stringify(metadata));
      for (const file of files) fs.writeFileSync(path.join(dir,file),original);
    }
    const clean = await compare(page,after,before);
    assert(clean.rows.every(row => row.status === 'match'));
    assert.deepEqual(clean.problems,[]);
    fs.writeFileSync(path.join(after,'change.png'),await make(true));
    fs.writeFileSync(path.join(after,'resize.png'),await make(false,3));
    fs.unlinkSync(path.join(before,'new.png'));
    fs.unlinkSync(path.join(after,'gone.png'));
    const result = await compare(page,after,before);
    const rows = Object.fromEntries(result.rows.map(row => [row.file,row]));
    assert.equal(rows['new.png'].status,'missing baseline');
    assert.equal(rows['gone.png'].status,'missing current');
    assert.deepEqual(rows['resize.png'].sizes,['2×2','3×2']);
    const {status,pixels,percent,maxDelta} = rows['change.png'];
    assert.deepEqual([status,pixels,percent,maxDelta],['changed',1,25,255]);
    assert.deepEqual(rows['change.png'].bounds,{minX:0,minY:0,maxX:0,maxY:0});
    assert(report(after,before,result,'Intentional changes'));
    assert.match(fs.readFileSync(path.join(after,'index.html'),'utf8'),/previous\/change.png/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(after,'report.json'))),result);
    metadata.views['match.png'] = {font:'different'};
    fs.writeFileSync(path.join(after,'metadata.json'),JSON.stringify(metadata));
    const repeat = await compare(page,after,before,true);
    assert.equal(repeat.rows.find(row => row.file === 'change.png').status,'unstable');
    assert(repeat.problems.some(message => message.includes('match.png')));
    console.log('PASS intentional changes, sizes, missing files, repeat, metadata, clock and report');
  } finally {
    await browser.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
}
run(process.argv[2]).catch(err => { console.error(err); process.exitCode = 1; });
