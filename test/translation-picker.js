// node test/translation-picker.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES, makeTranslator } = require('../i18n-core');

async function check(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4000);
  const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
  await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  const picker = '#page-translate-target';
  await page.evaluate(() => {
    const view = current().view;
    view.getURL = () => 'https://example.test/';
    window.calls = [];
    view.send = (...args) => calls.push(args);
    onTranslateMessage(view, 'page-lang', 'fr-FR');
    toggleTranslate(true);
  });
  assert.equal(await page.$$eval(picker + ' option', rows => rows.length), LANGUAGES.length);
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), makeTranslator(dict)('Translate this page into'));
  await page.select(picker, 'de');
  await page.keyboard.press('Escape');
  assert.equal(await page.$(picker), null);
  await page.evaluate(() => toggleTranslate(true));
  assert.equal(await page.$eval(picker, p => p.value), 'en-US');
  await page.evaluate(() => current().view.dispatchEvent(new Event('did-start-navigation')));
  assert.equal(await page.$(picker), null);
  assert.deepEqual(await page.evaluate(() => calls), []);
  await page.evaluate(() => {
    toggleTranslate(true);
    const original = current().id;
    newTab();
    activate(original);
  });
  assert.equal(await page.$(picker), null);
  await page.evaluate(() => toggleTranslate(true));
  await page.select(picker, 'ar');
  await page.click('#modal-body [type=submit]');
  assert.deepEqual(await page.evaluate(() => calls), [['sultan:translate',{to:'ar'}]]);
  await page.evaluate(() => { toggleTranslate(); toggleTranslate(true); });
  assert.equal(await page.$eval(picker, p => p.value), 'ar');
  await page.evaluate(() => { closeModal(); current().pageLang = 'es'; toggleTranslate(true); });
  assert.equal(await page.$eval(picker, p => p.value), 'en-US');
  await page.evaluate(() => { closeModal(); testEvents.onHotkey('translate'); });
  assert.deepEqual(await page.evaluate(() => calls.slice(1)), [['sultan:translate-restore'],['sultan:translate',{to:'en-US'}]]);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS', lang);
}

(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try { for (const lang of process.argv.includes('--all-languages') ? LANGUAGES.map(([code]) => code) : ['en-US','de','ar']) await check(browser, lang); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
