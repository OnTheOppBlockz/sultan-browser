// node test/restore.js <Chrome path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { session, sample } = require('./performance');
const dir = path.resolve(__dirname, '..');

async function run(browser) {
  // Carry only the preferences returned by the UI bridge into a fresh renderer.
  const first = session(0);
  first.preferences = { restoreTabs: false };
  const restart = session(40);
  restart.saved[0].active = false;
  Object.assign(restart.saved[39], { active: true, ws: 4, url: 'https://example.test/47' });
  restart.spaces = [{ id: 4, name: 'Research' }];
  restart.pinned = [{ title: 'Pinned', url: 'https://pinned.test/' }];
  await sample(browser, dir, first, async page => {
    await page.click('#btn-settings');
    await page.select('#look-animations', 'reduced');
    await page.select('#look-cornerStyle', 'round');
    await page.select('#look-uiDensity', 'compact');
    await page.select('#look-sidebarPosition', 'right');
    await page.click('#modal .wp-dunes');
    await page.click('.settings-nav [data-category=tabs]');
    await page.click('[data-setting=restoreTabs]');
    await page.waitForFunction(() => settings.restoreTabs);
    restart.preferences = await page.evaluate(() => ({ ...settings }));
  });
  await sample(browser, dir, restart, async (page, stats) => {
    assert.equal(stats.views, 1);
    assert.equal(stats.attached, 1);
    assert.deepEqual(await page.evaluate(() => {
      const { motion, corners, density, sidebar } = document.documentElement.dataset;
      return [motion, corners, density, sidebar, startAppearance().w, currentWs,
        current().view.src, tabs[0].pinned, tabs[0].sleeping];
    }), ['reduced', 'round', 'compact', 'right', 'dunes', 4, 'https://example.test/47', true, true]);
    await page.click('#btn-settings');
    assert(await page.$eval('[data-setting=restoreTabs]', box => box.checked));
    assert.equal(await page.$eval('#modal .wp-dunes', b => b.getAttribute('aria-pressed')), 'true');
  });
  for (const n of [1, 10, 30]) {
    await sample(browser, dir, session(n), async (page, stats) => {
      assert.equal(stats.attached, 1, 'only the active guest is connected');
      assert.equal(stats.views, 1, 'background tabs have no guest objects');
      assert.equal(stats.scrolls, 1, 'the tab strip scrolls directly to the active tab');
      assert.equal(stats.mutes, 1, 'only the visible guest gets a mute call');
      assert(await page.evaluate(() => {
        applyAudio();
        return restoreMetrics.mutes === 1 && current().view.testMuted === false;
      }));
      if (n === 1) return;
      const result = await page.evaluate(async () => {
        const first = tabs[0], second = tabs[1], third = tabs[2];
        const events = [];
        const record = () => events.push([first, second].map(t => t.view.testMuted));
        activate(second.id);
        record();
        startSplit(first);
        record();
        if (sleepTab(first)) throw new Error('sleeping a visible split tab');
        endSplit();
        record();
        bossOn = true;
        applyAudio();
        record();
        bossOn = false;
        applyAudio();
        record();
        // A newly ready guest must always receive the current mute state.
        first.view.testMuted = true;
        first.view.dispatchEvent(new Event('dom-ready'));
        record();
        const restoredUrl = second.view.src;
        activate(first.id);
        activate(second.id);
        const selected = document.querySelectorAll('#views webview.active').length;
        first.previewData = 'old preview';
        const slept = sleepTab(first) && !first.previewData;
        await new Promise(r => setTimeout(r, 50)); // the page goes once its place is taken down
        activate(first.id);
        const woke = !first.sleeping && first.view.src === 'https://example.test/0';
        closeTab(third.id);
        await freshStart();
        return { events, restoredUrl, selected, slept, woke, views: restoreMetrics.views,
          remaining: tabs.length, tabNodes: document.querySelectorAll('#tabs .tab').length };
      });
      assert.deepEqual(result.events, [[false, false], [false, false], [false, false], [true, true], [false, false], [false, false]]);
      assert.equal(result.restoredUrl, 'https://example.test/1');
      assert(result.slept && result.woke);
      assert.equal(result.selected, 1);
      assert.equal(result.views, 4, 'two used tabs, one of them woken again, and one fresh start');
      assert.equal(result.remaining, 1);
      assert.equal(result.tabNodes, 1);
    });
  }
  const firstUse = session(5);
  firstUse.saved[0].tabMuted = true;
  await sample(browser, dir, firstUse, async (page, stats) => {
    assert.equal(stats.mutes, 1);
    const checks = await page.evaluate(async () => {
      const [front, idle, sibling, other] = tabs;
      applyAudio();
      const oneWrite = front.tabMuted && front.view.testMuted && restoreMetrics.mutes === 1;
      const before = restoreMetrics.views;
      let captures = 0;
      window.sultan.tabPreview = async () => { captures++; return null; };
      const asleep = idle.sleeping && idle.view === null;
      idle.tab.querySelector('.audio').click();
      await showPreview(idle, true);
      const safe = idle.tabMuted && !tabPreview.hidden && tabPreview.querySelector('.tp-img').hidden &&
        !captures && idle.view === null && restoreMetrics.views === before && restoreMetrics.mutes === 1;
      hidePreview();
      activate(idle.id);
      applyAudio();
      const attached = !idle.sleeping && idle.view.testMuted && restoreMetrics.views === before + 1 &&
        restoreMetrics.mutes === 2;
      // Opener links are session-local. Rebuild a live island on the restored strip.
      sibling.openedBy = other.openedBy = idle.id;
      collapsedIslands.add(idle.id);
      refreshIslands();
      const count = () => idle.tab.querySelector('.isl-count')?.textContent;
      const folded = count() === '+2' && other.tab.classList.contains('island-hidden');
      closeTab(sibling.id);
      const indexed = count() === '+1' && islandOf(idle).members[1] === other && !sibling.tab.isConnected;
      idle.tab.querySelector('.isl-count').click();
      const expanded = !count() && !other.tab.classList.contains('island-hidden');
      return { oneWrite, asleep, safe, attached, folded, indexed, expanded };
    });
    assert.deepEqual(Object.keys(checks).filter(key => !checks[key]), []);
  });
  const scenario = session(3);
  scenario.saved[0].active = false;
  scenario.saved[2].active = true;
  scenario.saved[2].ws = 4;
  scenario.spaces = [{ id: 4, name: 'Research' }];
  scenario.pinned = [{ title: 'Pinned', url: 'https://pinned.test/' }];
  await sample(browser, dir, scenario, async (page, stats) => {
    assert.equal(stats.attached, 1);
    const result = await page.evaluate(() => {
      const pin = tabs[0];
      const saved = [current().view.src, currentWs, pin.pinned, pin.sleeping, pin.tab.classList.contains('ws-hidden')];
      startSplit(pin);
      saved.push(pin.view.src, document.querySelectorAll('#views webview.active').length);
      return saved;
    });
    assert.deepEqual(result, ['https://example.test/2', 4, true, true, false, 'https://pinned.test/', 2]);
  });
  await sample(browser, dir, { saved: [], pinned: scenario.pinned }, async (page, stats) => {
    assert.equal(stats.attached, 1);
    assert(await page.evaluate(() => tabs[0].sleeping && current() === tabs[1]));
  });
  const fallback = session(2);
  fallback.saved[0].active = false;
  await sample(browser, dir, fallback, async page => {
    assert(await page.evaluate(() => current() === tabs[0] && current().view.src.endsWith('/0')));
  });
  console.log('PASS  Settings and appearance reload, restore, pinned tabs, workspaces, split, mute, sleep, close and fresh start');
}
module.exports = run;
if (require.main === module) {
  (async () => {
    const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
    try { await run(browser); } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
