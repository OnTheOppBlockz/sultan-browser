// node test/tab-overflow.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');

async function run(browser) {
  for (const n of [1, 10, 30]) {
    const data = session(n);
    await sample(browser, path.resolve(__dirname, '..'), data, async page => {
      await page.setViewport({ width: 573, height: 347, deviceScaleFactor: 1.5 });
      const key = name => page.keyboard.press(name);
      const overflow = '#btn-overflow';
      const visible = () => page.evaluate(() => {
        const a = current().tab.getBoundingClientRect(), b = tabsEl.getBoundingClientRect();
        return a.width > 0 && a.left >= b.left - 1 && a.right <= b.right + 1;
      });
      if (n === 1) {
        assert(await page.$eval(overflow, e => e.hidden));
        await page.click('#btn-tabsearch');
        await key('Enter');
        assert(await visible());
        return;
      }
      await page.waitForSelector(overflow, { visible: true });
      await page.focus(overflow);
      await key('Enter');
      if (n === 30) {
        const selected = () => page.evaluate(() => {
          const row = tabSearchList.querySelector('[aria-selected=true]');
          const box = row.getBoundingClientRect(), list = tabSearchList.getBoundingClientRect();
          return [tabSearchSel, row.id === tabSearchInput.getAttribute('aria-activedescendant'),
            box.top >= list.top - 1 && box.bottom <= list.bottom + 1, tabSearchList.scrollTop];
        });
        await key('PageDown');
        const step = (await selected())[0];
        assert(step > 1 && step < n - 1, 'advance one visible page');
        await key('PageDown');
        const [index, announced, visibleRow, scroll] = await selected();
        assert(index === step * 2 && announced && visibleRow && scroll > 0);
        await key('PageUp');
        assert.equal((await selected())[0], step);
        await key('Home');
        await key('PageUp');
        assert.equal((await selected())[0], 0);
      }
      await key('End');
      await key('PageDown');
      assert.equal(await page.evaluate(() => tabSearchSel), n - 1);
      assert(await page.evaluate(() => {
        const row = tabSearchList.querySelector('.sel').getBoundingClientRect();
        return row.bottom <= tabSearchList.getBoundingClientRect().bottom + 1 &&
          tabSearch.getBoundingClientRect().bottom <= innerHeight;
      }));
      await key('Home');
      await key('Escape');
      assert(await page.evaluate(() => document.activeElement === overflowBtn));
      for (let i = 0; i < n; i++) {
        await key('Enter');
        if (i) await key('ArrowDown');
        await key('Enter');
        assert.equal(await page.evaluate(() => current().title), 'Tab ' + i);
        assert(await visible(), 'keyboard tab ' + i);
      }
      for (let i = n - 1; i >= 0; i--) {
        await page.click(overflow);
        await page.click('#ts-option-' + i);
        assert.equal(await page.evaluate(() => current().title), 'Tab ' + i);
        assert(await visible(), 'pointer tab ' + i);
      }
      await page.evaluate(() => {
        const g = { id: 1, name: 'Group', color: 2, folded: true };
        tabs[2].group = tabs[3].group = g;
        tabs[4].ws = 4;
        applyWsVisibility();
        closedTabs.push({ id: 500, title: 'Closed', url: 'https://closed.test/' });
      });
      await page.click(overflow);
      assert.equal(await page.$$eval('.ts-row', rows => rows.length), n - 1);
      await page.keyboard.type('Tab 3');
      await key('Enter');
      assert(await page.evaluate(() => current() === tabs[3] && !current().group.folded));
      await page.evaluate(() => { activate(tabs.at(-1).id); closeTab(tabs.at(-2).id); });
      await page.waitForFunction(() => !stripFrame);
      assert(await visible(), 'after closing a neighbour');
      await page.setViewport({ width: 1280, height: 800 });
      if (n === 10) await page.waitForSelector(overflow, { hidden: true });
      assert(await visible(), 'after resize');
    });
    console.log('PASS  keyboard, pointer, folded group, workspace and resize', n);
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
