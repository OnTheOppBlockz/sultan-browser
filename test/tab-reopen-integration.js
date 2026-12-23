// Run against a candidate containing #88, #93, #118 and #119.
// node test/tab-reopen-integration.js <Chromium path> <candidate directory>
const assert = require('node:assert/strict');
const { session, sample } = require('./performance');

async function check(browser, candidate, query) {
  const scenario = session(4);
  scenario.spaces = [{ id: 2, name: 'Research' }];
  const url = 'https://example.test/%D8%A8%D8%AD%D8%AB?q=%2F#original';
  const title = 'Cafe\u0301 notes';
  scenario.saved[1].ws = scenario.saved[2].ws = 2;
  Object.assign(scenario.saved[3], { url, title, ws: 2 });
  await sample(browser, candidate, scenario, async page => {
    await page.evaluate(() => closeTab(tabs[3].id));
    await page.click('#btn-tabsearch');
    await page.keyboard.sendCharacter(query);
    const selection = () => page.evaluate(() => {
      const row = document.getElementById(tabSearchInput.getAttribute('aria-activedescendant'));
      return [tabSearchList.querySelectorAll('.ts-row').length, row?.matches('.closed[aria-selected=true]'),
        row?.querySelector('.ts-title').textContent, document.activeElement === tabSearchInput];
    });
    assert.deepEqual(await selection(), [1, true, title, true], 'closed Unicode match');
    // A second match with the same title sorts above the selected closed entry.
    await page.evaluate(({ url, title }) => {
      newTab(url.replace('#original', '#background'), { background: true }).title = title;
    }, { url, title });
    assert.deepEqual(await selection(), [2, true, title, true], 'keep the closed entry selected after insertion');
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.evaluate(() => [currentWs, current().ws, current().view.getURL(),
      closedTabs.length, document.activeElement === current().tab.querySelector('.tab-select')]),
    [2, 2, url, 0, true], 'restore exact address, workspace and keyboard focus');

    // The restored tab is now a target of a menu command issued before a tab switch.
    const result = await page.evaluate(async () => {
      const restored = current();
      const anchor = tabs.find(tab => tab.ws === currentWs && tab !== restored);
      const before = tabs.slice();
      const targeted = tabClosePlan(anchor)['close-right'].some(row => row.t === restored);
      window.sultan.tabMenu = async () => {
        activate(anchor.id);
        return 'close-right';
      };
      anchor.tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      await Promise.resolve();
      return [targeted, current() === anchor, before.length === tabs.length &&
        before.every((tab, index) => tabs[index] === tab), closedTabs.length];
    });
    assert.deepEqual(result, [true, true, true, 0], 'ignore stale close after switching tabs');
  });
  console.log('PASS', query);
}

(async () => {
  const [, , executablePath, candidate] = process.argv;
  assert(executablePath && candidate, 'Provide Chromium and candidate paths');
  const browser = await require('puppeteer-core').launch({ executablePath, pipe: true });
  try {
    for (const query of ['CAFÉ', 'بحث']) await check(browser, candidate, query);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
