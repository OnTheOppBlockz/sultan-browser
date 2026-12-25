// node test/large-type.js <Chrome executable>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const reader = require('../reader');
const { installUIStubs } = require('./appearance');
const { LANGUAGES, makeTranslator } = require('../i18n-core');

async function run(browser, languages = ['ar', 'he', 'ja']) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setOfflineMode(true);
    await page.setViewport({ width: 360, height: 520 });
    const dict = require('../i18n/' + lang + '.json');
    await page.setContent('<button id="outside">Article</button>');
    await page.focus('#outside');
    await page.evaluate(lang => {
      const phrase = { ar: 'مقال تجريبي', he: 'מאמר לדוגמה', ja: 'テスト記事' }[lang];
      const link = 'https://example.test/' + phrase + '/a'.repeat(140);
      window.Readability = class {
        parse() {
          return { title: phrase, textContent: phrase.repeat(100), dir: lang === 'ja' ? 'ltr' : 'rtl',
            content: Object.assign(document.createElement('div'), { innerHTML: '<p>' + phrase.repeat(100) + '</p><a href="' + link + '">' + link + '</a>' }) };
        }
      };
      // Keep a reference in this synthetic page only. Production keeps its closed root.
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function (options) {
        const root = attach.call(this, options);
        if (this.id === '__sultan_reader') window.fixture = root;
        return root;
      };
    }, lang);
    const opened = await page.evaluate(reader.script(1, page.url(), lang, makeTranslator(dict),
      { size: 34, width: 540, spacing: 2 }));
    assert(opened.opened);
    for (const [font, fallback] of [['Georgia','serif'],['Arial','sans-serif'],['Consolas','monospace']]) {
      const styles = await page.evaluate(async font => {
        const $ = s => fixture.querySelector(s);
        const change = (key, value) => {
          const field = $('[data-a=' + key + ']');
          field.value = value;
          field.dispatchEvent(new Event('change'));
        };
        change('font', font);
        await document.fonts.ready;
        const main = $('main');
        main.scrollTop = 137;
        const before = main.scrollTop;
        const views = [];
        for (const theme of ['light', 'dark', 'sepia']) {
          change('theme', theme);
          await new Promise(resolve => requestAnimationFrame(resolve));
          const style = getComputedStyle($('article'));
          views.push([style.fontFamily, style.fontSize, style.lineHeight, main.scrollWidth <= main.clientWidth,
            $('.bar').scrollWidth <= $('.bar').clientWidth, $('.wrap').style.colorScheme,
            before > 0 && main.scrollTop === before]);
        }
        return views;
      }, font);
      assert.deepEqual(styles, ['light', 'dark', 'sepia'].map(theme =>
        [font + ', ' + fallback, '34px', '68px', true, true, theme === 'dark' ? 'dark' : 'light', true]));
    }
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert(await page.evaluate(() => fixture.activeElement?.dataset.a === 'smaller'), 'reader focus escaped');
    await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    await page.keyboard.up('Shift');
    assert(await page.evaluate(() => fixture.activeElement?.matches('a')), 'reverse focus escaped');
    await page.keyboard.press('Escape');
    assert(await page.evaluate(() => document.activeElement.id === 'outside'));
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    await page.setViewport({ width: 860, height: 520 });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('.tab-select');
    await page.evaluate(() => {
      current().view.getURL = () => 'https://' + 'long-host.'.repeat(12) + 'example.test/path';
      current().view.getZoomFactor = () => 1.5;
    });
    await page.addStyleTag({ content: '#site-info, #site-info * { font-size: 22px !important }' });
    await page.focus('#url-lock');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#site-info:popover-open .site-zoom', { timeout: 5000 });
    assert(await page.$eval('#site-info', box => box.scrollWidth <= box.clientWidth &&
      box.querySelector('output').textContent === '150%'), 'site info overflow');
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS large type', lang);
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
