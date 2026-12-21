// node test/compact-tabs.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const { CODES, makeTranslator } = require('../i18n-core');

async function run(browser) {
  for (const locale of CODES) {
    if (locale.startsWith('en')) continue;
    const translate = makeTranslator(require('../i18n/' + locale + '.json'));
    assert.notEqual(translate('Compact tabs'), 'Compact tabs', locale);
  }
  await sample(browser, path.resolve(__dirname, '..'), session(5), async page => {
    const toggle = async state => {
      await page.click('#btn-settings');
      await page.click('[data-category=tabs]');
      const selector = '[data-setting=compactTabs]';
      assert.equal(await page.$eval(selector, n => n.checked), !state);
      await page.click(selector);
      await page.waitForFunction(value => settings.compactTabs === value &&
        tabsEl.classList.contains('compact') === value, {}, state);
      await page.keyboard.press('Escape');
    };
    const width = () => page.$eval('.tab.active', t => t.offsetWidth);
    const normal = await width();
    await toggle(true);
    assert(await width() < normal);
    const selector = await page.$('.tab.active .tab-select');
    const ax = await page.accessibility.snapshot({ root: selector, interestingOnly: false });
    assert.equal(ax.name, 'Tab 0');
    await selector.focus();
    await page.keyboard.press('ArrowRight');
    assert(await page.evaluate(() => {
      const t = tabs[1].tab;
      return document.activeElement === t.querySelector('.tab-select') &&
        getComputedStyle(t).outlineStyle !== 'none' && t.querySelector('.close').offsetWidth > 0;
    }));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert(await page.evaluate(() => tabs.length === 4 && !tabs.some(t => t.title === 'Tab 1')));
    // Simulate a coalesced pointermove by releasing over a different tab.
    await page.evaluate(() => {
      tabs[0].tab.addEventListener('pointerdown', e => { window.dragId = e.pointerId; }, { once: true });
    });
    const [a,b,c] = await page.evaluate(() => tabs.slice(0,3).map(t => {
      const r = t.tab.getBoundingClientRect();
      return [r.left + 15, r.top + 16];
    }));
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b);
    await page.evaluate(([clientX,clientY]) => {
      tabs[0].tab.dispatchEvent(new PointerEvent('pointerup', { pointerId: window.dragId, clientX, clientY, bubbles: true }));
    }, c);
    await page.mouse.up();
    assert.equal(await page.evaluate(() => tabs[1].title), 'Tab 0');
    await toggle(false);
    assert.equal(await width(), normal);
    console.log('PASS  compact preference, accessible name, focus, close, release target, reset and 55 labels');
  });
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
