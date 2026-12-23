// node test/tab-management.js <Chrome or Chromium path>
// Exercise the combined tab workflow and then the six focused UI suites.
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const root = path.resolve(__dirname, '..');

async function workflow(browser, count) {
  const data = session(count);
  await sample(browser, root, data, async page => {
    await page.click('#btn-settings');
    await page.click('[data-category=tabs]');
    await page.click('[data-setting=compactTabs]');
    await page.waitForFunction(() => tabsEl.classList.contains('compact'));
    await page.keyboard.press('Escape');
    const selector = await page.$('.tab.active .tab-select');
    const node = await page.accessibility.snapshot({ root: selector, interestingOnly: false });
    assert.equal(node.name, 'Tab 0');

    const result = await page.evaluate(originalCount => {
      const source = tabs.at(-1);
      const url = source.sleeping ? source.sleepUrl : safeUrl(source.view);
      tabAction(source, 'duplicate');
      const copy = current();
      const lazy = tabs.length === originalCount + 1 && source !== copy &&
        safeUrl(copy.view) === url && (originalCount === 1 || !source.view);
      tabAction(copy, 'close-duplicates');
      const deduped = !tabs.includes(source) && current() === copy && tabs.length === originalCount;
      // Build a pair even when the initial strip contained just one tab.
      tabAction(copy, 'duplicate');
      const selected = current();
      copy.group = selected.group = { id: 8, name: 'Research pair', color: 2, folded: false };
      tabAction(selected, 'close-group');
      openTabSearch();
      return { lazy, deduped, url };
    }, count);
    assert(result.lazy && result.deduped, 'duplicate and deduplicate at ' + count);
    assert.equal(result.url, data.saved.at(-1).url);
    await page.keyboard.type('Research pair');
    await page.waitForSelector('.ts-row.closed');
    await page.keyboard.press('Enter');
    const restored = await page.evaluate(() => {
      const pair = tabs.filter(t => t.group === current().group);
      return [current().group?.name, current() === pair[1], pair.length, pair.filter(t => t.view).length,
        safeUrl(current().view), tabsEl.classList.contains('compact')];
    });
    assert.deepEqual(restored, ['Research pair', true, 2, 1, result.url, true]);
  });
  console.log('PASS  compact, duplicate, deduplicate and reopen group at', count, 'initial tabs');
}

async function run(browser) {
  for (const count of [1, 10, 30]) await workflow(browser, count);
  for (const suite of ['tab-overflow', 'tab-duplicate', 'tab-cleanup', 'compact-tabs', 'reopen-group', 'background-open']) {
    await require('./' + suite)(browser);
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
