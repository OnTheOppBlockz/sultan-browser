// node test/page-tools-long.js <Chromium path>
// Real DOM, Readability, keyboard and PNG pixels. Simulated webview and clipboard.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { launch } = require('puppeteer-core');
const { LANGUAGES, makeTranslator } = require('../i18n-core');
const { installUIStubs } = require('./appearance');
const { findRanges } = require('../find-page');
const reader = require('../reader');

async function longPage(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: 360, height: 360 });
  await page.setContent('<article><h1>Reading</h1>' +
    Array.from({ length: 3000 }, (_, i) =>
      '<p>Once upon a time, there was a house at the foot of a large mountain. <a href="#' + i + '">story</a> ' + i + '</p>'
    ).join('') + '</article>');
  const realm = page.mainFrame().isolatedRealm();
  const search = (step = 0) => realm.evaluate('(' + findRanges + ')(' +
    JSON.stringify({ query: 'story', whole: true, all: true, step }) + ')');
  assert.equal((await search()).matches, 3000);
  await realm.evaluate(() => { window.savedHits = CSS.highlights.get('sultan-results'); });
  assert.equal((await search(-1)).activeMatchOrdinal, 3000);
  assert(await realm.evaluate(() => savedHits === CSS.highlights.get('sultan-results')));
  assert.equal((await search(1)).activeMatchOrdinal, 1);
  await page.evaluate(() => { document.querySelector('p').hidden = true; });
  assert.equal((await search(1)).matches, 2999);
  await page.evaluate(() => { document.querySelector('p').remove(); });
  assert.equal(await realm.evaluate(() => CSS.highlights.size), 0);
  assert.equal((await search(1)).activeMatchOrdinal, 1);
  await realm.evaluate('(' + findRanges + ')({query:""})');

  await realm.evaluate(require('node:fs').readFileSync(require.resolve('@mozilla/readability/Readability.js'), 'utf8'));
  await realm.evaluate(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (opts) { return window.root = attach.call(this, opts); };
  });
  for (const [lang, theme, size, key, other] of [
    ['ar', 'light', 32, 'bigger', 'smaller'], ['he', 'dark', 16, 'smaller', 'bigger'],
  ]) {
    const T = makeTranslator(require('../i18n/' + lang + '.json'));
    assert((await realm.evaluate(reader.script(1, page.url(), lang, T, { theme, size }))).opened);
    assert(await realm.evaluate(() => {
      const bar = root.querySelector('.bar');
      return bar.dir === 'rtl' && bar.scrollWidth <= bar.clientWidth + 1 && root.querySelectorAll('a').length > 2000;
    }));
    await realm.evaluate(name => root.querySelector('[data-a=' + name + ']').focus(), key);
    await page.keyboard.press('Enter');
    assert.equal(await realm.evaluate(() => root.activeElement?.dataset.a), other);
    await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    await page.keyboard.up('Shift');
    assert(await realm.evaluate(() => root.activeElement === [...root.querySelectorAll('a')].at(-1)));
    await page.keyboard.press('Tab');
    assert.equal(await realm.evaluate(() => root.activeElement?.dataset.a), other);
    await page.keyboard.press('Escape');
    assert(await realm.evaluate(() => !window.__sultanReader));
  }
  await page.close();
}

async function shell(browser, lang, theme) {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.setOfflineMode(true);
  await page.setViewport({ width: 860, height: 520, deviceScaleFactor: 1.5 });
  await page.evaluateOnNewDocument(installUIStubs, lang, require('../i18n/' + lang + '.json'), LANGUAGES);
  await page.evaluateOnNewDocument(t => localStorage.setItem('sultan-shellTheme', t), theme);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('.tab-select');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.shellTheme), theme);
  await page.evaluate(() => {
    current().view.getURL = () => 'https://example.test/article';
    current().view.getBoundingClientRect = () => ({ left: 10, top: 100, width: 290, height: 250 });
    document.getElementById('findbar').style.width = '290px';
    window.sultan.findRanges = async (_, options) => {
      window.query = options.query;
      return { matches: 3000, activeMatchOrdinal: 12 };
    };
    testEvents.onHotkey('find');
  });
  await page.waitForSelector('#find-input', { visible: true });
  assert(await page.evaluate(() => {
    const bar = document.getElementById('findbar');
    document.getElementById('find-input').value = 'story';
    document.getElementById('find-word').click();
    const input = document.getElementById('find-input');
    input.value = 'a'.repeat(4097);
    input.dispatchEvent(new Event('input'));
    return query === '' && input.clientWidth > 50 && bar.scrollWidth <= bar.clientWidth + 1 &&
      document.getElementById('find-count').textContent === T('Not available.') &&
      [...bar.querySelectorAll('button,input')].every(b => b.ariaLabel);
  }));
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    // At a width of 2000, each 2500 x 103 tile occupies 82.4 pixel rows.
    const tile = el('canvas', { width: 2500, height: 103 });
    tile.getContext('2d').fillRect(0, 0, tile.width, tile.height);
    const png = tile.toDataURL();
    window.sultan.snapshot = async (_, op, y) => {
      if (op === 'measure') return { height: 103, total: 515, y: 29 };
      if (op === 'scroll') return (window.offset = y);
      if (op === 'tile') return png;
      throw Error(op);
    };
    Object.defineProperty(navigator, 'clipboard', { value: {
      write: () => new Promise(resolve => { window.finishCopy = resolve; }),
    } });
    testEvents.onHotkey('snapshot');
  });
  await page.waitForSelector('.snip canvas');
  assert(await page.evaluate(() => {
    const bar = document.querySelector('.shot-bar');
    return bar.scrollWidth <= bar.clientWidth + 1 && document.activeElement.matches('.snip canvas') &&
      getComputedStyle(document.activeElement).outlineStyle !== 'none';
  }));
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !!window.finishCopy);
  assert.equal(await page.$('.shot-stage canvas, .shot-actions button'), null);
  assert.equal(await page.evaluate(() => window.offset), 29);
  await page.evaluate(() => finishCopy());
  await page.waitForSelector('.shot-card');
  await page.focus('.shot-card');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.shot-stage canvas');
  assert(await page.$eval('.shot-stage canvas', c => {
    const pixels = c.getContext('2d').getImageData(0, 0, 1, c.height).data;
    return c.height === 412 && pixels.every((v, i) => i % 4 !== 3 || v === 255);
  }), 'scaled tiles must leave no blank rows');
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await launch({ executablePath: process.argv[2], pipe: true });
  try {
    await longPage(browser);
    for (const lang of ['ar', 'he']) for (const theme of ['light', 'dark']) await shell(browser, lang, theme);
    console.log('PASS long article, Find invalidation, RTL controls and scaled snapshot');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
