// node test/start-layout.js <Chrome executable>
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
    page.setDefaultTimeout(15000);
    await page.setOfflineMode(true);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    await page.evaluateOnNewDocument(() => {
      for (const key of ['clockLayout', 'tileSize', 'shellTheme']) localStorage.removeItem('sultan-' + key);
    });
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    await page.setViewport({ width: 860, height: 520 });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('.tab-select');
    await page.click('#btn-settings');
    await page.waitForSelector('#look-shellTheme');
    assert.equal(await page.$eval('#look-shellTheme', e => e.value), 'trace');
    await page.select('#look-shellTheme', 'light');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#modal .card')).backgroundColor === 'rgb(255, 255, 255)');
    for (const motion of ['reduced', 'off', 'full']) {
      await page.select('#look-animations', motion);
      await page.waitForFunction(m => document.documentElement.dataset.motion === m, {}, motion);
      const duration = await page.$eval('#modal .card', e => parseFloat(getComputedStyle(e).transitionDuration));
      assert.equal(duration > .001, motion === 'full');
    }
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    assert(await page.$eval('#modal .card', e => parseFloat(getComputedStyle(e).transitionDuration) <= .001));
    await page.select('#look-clockLayout', 'inline');
    await page.select('#look-tileSize', 'small');
    const url = await page.evaluate(() => {
      favorites = ['a', 'b', 'c'].map(x => ({ title: x.repeat(90), url: 'https://' + x + '.example/' }));
      return computeStartPage();
    });
    await page.setViewport({ width: 360, height: 640 });
    await page.goto(url);
    await page.waitForSelector('#dials a');
    assert(await page.evaluate(() => document.documentElement.dataset.clockLayout === 'inline' &&
      document.documentElement.dataset.tileSize === 'small' && document.querySelector('#clock').offsetHeight > 0 &&
      document.querySelector('#date').textContent === new Date().toLocaleDateString(document.documentElement.lang,
        { weekday: 'long', day: 'numeric', month: 'long' })));
    assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
    for (const clockLayout of ['classic', 'inline', 'compact']) {
      for (const [tileSize, height] of [['small', 84], ['medium', 106], ['large', 138]]) {
        await page.focus('#dials a');
        const actual = await page.evaluate((clockLayout, tileSize, lang) => {
          const first = document.activeElement;
          const second = first.nextElementSibling;
          dispatchEvent(new CustomEvent('sultan-appearance', { detail: { clockLayout, tileSize, c: true, w: 'orbit' } }));
          const main = document.querySelector('main');
          const focused = first === document.activeElement;
          const dataTransfer = new DataTransfer();
          first.dispatchEvent(new DragEvent('dragstart', { dataTransfer }));
          second.dispatchEvent(new DragEvent('drop', { dataTransfer }));
          const date = new Date().toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' });
          return {
            layout: document.documentElement.dataset.clockLayout,
            height: first.querySelector('.card').offsetHeight,
            fits: main.scrollWidth <= main.clientWidth,
            localized: document.querySelector('#date').textContent === date,
            moved: first.previousElementSibling === second,
            focus: focused && first === document.activeElement,
          };
        }, clockLayout, tileSize, lang);
        assert.deepEqual(actual, {
          layout: clockLayout, height, fits: true, localized: true, moved: true, focus: true,
        }, [lang, clockLayout, tileSize].join(' '));
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS start layout', lang);
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
