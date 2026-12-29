// node test/site-info.js <Chrome path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { LANGUAGES, makeTranslator } = require('../i18n-core');
const { installUIStubs } = require('./appearance');

async function run(browser, languages = ['en-US', 'de', 'ar'], inspect) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(4500);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    const t = makeTranslator(dict);
    const open = async () => {
      await page.click('#url-lock');
      await page.waitForSelector('#site-info:popover-open');
    };
    const close = async () => {
      await page.keyboard.press('Escape');
      await page.waitForSelector('#site-info:popover-open', { hidden: true });
    };
    const text = sel => page.$eval('#site-info ' + sel, e => e.textContent);
    try {
      await page.setViewport({ width: 860, height: 520 });
      await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
      await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
      await page.waitForSelector('.tab-select');
      await page.evaluate(() => {
        current().view.src = 'file:///start.html';
        settings.adblock = true;
        window.writes = [];
        window.sultan.permList = async () => [
          { site: 'elsewhere.test', perms: { camera: 'block' } },
          { site: 'alpha.test', perms: { camera: 'allow' } },
        ];
        window.sultan.permSet = async (...values) => { writes.push(values); return true; };
        window.sultan.ownCertificate = async () => false;
        window.sultan.adblockSiteGet = async () => false;
        window.sultan.adblockSite = async (...args) => { writes.push(args); return true; };
        current().view.reload = () => { window.reloaded = true; };
      });
      await open();
      assert.equal(await text('.site-state'), t('Local page'));
      assert.equal(await page.$('#site-info select'), null);
      await close();
      await page.evaluate(() => {
        current().view.src = 'https://www.alpha.test/path';
        current().view.getZoomFactor = () => 1;
        urlEl.value = 'https://elsewhere.test/';
      });
      await open();
      assert.equal(await text('.site-head h3'), 'https://www.alpha.test');
      await page.waitForFunction(expected => document.querySelector('#site-info .site-state').textContent === expected, {}, t('HTTPS connection'));
      await close();
      await page.evaluate(() => { window.sultan.ownCertificate = async () => true; });
      await open();
      await page.waitForFunction(expected => document.querySelector('#site-info .site-state').textContent === expected, {}, t('Encrypted, but not verified'));
      await close();
      await page.evaluate(() => { window.sultan.ownCertificate = async () => false; });
      await open();
      await page.waitForFunction(expected => document.querySelector('#site-info .site-state').textContent === expected, {}, t('HTTPS connection'));
      assert.equal(await page.$eval('#site-info strong', e => e.parentNode.hidden), true);
      await page.evaluate(() => testEvents.onBlockedCounts({ 1: 17, 7: 6 }));
      assert.equal(await text('strong'), '17');
      assert.equal(await page.$$eval('[data-permission]', els => els.length), 6);
      if (inspect) await inspect(page, 'site-info', lang);
      assert.equal(await page.$eval('[data-permission=camera]', e => e.value), 'allow');
      await page.select('[data-permission=camera]', 'block');
      await page.select('[data-permission=camera]', '');
      assert.equal(await text('.site-blocking'),t('Try this site without blocking'));
      await page.click('#site-info .site-blocking');
      await page.waitForFunction(() => window.reloaded);
      assert.deepEqual(await page.evaluate(() => writes), [
        ['alpha.test', 'camera', 'block'], ['alpha.test', 'camera', ''], ['www.alpha.test', true],
      ]);
      await page.evaluate(() => {
        current().view.src = 'http://example.test';
        window.sultan.permList = () => new Promise(resolve => { window.finishRead = resolve; });
      });
      await open();
      assert.equal(await text('.site-state'), t('This site has no secure connection'));
      await page.evaluate(() => { newTab('https://another.test'); finishRead([]); });
      assert.equal(await page.$('#site-info:popover-open'), null);
      await page.evaluate(() => { mode = 'decoy'; });
      await open();
      assert.equal(await page.$('#site-info select'), null);
      assert.equal(await page.$('#site-info .site-blocking'), null);
      assert.deepEqual(errors, []);
      console.log('PASS  site info', lang);
    } finally { await page.close(); }
  }
}
module.exports = run;
if (require.main === module) {
  (async () => {
    const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
    try { await run(browser); } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
