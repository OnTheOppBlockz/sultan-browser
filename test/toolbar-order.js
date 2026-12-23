// node test/toolbar-order.js <Chromium path>
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');
const { ids } = require('../toolbar');

async function check(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
  await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
  await page.goto(pathToFileURL(require.resolve('../index.html')).href);
  await page.waitForSelector('.toolbar[data-layout-ready]');
  await page.evaluate(() => toolbarEditor.open());
  const rows = '.toolbar-options li';
  const order = () => page.$$eval(rows, items => items.map(item => item.dataset.id));
  async function boundaries() {
    const unavailable = await page.$$eval(rows + ' button', buttons => buttons.flatMap((button, index) =>
      button.getAttribute('aria-disabled') === 'true' ? [[index, button.tabIndex]] : []));
    assert.deepEqual(unavailable, [[0, -1], [ids.length * 2 - 1, -1]], lang);
  }
  await boundaries();
  await page.focus(rows + ':first-child input');
  await page.keyboard.press('Tab');
  assert(await page.$eval(rows + ':first-child button:last-child', b => b === document.activeElement));
  await page.focus(rows + ':last-child button:first-of-type');
  await page.keyboard.press('Tab');
  assert(await page.$eval('.toolbar-actions button:first-child', b => b === document.activeElement));
  for (const [index, direction, edge] of [[1, 'first', 0], [ids.length - 2, 'last', ids.length - 1]]) {
    const row = rows + '[data-id="' + ids[index] + '"]';
    const button = row + ' button:' + direction + '-of-type';
    await page.focus(button);
    await page.keyboard.press('Enter');
    await boundaries();
    assert.equal((await order())[edge], ids[index]);
    assert(await page.$eval(button, b => b === document.activeElement));
    const status = await page.$eval('.toolbar-options + [role=status]', n => n.textContent);
    assert(status.endsWith(' · ' + (edge + 1) + ' / ' + ids.length), status);
    await page.keyboard.press('Space');
    assert.equal((await order())[edge], ids[index]);
    await page.focus(row + ' button:' + (edge ? 'first' : 'last') + '-of-type');
    await page.keyboard.press('Space');
    assert.deepEqual(await order(), ids);
    await boundaries();
  }
  await page.click('.toolbar-actions button:first-child');
  await boundaries();
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS', lang);
}

(async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try {
    for (const lang of ['en-US', 'de', 'ar', 'he']) await check(browser, lang);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
