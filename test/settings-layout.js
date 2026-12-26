// node test/settings-layout.js <Chrome path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { CODES, LANGUAGES, makeTranslator } = require('../i18n-core');
const { installUIStubs } = require('./appearance');

async function run(browser, languages = ['en-US', 'de', 'ar'], inspect) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    const t = makeTranslator(dict);
    try {
      await page.setViewport({ width: 860, height: 520 });
      await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
      await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
      await page.waitForSelector('.tab-select');
      await page.click('#btn-settings');
      await page.waitForSelector('.settings-layout');
      const available = await page.evaluate(() => {
        const keys = [...modalBody.querySelectorAll('[data-setting]')].map(e => e.dataset.setting);
        return TOGGLES.filter(Array.isArray).every(([key]) => keys.filter(k => k === key).length === 1);
      });
      assert(available);
      const pages = await page.$$eval('[data-category]', els => els.map(x => x.dataset.category));
      assert.equal(pages.length, 11);
      await page.keyboard.press('Tab');
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.category), 'privacy');
      for (const key of pages) {
        await page.click('[data-category=' + key + ']');
        const ok = await page.evaluate(id => {
          const area = modalBody.querySelector('.settings-results');
          const page = document.getElementById('settings-' + id);
          return !page.hidden && page.children.length > 1 && area.scrollWidth <= area.clientWidth + 1 &&
            [...area.children].filter(e => e.matches('section:not([hidden])')).length === 1;
        }, key);
        assert(ok, lang + ' ' + key);
        if (inspect) await inspect(page, key, lang);
      }
      const search = q => page.$eval('.settings-filter', (e, value) => {
        e.focus();
        e.value = value;
        e.dispatchEvent(new Event('input'));
        return document.querySelector('[aria-current=page]')?.dataset.category || '';
      }, q);
      assert.equal(await search('zzxx__00'), '');
      if (lang === 'en-US') {
        assert.equal(await search('density spacing'), 'look');
        assert.equal(await page.$eval('#look-uiDensity', e => !e.closest('.row').hidden), true);
        assert.equal(await search('bar bookmarks'), 'bookmarks');
        assert.equal(await search('shortcuts Ctrl + 7'), 'shortcuts');
      }
      // A late control must enter the active results without retyping the query.
      assert.equal(await search('latefixture'), '');
      await page.evaluate(() => {
        const fixture = document.createElement('div');
        fixture.id = 'settings-late-fixture';
        fixture.textContent = 'latefixture';
        document.querySelector('#settings-about').append(fixture);
      });
      await page.waitForSelector('#settings-late-fixture', { visible: true });
      assert.equal(await page.$eval('[aria-current=page]', e => e.dataset.category), 'about');
      await page.evaluate(() => document.getElementById('settings-late-fixture').remove());
      await page.waitForFunction(() => !document.querySelector('[aria-current=page]'));
      assert.equal(await search(t('Bookmarks bar')), 'bookmarks');
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.setting), 'bookmarksBar');
      // Toggling a normal setting should leave the same control focused.
      await page.keyboard.press('Space');
      await page.waitForFunction(() => document.activeElement?.dataset.setting === 'bookmarksBar');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.setting), 'bookmarksBar');
      await page.keyboard.press('Escape');
      await page.click('#btn-settings');
      assert.equal(await page.$eval('[aria-current=page]', e => e.dataset.category), 'about');
      await page.evaluate(() => revealSetting(document.getElementById('af-section')));
      assert.equal(await page.$eval('#af-section', e => e.offsetWidth > 0), true);
      await page.setViewport({ width: 700, height: 520 });
      await page.evaluate(() => document.documentElement.style.setProperty('--shell-scale', '1.5'));
      for (const key of pages) {
        await page.click('[data-category=' + key + ']');
        assert(await page.$eval('.settings-results', e => e.scrollWidth <= e.clientWidth + 1),
          lang + ' ' + key + ' at 700px / 150%');
      }
      assert.deepEqual(errors, []);
      console.log('PASS  settings', lang);
    } finally { await page.close(); }
  }
}
module.exports = run;
if (require.main === module) {
  (async () => {
    const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
    try { await run(browser, process.argv.includes('--all-languages') ? CODES : undefined); }
    finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
