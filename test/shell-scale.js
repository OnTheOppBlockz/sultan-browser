// node test/shell-scale.js <Chrome executable>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, languages = ['en-US', 'ar', 'he']) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setOfflineMode(true);
    await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
    await page.setViewport({ width: 573, height: 347, deviceScaleFactor: 1.5 });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('.tab-select');
    const spill = () => page.$eval('.toolbar', e => e.scrollWidth - e.clientWidth);
    assert(await spill() <= 1, 'toolbar overflow at 573px: ' + await spill());
    await page.click('#btn-settings');
    await page.waitForSelector('#look-shellScale');
    for (const [width, height] of [[573, 347], [860, 520], [1280, 720]]) {
      await page.setViewport({ width, height, deviceScaleFactor: 1.5 });
      for (const scale of [90, 100, 110, 125, 150]) {
        await page.select('#look-shellScale', String(scale));
        const result = await page.evaluate(() => {
          const box = s => document.querySelector(s).getBoundingClientRect();
          const modal = box('#modal .card');
          const guest = document.querySelector('#views webview');
          return {
            sidebar: box('.sidebar').width,
            guest: guest.currentCSSZoom,
            modalFits: modal.left >= 0 && modal.top >= 0 && modal.bottom <= innerHeight && modal.right <= innerWidth,
            lastTool: box('#btn-quick').right,
            address: box('#url').width,
          };
        });
        assert(Math.abs(result.sidebar - 56 * scale / 100) < 1, JSON.stringify(result));
        assert.equal(result.guest, 1);
        assert(result.modalFits && result.lastTool <= width + 1 && result.address > 38, JSON.stringify(result));
        assert(await spill() <= 1, lang + ' toolbar overflow at ' + scale);
      }
    }
    await page.reload();
    await page.waitForSelector('.tab-select');
    assert.equal(await page.$eval('.sidebar', e => e.getBoundingClientRect().width), 84);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS shell scale', lang);
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
