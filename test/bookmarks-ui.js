// node test/bookmarks-ui.js <path-to-Chrome> [--all-languages]
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { CODES, LANGUAGES, makeTranslator } = require('../i18n-core');
const { installUIStubs } = require('./appearance');
const model = require('../bookmarks');

async function run(browser, languages = ['en-US', 'de', 'ar']) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(6000);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    const t = makeTranslator(dict);
    const click = selector => page.click(selector);
    await page.setViewport({ width: 860, height: 520 });
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    await page.exposeFunction('testChange', (items, action) => {
      const result = model.change(items, action);
      return { ok: !!result, favorites: result };
    });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('.tab-select');
    assert(await page.$eval('#bookmark-bar', e => e.hidden));
    await page.evaluate(() => {
      favorites = [{ title: 'Save', url: 'https://one.test/' }, { title: 'Two', url: 'https://two.test/' }];
      window.sultan.changeBookmark = action => window.testChange(favorites, action);
      window.sultan.exportBookmarks = async () => { window.exported = true; return { ok: true }; };
      current().view.loadURL = url => { window.openedBookmark = url; };
      refreshStartPage();
    });
    await click('#btn-settings');
    await click('[data-category=bookmarks]');
    const box = '[data-setting=bookmarksBar]';
    assert.equal(await page.$eval(box, e => e.getAttribute('aria-label')), t('Bookmarks bar'));
    await click(box);
    await page.waitForSelector('#bookmark-bar .bm-strip button');
    await page.keyboard.press('Escape');
    await click('#bookmark-bar .bm-home');
    await page.waitForSelector('.bm-manager');
    assert.equal(await page.$eval('.bm-transfer button', e => e.textContent), t('Import bookmarks'));
    assert.equal(await page.$eval('.bm-items .txt span', e => e.textContent), 'Save');
    await click('.bm-manager > .bm-actions button:nth-child(2)');
    assert.equal(await page.$eval('.bm-editor strong', e => e.textContent), t('New folder'));
    await page.type('.bm-editor input', 'Research');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => favorites.length === 3);
    assert(await page.evaluate(() => ['#drawer-body', '.bm-manager', '#bookmark-bar'].every(s => {
      const e = document.querySelector(s);
      return e.scrollWidth <= e.clientWidth + 1;
    })), lang + ' overflow');
    if (['en-US', 'de', 'ar'].includes(lang)) {
      await page.focus('.bm-items .open');
      await page.keyboard.down('Control');
      await page.keyboard.down('Shift');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.up('Shift');
      await page.keyboard.up('Control');
      await page.waitForFunction(() => favorites[0].title === 'Two');
      await click('.bm-items .fav:nth-child(2) .nav-btn');
      await page.select('.bm-editor select', await page.evaluate(() => favorites[2].id));
      await page.$eval('.bm-editor input[dir=ltr]', e => { e.value = 'https://new.test'; });
      await click('.bm-editor .bm-actions button:last-child');
      await page.waitForFunction(() => favorites[1].url === 'https://new.test/');
      assert.equal(await page.$$eval('.bm-strip button', els => els.length), 2);
      await page.type('.bm-manager input[type=search]', 'two.test');
      assert.equal(await page.$eval('.bm-items .txt span', e => e.textContent), 'Two');
      await click('.bm-transfer button:nth-child(2)');
      assert(await page.evaluate(() => window.exported));
      await click('.bm-strip button:last-child');
      assert.equal(await page.$eval('.bm-items .txt span', e => e.textContent), 'Save');
      await click('.bm-location button');
      await click('.bm-items .fav:last-child button:last-child');
      await click('.bm-editor button:last-child');
      await page.waitForFunction(() => favorites.length === 2);
      assert(await page.evaluate(() => favorites.every(f => !f.folderId)));
      await click('.bm-strip button:last-child');
      assert.equal(await page.evaluate(() => window.openedBookmark), 'https://new.test/');
      for (const [density, size] of [['compact', 34], ['normal', 38], ['roomy', 42]]) {
        await page.evaluate(uiDensity => saveSetting({ uiDensity }), density);
        assert.equal(await page.$eval('#bookmark-bar', e => e.offsetHeight), size);
      }
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS  bookmarks ' + lang);
  }
}
module.exports = run;
if (require.main === module) {
  (async () => {
    const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
    try { await run(browser, process.argv.includes('--all-languages') ? CODES : undefined); }
    finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
