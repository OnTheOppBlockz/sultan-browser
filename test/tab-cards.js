// node test/tab-cards.js <Chrome path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
async function run(browser) {
  await sample(browser, path.resolve(__dirname, '..'), session(3), async page => {
    await page.evaluate(() => {
      tabs[0].view.isCurrentlyAudible = () => false;
      window.sultan.controlStats = async () => ({ tabs: [{ id: 2, memMB: 40 }, { id: 1, memMB: 128 }] });
      activate(tabs[1].id);
    });
    const text = sel => page.$eval('#tabpreview .' + sel, el => el.textContent);
    const open = async n => {
      await page.evaluate(n => tabs[n].tab.querySelector('.tab-select').focus(), n);
      await page.keyboard.press('ArrowDown');
      await page.waitForSelector('#tabpreview', { visible: true });
    };
    await page.hover('.tab:first-of-type .tab-select');
    await page.waitForSelector('#tabpreview', { visible: true });
    assert.equal(await text('tp-title'), 'Tab 0');
    assert.equal(await text('tp-host'), 'example.test');
    assert.equal(await text('tp-memory'), 'Memory · 128 MB');
    await page.hover('.tp-sleep');
    await page.waitForFunction(() => tabPreview.matches(':hover'));
    await page.click('.tp-sleep');
    assert(await page.evaluate(() => tabs[0].sleeping && tabPreview.hidden && current() === tabs[1]));
    await open(0);
    assert.equal(await text('tp-memory'), 'Asleep');
    assert(await page.evaluate(() => previewSleep.hidden));
    await page.keyboard.press('Escape');
    assert(await page.evaluate(() => tabPreview.hidden && document.activeElement === tabs[0].tab.querySelector('.tab-select')));
    await open(2);
    assert(await page.evaluate(() => !tabs[2].view && previewSleep.hidden));
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      tabs[1].view.isCurrentlyAudible = () => true;
      activate(tabs[0].id);
      window.sultan.controlStats = () => new Promise(resolve => { window.completeStat = resolve; });
    });
    await open(1);
    assert(await page.evaluate(() => previewSleep.disabled));
    await page.keyboard.press('Escape');
    await open(2);
    await page.evaluate(() => completeStat({ tabs: [{ id: 1, memMB: 123 }] }));
    assert.equal(await text('tp-memory'), 'Asleep');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      window.sultan.controlStats = async () => null;
      tabs[1].view.isCurrentlyAudible = () => false;
      splitPair = [tabs[0].id, tabs[1].id];
    });
    await open(1);
    assert(await page.evaluate(() => previewSleep.disabled && !previewMemory.textContent));
    await page.keyboard.press('Escape');
    await page.evaluate(() => { splitPair = null; });
    await open(1);
    assert(await page.evaluate(() => document.activeElement === previewSleep));
    await page.keyboard.press('Enter');
    assert(await page.evaluate(() => tabs[1].sleeping && tabPreview.hidden));
    await page.evaluate(() => { settings.tabPreviews = false; });
    await page.keyboard.press('ArrowDown');
    assert(await page.evaluate(() => tabPreview.hidden));
  });
  console.log('PASS  hover card, renderer metrics, keyboard, sleep guards and stale results');
}
module.exports = run;
if (require.main === module) require('puppeteer-core').launch({ executablePath: process.argv[2] })
  .then(async browser => { try { await run(browser); } finally { await browser.close(); } });
