// Local, synthetic UI comparisons. See test/VISUAL.md for the commands.
const fs = require('node:fs');
const path = require('node:path');

const viewports = [
  { width:860, height:520, deviceScaleFactor:1.25 },
  { width:1100, height:760, deviceScaleFactor:1 },
];
const languages = ['en-US','de','ar','he'];

async function capture(browser, directory, quick) {
  const { captureViews } = require('./visual-regression');
  const metadata = {
    version:1, browser:await browser.version(), platform:process.platform, arch:process.arch,
    timezone:'UTC', instant:'2026-06-15T12:00:00.000Z', views:{},
  };
  fs.mkdirSync(directory);
  for (const viewport of quick ? viewports.slice(0,1) : viewports) {
    for (const lang of quick ? languages.slice(0,1) : languages) {
      const prefix = [lang, viewport.width + 'x' + viewport.height, viewport.deviceScaleFactor].join('-');
      const context = await browser.createBrowserContext();
      try {
        await captureViews(context,lang,viewport,async (page,view,fonts) => {
          const file = prefix + '-' + view + '.png';
          const sample = await page.evaluate(() => ({
            instant:new Date().toISOString(), scale:getComputedStyle(document.documentElement).getPropertyValue('--shell-scale'),
            font: getComputedStyle(document.body).fontFamily,
            // Include system fallback metrics even when the page loads no web fonts.
            widths: ['Sultan 123', 'مثال', 'בדיקה', '日本語'].map(text => {
              const ctx = document.createElement('canvas').getContext('2d');
              ctx.font = '16px ' + getComputedStyle(document.body).fontFamily;
              return ctx.measureText(text).width;
            }),
          }));
          if (sample.instant !== metadata.instant) throw Error('Fixture clock moved in ' + file);
          metadata.views[file] = {lang,viewport,view,fonts,...sample};
          await page.screenshot({path:path.join(directory,file)});
        });
      } finally { await context.close(); }
      console.log(prefix, 'captured');
    }
  }
  fs.writeFileSync(path.join(directory,'metadata.json'), JSON.stringify(metadata,null,2));
  return metadata;
}

function readMetadata(directory) {
  const file = path.join(directory,'metadata.json');
  if (!fs.existsSync(file)) throw Error('Missing baseline metadata at ' + file + '. Capture a fresh visual-matrix baseline first.');
  let metadata;
  try { metadata = JSON.parse(fs.readFileSync(file,'utf8')); }
  catch (error) { throw Error('Invalid baseline metadata at ' + file + ': ' + error.message); }
  if (!metadata || metadata.version !== 1 || !metadata.views || typeof metadata.views !== 'object' ||
      Array.isArray(metadata.views) || !Object.keys(metadata.views).length) {
    throw Error('Unsupported or empty visual baseline in ' + file);
  }
  return metadata;
}

// Use the same Chromium build to decode both PNGs. Different compression
// of identical RGBA pixels must not trigger a visual regression.
async function difference(page, left, right) {
  if (left.equals(right)) return {pixels:0,percent:0,maxDelta:0};
  return page.evaluate(async (a,b) => {
    async function read(encoded) {
      const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes],{type:'image/png'}));
      const {width,height} = bitmap;
      const canvas = new OffscreenCanvas(width,height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap,0,0);
      bitmap.close();
      return {width,height,data:ctx.getImageData(0,0,width,height).data};
    }
    const [before,after] = await Promise.all([read(a),read(b)]);
    const size = frame => frame.width + '×' + frame.height;
    if (size(before) !== size(after)) return {sizes:[size(before),size(after)]};
    let pixels = 0, maxDelta = 0;
    for (let i=0; i<before.data.length; i+=4) {
      let delta = 0;
      for (let j=i; j<i+4; j++) delta = Math.max(delta,Math.abs(before.data[j]-after.data[j]));
      if (delta) pixels++;
      maxDelta = Math.max(delta,maxDelta);
    }
    return {pixels,percent:100*pixels/(before.width*before.height),maxDelta};
  },left.toString('base64'),right.toString('base64'));
}

async function compare(page, directory, baseline, repeat = false) {
  const actual = readMetadata(directory);
  const expected = readMetadata(baseline);
  const problems = [];
  for (const key of ['browser','platform','arch','timezone','instant']) {
    if (actual[key] !== expected[key]) problems.push('Environment mismatch for ' + key);
  }
  const names = dir => fs.readdirSync(dir).filter(name => name.endsWith('.png'));
  const all = new Set([...Object.keys(expected.views),...Object.keys(actual.views),...names(baseline),...names(directory)]);
  const rows = [];
  for (const file of [...all].sort()) {
    if (!/^[\w.-]+\.png$/.test(file)) throw Error('Unexpected image name ' + file);
    const left = path.join(baseline,file), right = path.join(directory,file);
    const row = {file,before:fs.existsSync(left),after:fs.existsSync(right)};
    rows.push(row);
    if (!row.before || !row.after) {
      row.status = !row.before && !row.after ? 'missing both' : !row.before ? 'missing baseline' : 'missing current';
      continue;
    }
    let metadataStatus;
    if (!expected.views[file] || !actual.views[file]) {
      metadataStatus = 'missing metadata';
      problems.push('Missing metadata for ' + file);
    } else if (JSON.stringify(expected.views[file]) !== JSON.stringify(actual.views[file])) {
      metadataStatus = 'metadata mismatch';
      problems.push('View or font metadata mismatch for ' + file);
    }
    try {
      Object.assign(row,await difference(page,fs.readFileSync(left),fs.readFileSync(right)));
      row.status = row.sizes ? 'resized' : row.pixels ? (repeat ? 'unstable' : 'changed') : metadataStatus || 'match';
    } catch (error) {
      row.status = 'comparison failed';
      problems.push(file + ' ' + error.message);
    }
  }
  return {problems,rows};
}

function report(directory, baseline, result, label) {
  const safe = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const {problems, rows} = result;
  const changed = rows.filter(row => row.status !== 'match');
  const heading = label + ' · ' + changed.length + ' differences across ' + rows.length + ' views' +
    (problems.length ? ' · ' + problems.length + ' validation issues' : '');
  const previous = path.join(directory,'previous');
  fs.mkdirSync(previous);
  const cards = [...changed,...rows.filter(row => row.status === 'match')].map(row => {
    const {file,status,percent,pixels,maxDelta,sizes} = row;
    if (row.before) fs.copyFileSync(path.join(baseline,file),path.join(previous,file));
    const details = sizes ? sizes.join(' → ') : pixels ? pixels + ' pixels · ' + percent.toFixed(5) + '% · max channel change ' + maxDelta : '';
    const image = (src,title) => '<figure><figcaption>' + title + '</figcaption>' +
      (src ? '<a href="' + src + '"><img loading="lazy" src="' + src + '" alt="' + title + ' ' + file + '"></a>' : 'Missing') + '</figure>';
    return '<article><h2>' + file + '</h2><strong>' + status + '</strong> ' + details +
      '<section>' + image(row.before && 'previous/' + file,'Reference') + image(row.after && file,'Current') + '</section></article>';
  });
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + safe(heading) + '</title><style>body{font:16px system-ui;background:#10151d;color:#eef4fc;margin:3vw}article{border-top:1px solid #43505e;padding:12px 0 24px}h2{font-size:18px;overflow-wrap:anywhere}strong{color:#ffd490}section{display:grid;grid-template-columns:1fr 1fr;gap:14px}figure{min-width:0;margin:0}figcaption{padding:10px 0;color:#a6d9fc}img{width:100%}a:focus-visible{outline:3px solid #fcb}</style>' +
    '<h1>' + safe(heading) + '</h1>' + problems.map(p => '<p>' + safe(p) + '</p>').join('') + cards.join('') + '</html>';
  fs.writeFileSync(path.join(directory,'index.html'),html);
  fs.writeFileSync(path.join(directory,'report.json'),JSON.stringify(result,null,2));
  console.log(heading, path.join(directory,'index.html'));
  for (const item of [...problems,...changed.map(row => row.status + ' ' + row.file)]) console.error(item);
  return !!(problems.length || changed.length);
}

async function run(executablePath, output, ...options) {
  const baseline = options.find(arg => !arg.startsWith('--'));
  const repeat = Number((options.find(arg => arg.startsWith('--repeat=')) || '--repeat=1').slice(9));
  if (!executablePath || !output || options.some(arg => arg !== baseline && arg !== '--quick' && !/^--repeat=\d+$/.test(arg)) ||
      !Number.isInteger(repeat) || repeat < 1 || repeat > 10) {
    throw Error('Usage: node test/visual-matrix.js <Chromium> <new directory> [baseline] [--quick] [--repeat=1..10]');
  }
  if (baseline) readMetadata(baseline);
  if (fs.existsSync(output)) throw Error('Choose a new output directory. Refusing to overwrite ' + output);
  const browser = await require('puppeteer-core').launch({executablePath,pipe:true});
  let failed = false;
  try {
    const page = await browser.newPage();
    await page.setOfflineMode(true);
    for (let n=1; n<=repeat; n++) {
      const directory = n === 1 ? output : path.join(output,'repeat-' + n);
      const reference = n === 1 ? baseline : output;
      await capture(browser,directory,options.includes('--quick'));
      if (reference) {
        const result = await compare(page,directory,reference,n > 1);
        if (report(directory,reference,result,n > 1 ? 'Repeat ' + n : 'Visual comparison')) failed = true;
      }
    }
  } finally { await browser.close(); }
  if (failed) process.exitCode = 1;
}

module.exports = { capture, compare, difference, report, readMetadata };
if (require.main === module) run(...process.argv.slice(2)).catch(err => { console.error(err); process.exitCode = 1; });
