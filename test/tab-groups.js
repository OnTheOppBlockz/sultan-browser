// node test/tab-groups.js <Chrome path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const { savedGroup } = require('../tab-restore');

async function run(browser) {
  const group = { id: 1, name: 'Books & media', color: 3, folded: true };
  for (const bad of [null, {}, { ...group, name: ' ' }, { ...group, color: 8 }, { ...group, id: -1 }]) {
    assert.equal(savedGroup(bad), undefined);
  }
  assert.deepEqual(savedGroup(group), group);
  const init = session(6);
  init.spaces = [{ id: 2, name: 'Work' }];
  init.saved[1].group = init.saved[2].group = group;
  init.saved[5].ws = 2;
  init.pinned = [{ url: 'https://pin.test/', group }];
  await sample(browser, path.resolve(__dirname, '..'), init, async (page, stats) => {
    assert.equal(stats.attached, 1);
    const read = () => page.evaluate(() => [groupLabels.size, tabs.filter(x => x.group).length,
      document.querySelectorAll('.group-hidden').length, tabs.filter(t => t.view).length]);
    assert.deepEqual(await read(), [1, 2, 2, 1]);
    await page.click('.group-label');
    assert.deepEqual(await read(), [1, 2, 0, 1]);
    await page.evaluate(() => { window.sultan.tabMenu = async () => 'group-new'; });
    await page.click('.tab.active', { button: 'right' });
    await page.waitForSelector('.group-editor');
    await page.type('.group-editor .field', 'Music');
    assert.equal(await page.$$eval('.group-editor input[type=radio]', els => els.length), 8);
    await page.click('.group-editor input[value="7"]');
    await page.click('.group-editor .btn');
    assert.deepEqual(await read(), [2, 3, 0, 1]);
    assert.equal(await page.evaluate(() => current().group.color), 7);
    await page.evaluate(() => {
      groupAction(tabs[0], 'group-1');
      groupAction(tabs[6], 'group-1');
      groupAction(tabs[4], 'group-1');
    });
    assert.deepEqual(await read(), [2, 4, 0, 1]);
    // A fitted row must stay still between pointer targeting and pointerdown.
    // The final DOM tab belongs to a hidden workspace.
    const widths = await page.evaluate(async () => {
      const samples = [];
      for (let frame = 0; frame < 8; frame++) {
        await new Promise(requestAnimationFrame);
        samples.push([tabsEl.clientWidth, tabsEl.scrollWidth, overflowBtn.hidden]);
      }
      return samples;
    });
    assert(widths.every(([width, scroll, hidden]) => width === widths[0][0] && scroll === width && hidden),
      JSON.stringify(widths));
    const drag = async (from, to) => {
      const [a, b] = await page.evaluate((i, j) => [i,j].map(n => {
        const r = tabs[n].tab.getBoundingClientRect();
        return [r.left + 18, r.top + r.height / 2];
      }), from, to);
      await page.mouse.move(...a);
      await page.mouse.down();
      await page.mouse.move(...b, { steps: 6 });
      await page.mouse.up();
    };
    await drag(5, 2);
    assert.equal((await read())[1], 5);
    await page.evaluate(() => groupAction(tabs[5], 'group-remove'));
    await drag(3, 5);
    assert.equal((await read())[1], 3);
    const result = await page.evaluate(() => {
      const t = tabs.find(x => x.group?.id === 1);
      setPinned(t, true);
      const ungrouped = !t.group;
      const other = tabs.find(x => x.group?.id === 1);
      const base = current();
      startSplit(other);
      groupLabels.get(other.group).click();
      const split = splitPair.includes(base.id) && splitPair.includes(other.id) && other.view.classList.contains('active');
      switchWorkspace(2);
      const hidden = Array.from(groupLabels.values()).every(label => label.hidden);
      switchWorkspace(0);
      closeTab(other.id);
      return { ungrouped, split, hidden };
    });
    assert.deepEqual(result, { ungrouped: true, split: true, hidden: true });
    assert.equal((await read())[0], 1);
  });
  console.log('PASS  group creation, membership, pointer drags, pins, workspaces, split and lazy restore');
}
module.exports = run;
if (require.main === module) {
  (async () => {
    const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
    try { await run(browser); } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
