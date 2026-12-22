// node test/tab-cleanup.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const { CODES, makeTranslator } = require('../i18n-core');
const root = path.resolve(__dirname, '..');

async function run(browser) {
  for (const locale of CODES) {
    const translate = makeTranslator(locale === 'en-US' ? {} : require('../i18n/' + locale + '.json'));
    for (const key of ['Close tabs to the left', 'Close duplicate tabs']) {
      if (!locale.startsWith('en')) assert.notEqual(translate(key), key, locale);
    }
  }
  for (const action of ['close-left', 'close-right', 'close-others']) {
    const data = session(30);
    data.pinned = [{ url: 'https://pin.test/', title: 'Pin' }];
    data.spaces = [{ id: 2, name: 'Other' }];
    data.saved[2].ws = data.saved[21].ws = 2;
    await sample(browser, root, data, async page => {
      const result = await page.evaluate(action => {
        const anchor = tabs[16], pinned = tabs[0], others = tabs.filter(t => t.ws === 2);
        const plan = tabClosePlan(anchor);
        const addresses = plan[action].map(row => row.url);
        tabAction(anchor, action, plan);
        return {
          count: tabs.length, active: current().title,
          preserved: tabs[0] === pinned && others.every(t => tabs.includes(t) && !t.view),
          views: restoreMetrics.views,
          saved: addresses.length === closedTabs.length && addresses.every((url,i) => closedTabs[i].url === url),
        };
      }, action);
      const left = action !== 'close-right';
      assert.deepEqual(result, { count: action === 'close-left' ? 17 : left ? 4 : 18,
        active: left ? 'Tab 15' : 'Tab 0', preserved: true, views: left ? 2 : 1, saved: true });
    });
  }
  // The menu is asynchronous. A different page can become active while
  // the set of closing tabs and their addresses stays exactly the same.
  for (const action of ['close-left', 'close-right', 'close-duplicates']) {
    const scenario = session(6);
    scenario.spaces = [{ id: 2, name: 'Other' }];
    scenario.saved[5].ws = 2;
    scenario.saved[4].url = scenario.saved[5].url = scenario.saved[3].url;
    scenario.pinned = [{ url: 'https://pin.test/', title: 'Pinned' }];
    await sample(browser, root, scenario, async page => {
      const result = await page.evaluate(async action => {
        const anchor = tabs[3];
        const before = tabs.slice();
        window.sultan.tabMenu = async () => {
          activate(tabs[action === 'close-right' ? 4 : 2].id);
          return action;
        };
        anchor.tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
        await Promise.resolve();
        const unchanged = tabs.length === before.length && before.every((t, i) => tabs[i] === t);
        const plan = tabClosePlan(anchor);
        tabAction(anchor, action, plan);
        return [unchanged, plan[action].length > 0 && tabs.length < before.length,
          tabs.includes(before[0]), tabs.includes(before[6])];
      }, action);
      assert.deepEqual(result, [true, true, true, true], action);
    });
  }
  const data = session(10);
  data.pinned = [{ url: 'https://pin.test/', title: 'Pin' }];
  data.spaces = [{ id: 2, name: 'Other' }];
  data.saved[1].url = data.saved[2].url = data.saved[0].url;
  data.saved[2].ws = 2;
  data.saved[3].url = data.pinned[0].url;
  data.saved[4].url = data.saved[0].url + '#part';
  data.saved[5].url = data.saved[0].url + '?v=2';
  data.saved[6].url = data.saved[7].url;
  data.saved[8].url = data.saved[9].url;
  await sample(browser, root, data, async page => {
    await page.evaluate(() => {
      tabs[8].playing = true;
      window.sultan.tabMenu = async info => {
        window.flags = [info.hasLeft, info.hasRight, info.hasDuplicates, info.hasOthers];
        return 'close-duplicates';
      };
    });
    await page.click('.tab.active', { button: 'right' });
    await page.waitForFunction(() => tabs.length === 7);
    assert.deepEqual(await page.evaluate(() => window.flags), [false,true,true,true]);
    assert.deepEqual(await page.evaluate(() => tabs.map(t => t.title)),
      ['Pin', 'Tab 0', 'Tab 2', 'Tab 4', 'Tab 5', 'Tab 7', 'Tab 8']);
    assert(await page.evaluate(() => {
      const t = current(), original = tabClosePlan(t);
      tabs.at(-1).sleepUrl = 'https://changed.test/';
      tabAction(t, 'close-right', original);
      if (tabs.length !== 7) return false;
      tabAction(t, 'close-duplicates');
      return tabs.length === 7 && restoreMetrics.views === 1 && current() === t;
    }));
  });
  console.log('PASS  left, right, others, duplicates, stale targets, 55 locales, batch recovery and workspace isolation');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
