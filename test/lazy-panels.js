// node test/lazy-panels.js <Chromium path> [previous checkout]
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');
const root = path.resolve(__dirname, '..');
const deferred = ['history-ui.js','downloads-ui.js','find-ui.js','palette.js','snapshot-ui.js'];

async function shell(browser, dir) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
  await page.goto(pathToFileURL(path.join(dir, 'index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  return page;
}

async function measure(browser, dir) {
  const page = await shell(browser, dir);
  try {
    const { names, ms } = await page.evaluate(() => ({
      names: Array.from(document.scripts, s => s.src.split('/').pop()).filter(Boolean),
      ms: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd
    }));
    if (dir === root) assert(!names.some(n => deferred.includes(n)));
    return { ms, scripts:names.length, bytes:names.reduce((sum,n) => sum + fs.statSync(path.join(dir,n)).size,0) };
  } finally { await page.close(); }
}

async function paletteToggle(browser) {
  const page = await shell(browser, root);
  try {
    await page.evaluate(() => {
      testEvents.onHotkey('palette');
      testEvents.onHotkey('palette');
    });
    await page.waitForFunction(() => typeof commandPaletteImpl !== 'undefined');
    assert.equal(await page.$('.palette'), null, 'second shortcut cancels the pending palette');
    await page.evaluate(() => testEvents.onHotkey('palette'));
    await page.waitForSelector('.palette input', { visible:true });
    await page.evaluate(() => testEvents.onHotkey('palette'));
    assert.equal(await page.$('.palette'), null);
    assert.equal(await page.$$eval('script[src="palette.js"]', scripts => scripts.length), 1);
  } finally { await page.close(); }
}

async function races(browser) {
  const page = await shell(browser, root);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluate(() => {
    testEvents.onDownload({id:42, state:'progressing', name:'early', received:1, total:10});
    if (dlBadge.hidden) throw Error('Missing early download');
    testEvents.onHotkey('history');
    closePanel();
    testEvents.onHotkey('palette');
    window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));
  });
  await page.waitForFunction(() => typeof commandPaletteImpl !== 'undefined' && typeof drawHistory !== 'undefined');
  assert.equal(await page.$('.palette,.history-controls'), null);
  await page.evaluate(() => testEvents.onHotkey('downloads'));
  await page.waitForSelector('.download-list .dl');
  await page.evaluate(() => {
    closePanel();
    testEvents.onHotkey('history');
    closePanel();
    testEvents.onHotkey('history');
  });
  await page.waitForSelector('.history-controls');
  assert.equal(await page.$$eval('script[src="history-ui.js"]', nodes => nodes.length),1);
  assert.deepEqual(errors,[]);
  await page.close();
}

(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try {
    await paletteToggle(browser);
    const dirs = process.argv[3] ? [path.resolve(process.argv[3]),root] : [root];
    const samples = new Map(dirs.map(dir => [dir,[]]));
    for (let i=0; i<11; i++) {
      for (const dir of dirs) {
        const sample = await measure(browser,dir);
        if (i) samples.get(dir).push(sample);
      }
      dirs.reverse();
    }
    for (const [dir,rows] of samples) {
      rows.sort((a,b) => a.ms-b.ms);
      console.log(path.basename(dir), rows[0].scripts,'scripts', rows[0].bytes,'bytes, median DOMContentLoaded',
        ((rows[4].ms+rows[5].ms)/2).toFixed(1),'ms');
    }
    await races(browser);
    console.log('PASS early download, drawer replacement, cancellation and reuse');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
