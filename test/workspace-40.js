// node test/workspace-40.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const root = path.resolve(__dirname, '..');

async function run(browser) {
  const data = session(40);
  data.spaces = [{ id: 1, name: 'Work' }, { id: 2, name: 'Reading' }];
  data.pinned = [{ title: 'Pinned', url: 'https://pin.test/' }];
  data.saved.forEach((tab, i) => { tab.ws = i < 10 ? 0 : i < 20 ? 1 : 2; });
  await sample(browser, root, data, async page => {
    const batch = await page.evaluate(() => {
      const pin = tabs[0];
      const other = tabs.filter(t => t.ws !== 2);
      const anchor = tabs[21];
      activate(anchor.id);
      tabAction(anchor, 'close-others');
      return {
        saved: closedTabs.map(t => t.url),
        preserved: other.every((t, i) => tabs[i] === t) && pin.pinned && !pin.view,
        views: restoreMetrics.views,
      };
    });
    assert.deepEqual(batch.saved, data.saved.slice(21).map(t => t.url));
    assert(batch.preserved);
    assert.equal(batch.views, 2);
    const reopened = await page.evaluate(() => {
      switchWorkspace(1);
      const original = tabs.filter(t => t.ws === 1);
      HOTKEYS['reopen-tab']();
      return [currentWs, current().ws, safeUrl(current().view), closedTabs.length,
        original.every(t => t.tab.classList.contains('ws-hidden')), tabs[0].tab.classList.contains('ws-hidden')];
    });
    assert.deepEqual(reopened, [2, 2, data.saved[39].url, 18, true, false]);
    const cleared = await page.evaluate(() => {
      const stale = closedTabs[0].id;
      openTabSearch();
      clearRecentlyClosed();
      const before = current();
      reopenClosed(stale);
      return [closedTabs.length, recentList().length, tabSearch.hidden, tabSearchList.childElementCount,
        tabSearchItems.length, before === current()];
    });
    assert.deepEqual(cleared, [0, 0, true, 0, 0, true]);
    // A pin is visible everywhere. Reopening it should return to where it was closed.
    assert.deepEqual(await page.evaluate(() => {
      closeTab(tabs[0].id);
      switchWorkspace(0);
      HOTKEYS['reopen-tab']();
      return [currentWs, safeUrl(current().view), closedTabs.length];
    }), [2, data.pinned[0].url, 0]);
  });

  await sample(browser, root, data, async page => {
    const results = await page.evaluate(() => {
      // Deleting a workspace allows its numeric ID to be reused.
      const last = tabs.at(-1);
      closeTab(last.id);
      const pair = tabs.slice(-2);
      const group = { id: 9, name: 'Pair', color: 2 };
      for (const t of pair) t.group = group;
      activate(pair[0].id);
      tabAction(pair[0], 'close-group');
      removeWorkspace(2);
      addWorkspace('Unrelated');
      switchWorkspace(2);
      const count = () => tabs.filter(t => t.ws === 2).length;
      const before = count();
      reopenClosed(last.id);
      const single = currentWs;
      switchWorkspace(2);
      HOTKEYS['reopen-tab']();
      return [single, currentWs, current().group?.name, count() === before, closedTabs.length];
    });
    assert.deepEqual(results, [0, 0, 'Pair', true, 0]);
  });
  console.log('PASS  40 tabs, batch reopen, clear, pins and reused workspace IDs');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
