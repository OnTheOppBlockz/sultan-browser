// node test/reopen-group.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const { CODES, makeTranslator } = require('../i18n-core');
const root = path.resolve(__dirname, '..');

async function run(browser) {
  for (const locale of CODES) {
    if (locale.startsWith('en')) continue;
    const translate = makeTranslator(require('../i18n/' + locale + '.json'));
    for (const k of ['Close group', 'Reopen group']) assert.notEqual(translate(k), k, locale);
  }
  const single = session(3);
  const original = 'https://example.test/%D8%A8%D8%AD%D8%AB?q=%2F#part';
  Object.assign(single.saved[1], { title: 'Cafe\u0301 notes', url: original });
  single.saved[2].url = 'https://example.test/bad%zz';
  await sample(browser, root, single, async page => {
    await page.evaluate(() => {
      closeTab(tabs[1].id);
      closeTab(tabs[1].id);
    });
    for (const query of ['CAFÉ', '%D8%A8', 'بحث']) {
      await page.click('#btn-tabsearch');
      await page.keyboard.sendCharacter(query);
      assert.deepEqual(await page.$$eval('.ts-row.closed .ts-title', rows => rows.map(r => r.textContent)),
        ['Cafe\u0301 notes'], query);
      await page.keyboard.press(query === 'بحث' ? 'Enter' : 'Escape');
    }
    assert.deepEqual(await page.evaluate(() => [
      current().view.getURL(), closedTabs.length, closedTabs[0].url,
      current().tab.querySelector('.tab-select') === document.activeElement,
    ]), [original, 1, 'https://example.test/bad%zz', true]);
  });
  const data = session(6);
  data.spaces = [{ id: 2, name: 'Work' }];
  const group = { id: 9, name: 'Papers', color: 3 };
  for (let i = 1; i < 4; i++) Object.assign(data.saved[i], { ws: 2, group });
  data.saved[3].title = 'Field notes';
  data.saved[3].url = 'https://example.test/unique-member';
  await sample(browser, root, data, async page => {
    await page.evaluate(() => {
      tabs[1].tabMuted = true;
      activate(tabs[2].id);
      window.sultan.tabMenu = async info => info.canCloseGroup ? 'close-group' : null;
    });
    await page.click('.tab.active', { button: 'right' });
    await page.waitForFunction(() => closedTabs.length === 1);
    assert(await page.evaluate(() => {
      const [entry] = recentList();
      const safe = entry.title === 'Papers' && entry.host === 'Reopen group (3)' &&
        Object.keys(entry).length === 3 && !JSON.stringify(entry).includes('unique-member') &&
        !START_PAGE.includes('unique-member') && !JSON.stringify(settings).includes('Papers');
      switchWorkspace(0);
      tabs[0].group = { id: 9, name: 'Different', color: 2 };
      for (let i = 0; i < 6; i++) closeTab(newTab('https://new.test/' + i).id);
      openTabSearch();
      return safe;
    }));
    await page.keyboard.type('unique-member');
    assert.equal(await page.$eval('.ts-row.closed .ts-title', e => e.textContent), 'Papers');
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.evaluate(() => {
      const list = tabs.filter(t => t.group === current().group);
      return [list.map(t => t.title), currentWs, current() === list[1], list.filter(t => !!t.view).length,
        current().group.color, current().group.id !== 9, list[0].tabMuted, closedTabs.length];
    }), [['Tab 1','Tab 2','Field notes'],2,true,1,3,true,true,6]);
    assert(await page.evaluate(async () => {
      tabAction(current(), 'close-group');
      if (!closedTabs.at(-1)?.members) return false;
      const cleaner = cleanerSection();
      cleaner.querySelector('.btn').click();
      await new Promise(resolve => setTimeout(resolve, 0));
      return !closedTabs.length && !recentList().length;
    }));
    assert(await page.evaluate(() => {
      closeTab(newTab('https://closed.test/private').id);
      openTabSearch();
      manualLock();
      return !closedTabs.length && tabSearch.hidden && !tabSearchItems.length &&
        !tabSearchList.childElementCount && !tabSearchInput.value;
    }));
  });
  const all = session(3);
  all.saved.forEach(t => { t.group = group; });
  await sample(browser, root, all, async page => {
    assert(await page.evaluate(async () => {
      tabAction(current(), 'close-group');
      if (tabs.length !== 1 || current().group || restoreMetrics.views !== 2) return false;
      testEvents.onHotkey('reopen-tab');
      if (tabs.length !== 4 || current().group.name !== 'Papers' || restoreMetrics.views !== 3) return false;
      tabAction(current(), 'close-group');
      await freshStart();
      return closedTabs.length === 0 && tabs.length === 1;
    }));
  });
  console.log('PASS  group search by member, workspace, order, mute, focus, lazy restore, Cleaner, lock and fresh start');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
