// node test/history-keyboard.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const page = await browser.newPage();
  try {
    page.setDefaultTimeout(8000);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    await page.evaluate(() => {
      history.splice(0, history.length,
        { title: 'First', url: 'https://one.example/', at: Date.now() },
        { title: 'Second', url: 'https://two.example/', at: Date.now() - 1 });
      window.writes = 0;
      window.sultan.historyKeep = async () => { writes++; return true; };
      testEvents.onHotkey('history');
    });
    await page.waitForSelector('.history-list .hist');
    const active = async selector => assert.ok(await page.evaluate(s =>
      document.activeElement === document.querySelector(s), selector), lang + ' ' + selector);
    const key = name => page.keyboard.press(name);
    const cancel = '.history-question button:first-of-type';
    const confirm = '.history-question button:last-of-type';
    await active('.history-controls input');
    for (const opener of ['.history-controls button', '.history-list .hist:last-child .btn']) {
      await page.focus(opener);
      await key('Enter');
      await active(cancel);
      await key('Tab');
      await active(confirm);
      await key('Tab');
      await active(cancel);
      await page.keyboard.down('Shift');
      try { await key('Tab'); } finally { await page.keyboard.up('Shift'); }
      await active(confirm);
      await key('Escape');
      await active(opener);
      await key('Enter');
      await active(cancel);
      await key('Enter');
      await active(opener);
      assert.deepEqual(await page.evaluate(() => [history.length, writes,
        document.querySelector('.history-question').hidden,
        document.querySelector('.history-list').inert]), [2, 0, true, false]);
    }
    console.log('PASS', lang);
  } finally { await page.close(); }
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: true });
  try { for (const lang of CODES) await run(browser, lang); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
