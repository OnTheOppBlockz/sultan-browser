// node test/palette-forced-colors.js <Chromium path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  try {
    page.setDefaultTimeout(15000);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    await page.setViewport({ width: 720, height: 560 });
    const cdp = await page.createCDPSession();
    const colors = value => cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'forced-colors', value }]
    });
    await colors('active');
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    await page.evaluate(() => testEvents.onHotkey('palette'));
    await page.waitForSelector('.palette input');
    const check = async index => {
      const result = await page.evaluate(() => {
        const input = document.querySelector('.palette input');
        const list = document.getElementById(input.getAttribute('aria-controls'));
        const options = [...list.children];
        const selected = options.filter(row => row.getAttribute('aria-selected') === 'true');
        const active = document.getElementById(input.getAttribute('aria-activedescendant'));
        const marked = options.filter(row => {
          const style = getComputedStyle(row);
          return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 &&
            style.outlineColor !== style.backgroundColor;
        });
        return [document.activeElement === input, selected.length, selected[0] === active,
          options.indexOf(active), marked.map(row => options.indexOf(row))];
      });
      assert.deepEqual(result, [true, 1, true, index, [index]], lang + ' active option');
    };
    await check(0);
    await page.keyboard.press('ArrowDown');
    await check(1);
    await page.keyboard.press('ArrowUp');
    await check(0);
    await page.keyboard.type('zzzzzqqqqq');
    assert.equal(await page.$eval('.palette input', el => el.hasAttribute('aria-activedescendant')), false);
    await page.keyboard.press('Escape');
    assert.equal(await page.$('.palette'), null);
    assert.deepEqual(errors, []);
    console.log('PASS', lang);
  } finally { await page.close(); }
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: true });
  try {
    for (const lang of process.argv.includes('--all-languages') ? CODES : ['en-US', 'ar']) await run(browser, lang);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
