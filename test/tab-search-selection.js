// node test/tab-search-selection.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  try {
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    const open = () => page.evaluate(() => testEvents.onHotkey('tab-search'));
    const key = name => page.keyboard.press(name);
    const input = '#tabsearch-input';
    const selected = () => page.$eval('#tabsearch-list [aria-selected=true] .ts-title', el => el.textContent);
    const target = await page.evaluate(() => {
      const first = current();
      newTab();
      first.title = 'Report One';
      current().title = 'Report Two';
      first.lastActive = 1;
      current().lastActive = 2;
      return first.id;
    });
    await open();
    await page.keyboard.type('Report');
    const firstRow = await page.$('#ts-option-0');
    await key('ArrowDown');
    assert(await firstRow.evaluate(node => node.isConnected && node.getAttribute('aria-selected') === 'false'));
    assert.equal(await page.$eval(input, el => el.getAttribute('aria-activedescendant')), 'ts-option-1');
    assert.equal(await page.$$eval('.ts-row.sel', rows => rows.length), 1);
    await firstRow.dispose();
    assert.equal(await selected(), 'Report One');
    // A background page changes its title without a new input event.
    await page.evaluate(() => { current().title = 'Dashboard'; });
    await key('Enter');
    assert.equal(await page.evaluate(() => activeId), target, 'Enter must follow the displayed selection');

    await page.focus('#url');
    await open();
    await page.keyboard.type('no-such-result-zzq');
    await key('Enter');
    assert(await page.evaluate(() => document.activeElement === tabSearchInput && !tabSearch.hidden));
    assert.equal(await page.$eval(input, el => el.getAttribute('aria-activedescendant')), null);
    await key('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'url');

    await page.click('#btn-tabsearch');
    const before = await selected();
    for (const name of ['ArrowDown','Enter','Escape']) {
      await page.$eval(input, (node, key) => node.dispatchEvent(new KeyboardEvent('keydown',
        { key, bubbles:true, cancelable:true, isComposing:true })), name);
      assert.equal(await selected(), before);
      assert(await page.evaluate(() => !tabSearch.hidden));
    }
    await key('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-tabsearch');
    // Background tabs can arrive while either search mode is open; preserve the
    // selected identity even when a newer tab sorts ahead of it in global search.
    for (const fromStrip of [true, false]) {
      await page.evaluate(fromStrip => openTabSearch(fromStrip), fromStrip);
      const result = await page.evaluate(async () => {
        const previous = tabSearchItems[tabSearchSel].t;
        const added = newTab(START_PAGE, { background: true });
        await new Promise(resolve => queueMicrotask(resolve));
        const result = {
          included: tabSearchItems.some(item => item.t === added),
          selected: tabSearchItems[tabSearchSel].t === previous,
          visible: !tabSearch.hidden && document.activeElement === tabSearchInput,
          options: tabSearchList.querySelectorAll('[role=option]').length,
        };
        closeTab(added.id);
        return result;
      });
      assert.deepEqual(result, { included: true, selected: true, visible: true, options: 3 });
      await key('Escape');
    }
    // A discarded recently closed entry must not reopen or redirect Enter.
    await page.evaluate(() => closedTabs.push({ title: 'Closed example', url: 'https://example.test/closed' }));
    await open();
    await page.keyboard.type('Closed example');
    assert.equal(await selected(), 'Closed example');
    await page.evaluate(() => closedTabs.pop());
    await key('Enter');
    assert(await page.evaluate(() => !tabSearch.hidden && tabs.length === 2 &&
      !tabSearchList.querySelector('[role=option]')));
    await key('Escape');
    if (lang === 'en-US') {
      // Exercise a long results list without launching a hundred guest pages.
      await page.evaluate(() => {
        for (let i = 0; i < 100; i++) {
          tabs.push({ id: 1000 + i, title: 'Archive ' + i, sleeping: true,
            sleepUrl: 'https://example.test/' + i, lastActive: 100 - i });
        }
      });
      await open();
      await page.keyboard.type('Archive');
      const originalRow = await page.$('#ts-option-0');
      for (let i = 0; i < 101; i++) await key('ArrowDown');
      assert.equal(await selected(), 'Archive 99');
      assert(await originalRow.evaluate(row => row.isConnected));
      assert.equal(await page.$$eval('.ts-row[aria-selected=true]', rows => rows.length), 1);
      await key('ArrowUp');
      assert.equal(await selected(), 'Archive 98');
      await originalRow.dispose();
      await key('Escape');
      assert.equal(await page.$$eval('.ts-row', rows => rows.length), 0);
    }
    assert.deepEqual(errors, []);
    console.log('PASS', lang);
  } finally { await page.close(); }
}

async function check(browser) {
  for (const lang of ['en-US', 'de', 'ar']) await run(browser, lang);
}
module.exports = check;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await check(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
