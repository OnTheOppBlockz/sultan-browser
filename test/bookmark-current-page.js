// node test/bookmark-current-page.js <path-to-Chrome>
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { LANGUAGES, makeTranslator } = require('../i18n-core');
const { installUIStubs } = require('./appearance');

async function run(browser, languages = ['en-US', 'de', 'ar']) {
  const selector = '.bm-manager > .bm-actions button:first-child';
  const first = 'https://first.test/';
  const second = 'https://second.test/';
  const failures = [];
  for (const lang of languages) {
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    const t = makeTranslator(dict);
    for (const scenario of ['switch', 'navigate', 'navigate-full', 'eligibility', 'pending']) {
      const page = await browser.newPage();
      const pageErrors = [];
      page.on('pageerror', e => pageErrors.push(e.message));
      page.setDefaultTimeout(4000);
      try {
        await page.setViewport({ width: 860, height: 520 });
        await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
        await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
        await page.waitForSelector('.tab-select');
        await page.evaluate(({ first, second, scenario }) => {
          current().view.getURL = () => first;
          current().title = 'First';
          favorites = scenario === 'eligibility' ? [{ title: 'First', url: first }] : [];
          window.addCalls = [];
          window.sultan.vaultAdd = async request => {
            addCalls.push(request);
            if (scenario === 'pending') await new Promise(resolve => { window.releaseAdd = resolve; });
            return [...favorites, request];
          };
          // The guest is stubbed by appearance.js; navigate the actual UI's
          // guest object and dispatch the same navigation event it observes.
          window.navigateBookmarkTest = (url, title, event = 'did-navigate-in-page') => {
            const tab = current();
            tab.view.getURL = () => url;
            tab.title = title;
            tab.view.dispatchEvent(new Event(event));
          };
          const next = newTab(second, { background: true });
          next.view.getURL = () => second;
          next.title = 'Second';
          refreshStartPage();
        }, { first, second, scenario });
        await page.click('#btn-favs');
        await page.waitForSelector(selector);
        assert.equal(await page.$eval(selector, b => b.textContent), t('Add this page'));
        const disabled = () => page.$eval(selector, b => b.disabled);
        const waitDisabled = expected => page.waitForFunction(
          (s, value) => document.querySelector(s)?.disabled === value, {}, selector, expected);
        if (scenario === 'switch') {
          await page.evaluate(() => activate(tabs.at(-1).id));
          assert.equal(await page.evaluate(() => safeUrl(current().view)), second);
          await page.click(selector);
          await page.waitForFunction(() => addCalls.length === 1);
          assert.deepEqual(await page.evaluate(() => addCalls), [{ title: 'Second', url: second, folderId: '' }]);
        } else if (scenario === 'navigate' || scenario === 'navigate-full') {
          await page.evaluate((url, event) => navigateBookmarkTest(url, 'Navigated', event), second,
            scenario === 'navigate-full' ? 'did-navigate' : 'did-navigate-in-page');
          await page.click(selector);
          await page.waitForFunction(() => addCalls.length === 1);
          assert.deepEqual(await page.evaluate(() => addCalls), [{ title: 'Navigated', url: second, folderId: '' }]);
        } else if (scenario === 'eligibility') {
          assert.equal(await disabled(), true, 'already saved is initially disabled');
          await page.evaluate(url => navigateBookmarkTest(url, 'New page'), second);
          await waitDisabled(false);
          await page.evaluate(() => navigateBookmarkTest('file:///private.txt', 'Local'));
          await waitDisabled(true);
          await page.evaluate(url => navigateBookmarkTest(url, 'Saved again'), first);
          await waitDisabled(true);
          await page.evaluate(url => navigateBookmarkTest(url, 'New page'), second);
          await waitDisabled(false);
          await page.click(selector);
          await page.waitForFunction(() => addCalls.length === 1);
          assert.equal(await page.evaluate(() => addCalls[0].url), second);
        } else {
          await page.click(selector);
          await page.waitForFunction(() => !!window.releaseAdd);
          await page.evaluate(() => activate(tabs.at(-1).id));
          assert.equal(await page.evaluate(() => safeUrl(current().view)), second);
          assert.equal(await disabled(), true, 'pending add must stay disabled on tab switch');
          await page.$eval(selector, b => b.click());
          assert.equal(await page.evaluate(() => addCalls.length), 1);
          await page.evaluate(() => releaseAdd());
          await page.waitForFunction(() => favorites.length === 1);
          await waitDisabled(false);
          assert.deepEqual(await page.evaluate(() => addCalls), [{ title: 'First', url: first, folderId: '' }]);
          await page.click('#drawer-close');
          await page.evaluate(url => navigateBookmarkTest(url, 'Third'), 'https://third.test/');
          await page.click('#btn-favs');
          await waitDisabled(false);
        }
        assert.deepEqual(pageErrors, []);
        console.log('PASS  current bookmark page ' + lang + ' ' + scenario);
      } catch (error) {
        failures.push(lang + ' ' + scenario + ': ' + error.message);
        console.error('FAIL  current bookmark page ' + failures.at(-1));
      } finally {
        await page.close();
      }
    }
  }
  assert.deepEqual(failures, []);
}
module.exports = run;
if (require.main === module) {
  (async () => {
    const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
    try { await run(browser); }
    finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
