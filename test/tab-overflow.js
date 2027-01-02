// Many tabs: all in sight as long as their icons fit, and after that the strip scrolls to the tab in front. node test/tab-overflow.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');

async function run(browser) {
  for (const n of [1, 10, 30]) {
    await sample(browser, path.resolve(__dirname, '..'), session(n), async page => {
      await page.setViewport({ width: 573, height: 347, deviceScaleFactor: 1.5 });
      const settled = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      const inSight = () => page.evaluate(() => {
        const b = tabsEl.getBoundingClientRect(), on = t => { const a = t.tab.getBoundingClientRect(); return a.width > 0 && a.left >= b.left - 1 && a.right <= b.right + 1; };
        return [on(current()), tabs.filter(on).length, Math.round(Math.min(...tabs.map(t => t.tab.offsetWidth || 99)))];
      });
      assert.equal(await page.$('#btn-overflow'), null, 'no counter in the strip');
      // The search reaches every tab, also those out of sight
      for (const i of [0, n - 1, n >> 1]) {
        await page.click('#btn-tabsearch');
        await page.keyboard.type('Tab ' + i);
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => current().title), 'Tab ' + i);
        await settled();
        assert((await inSight())[0], 'tab ' + i + ' is in sight');
      }
      if (n > 1) {
        await page.evaluate(() => { activate(tabs.at(-1).id); closeTab(tabs.at(-2).id); });
        await settled();
        assert((await inSight())[0], 'after closing a neighbour');
      }
      await page.setViewport({ width: 1600, height: 800 });
      await settled(); await settled();
      const [front, seen, narrowest] = await inSight(), open = await page.evaluate(() => tabs.length);
      assert(front); assert.equal(seen, open, 'all in sight in a wide window'); assert(narrowest >= 20);
    });
    console.log('PASS  search, closing and resize', n);
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
