// node test/background-open.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { session, sample } = require('./performance');
const root = path.resolve(__dirname, '..');
const saved = { title: 'Quasar Marker', url: 'https://saved.test/item' };
const later = { title: 'Later', url: 'https://later.test/show' };
const visit = { title: 'Orion Visit', url: 'https://history.test/page' };
async function modifiedClicks(page, selector, verify) {
  await page.waitForSelector(selector, { visible: true });
  await page.keyboard.down('Control');
  try { await page.click(selector); } finally { await page.keyboard.up('Control'); }
  await verify();
  await page.click(selector, { button: 'middle' });
  await verify();
}

async function checkShell(browser, count) {
  await sample(browser, root, session(count), async page => {
    await page.evaluate(({ saved, later, visit }) => {
      settings.bookmarksBar = true;
      favorites = [saved];
      watchLater = [{ ...later, added: Date.now() }];
      history.unshift({ ...visit, at: Date.now() });
      refreshStartPage();
      window.original = current();
      window.originalUrl = current().view.src;
    }, { saved, later, visit });
    const verify = async item => {
      const state = await page.evaluate(() => {
        const t = tabs.find(tab => tab.id === nextId - 1);
        const result = [tabs.length, current() === window.original, current().view.src === window.originalUrl,
          t.view?.src, t.openedBy === current().id, t.view?.testMuted, t.view?.classList.contains('active'),
          t.tab.querySelector('.tab-select').getAttribute('aria-pressed'), tabs.filter(tab => tab.sleeping).length];
        // Restore the original tab count for the next individual gesture.
        if (t.openedBy === window.original.id) closeTab(t.id);
        return result;
      });
      assert.deepEqual(state, [count + 1, true, true, item.url, true, true, false, 'false', count - 1]);
    };
    await page.click('.bm-strip button', { button: 'right' });
    assert.equal(await page.evaluate(() => tabs.length), count);
    for (const item of [saved, visit, later]) {
      await page.evaluate(title => {
        urlEl.focus();
        urlEl.value = title;
        urlEl.dispatchEvent(new Event('input'));
      }, item.title);
      await modifiedClicks(page, '#sg-option-1', () => verify(item));
      assert(await page.evaluate(() => document.activeElement === urlEl && !suggestEl.hidden));
      await page.keyboard.press('Escape');
    }
    await modifiedClicks(page, '.bm-strip button', () => verify(saved));
    await page.click('#bookmark-bar .bm-home');
    await modifiedClicks(page, '.bm-items .open', () => verify(saved));
    await page.keyboard.press('Escape');
    await page.click('#btn-history');
    await modifiedClicks(page, '.hist .open', () => verify(visit));
    await page.keyboard.press('Escape');
    await page.click('#btn-later');
    await modifiedClicks(page, '#drawer-body .fav .open', () => verify(later));
    await page.keyboard.press('Escape');
    await page.evaluate(() => testEvents.onHotkey('palette'));
    await page.waitForSelector('.palette input');
    for (const item of [saved, visit]) {
      await page.$eval('.palette input', (input, value) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      }, item.title);
      await modifiedClicks(page, '.palette #cmd-0', () => verify(item));
      assert(await page.evaluate(() => document.activeElement.matches('.palette input')));
    }
    await page.keyboard.press('Escape');
    const before = await page.evaluate(async () => {
      const view = current().view;
      const act = url => handleGuestMessage(view, { channel: 'start-action', args: ['background', url] });
      await act(favorites[0].url);
      view.src = START_PAGE;
      await act('https://unlisted.test/');
      openSavedBackground('file:///example');
      openSavedBackground('invalid');
      openSavedBackground('https://user:pass@example.test/');
      const other = document.createElement('webview');
      other.src = START_PAGE;
      await handleGuestMessage(other, { channel: 'start-action', args: ['background', favorites[0].url] });
      const n = tabs.length;
      await act(favorites[0].url);
      await act(watchLater[0].url);
      return [n, tabs.length, current() === window.original];
    });
    assert.deepEqual(before, [count, count + 2, true]);
    await page.click('.bm-strip button');
    assert(await page.evaluate(() => current() === window.original && current().view.src === favorites[0].url));
  });
}

async function run(browser) {
  for (const count of [1, 10, 30]) await checkShell(browser, count);
  const start = await browser.newPage();
  start.setDefaultTimeout(5000);
  try {
    const data = { d: [saved], l: [later], w: 'none' };
    const url = pathToFileURL(path.join(root, 'start.html')).href + '#' + encodeURIComponent(JSON.stringify(data));
    await start.goto(url);
    await start.evaluate(() => {
      window.actions = [];
      window.addEventListener('message', e => actions.push(e.data));
    });
    for (const [selector,item] of [['a.tile',saved], ['#later a',later]]) {
      await modifiedClicks(start, selector, async () => {
        await start.waitForFunction(() => actions.length > 0);
        assert.deepEqual(await start.evaluate(() => actions.splice(0)), [{ sultanStart: 'background', value: item.url }]);
        assert.equal(start.url(), url);
      });
    }
  } finally { await start.close(); }
  console.log('PASS  Ctrl+click and middle-click at 1/10/30 simulated tabs, mute, focus, ordinary click and local start links');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
