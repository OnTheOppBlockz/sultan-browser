// node test/tab-duplicate.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');

async function run(browser) {
  const data = session(4);
  data.spaces = [{ id: 2, name: 'Work' }];
  data.saved[3].ws = 2;
  data.saved[1].group = data.saved[2].group = { id: 8, name: 'Books', color: 3 };
  data.pinned = [{ url: 'https://pinned.test/' }];
  await sample(browser, path.resolve(__dirname, '..'), data, async page => {
    await page.evaluate(() => {
      window.sultan.tabMenu = async () => 'duplicate';
      current().tabMuted = true;
    });
    await page.click('.tab.active', { button: 'right' });
    await page.waitForFunction(() => tabs.length === 6);
    assert(await page.evaluate(() => {
      const t = current();
      return tabs[2] === t && t.view !== tabs[1].view && t.view.src === tabs[1].view.src &&
        t.tabMuted && t.view.testMuted && !t.pinned;
    }));
    assert(await page.evaluate(() => {
      const sleeping = tabs[3];
      tabAction(sleeping, 'duplicate');
      return sleeping.sleeping && !sleeping.view && current().view.src === sleeping.sleepUrl &&
        current().group === sleeping.group && current() === tabs[4];
    }));
    assert(await page.evaluate(async () => {
      const t = tabs[1], url = t.view.src;
      sleepTab(t);
      await new Promise(r => setTimeout(r, 50));
      tabAction(t, 'duplicate');
      return t.sleeping && !t.view && current().view.src === url;
    }));
    assert(await page.evaluate(() => {
      const source = current();
      closeTab(source.id);
      const n = tabs.length;
      tabAction(source, 'duplicate');
      const other = tabs.find(t => t.ws === 2);
      tabAction(other, 'duplicate');
      if (tabs.length !== n) return false;
      activate(other.id);
      tabAction(tabs[0], 'duplicate');
      return current().ws === 2 && !current().pinned && current().view.src === 'https://pinned.test/';
    }));
    console.log('PASS  duplicate loaded, sleeping and pinned tabs, mute, group and stale selection');
  });
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
