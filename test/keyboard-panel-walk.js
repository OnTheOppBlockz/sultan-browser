'use strict';
// Real Chromium, stand-in Electron guests. Run with
// node test/keyboard-panel-walk.js /path/to/chromium
// Use only synthetic local data; no navigation to external sites.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');
const index = pathToFileURL(path.resolve(__dirname, '../index.html')).href;

async function run(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  async function key(name) {
    if (name !== 'Shift+Tab') return page.keyboard.press(name);
    await page.keyboard.down('Shift');
    try { await page.keyboard.press('Tab'); }
    finally { await page.keyboard.up('Shift'); }
  }
  const focused = selector => page.evaluate(s => document.activeElement.matches(s), selector);
  async function tabTo(selector, limit = 160) {
    for (let i=0; i<limit; i++) {
      if (await focused(selector)) return;
      await key('Tab');
    }
    assert.fail(`${lang}: keyboard cannot reach ${selector}`);
  }
  async function open(opener, target) {
    await tabTo(opener);
    await key('Enter');
    await page.waitForSelector(target, {visible:true});
  }
  async function escapeTo(opener, panel) {
    await key('Escape');
    await page.waitForSelector(panel, {hidden:true});
    assert(await focused(opener), `${lang}: Escape did not return focus to ${opener}`);
  }
  try {
    await page.setViewport({width:860,height:520});
    await page.setOfflineMode(true);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    await page.goto(index);
    await page.waitForSelector('.tab-select');
    await page.evaluate(() => {
      const first = current();
      newTab();
      first.title = 'Fixture alpha'; current().title = 'Fixture beta';
      settings.bookmarksBar = true;
      favorites = [{title:'Fixture saved',url:'https://example.test/saved'}];
      history.push({title:'Fixture visit',url:'https://example.test/visit',at:Date.now()});
      window.sultan.downloadLocation = async () => ({folder:'',ask:true});
      testEvents.onDownload({id:42,name:'Fixture.zip',received:5,total:10,state:'progressing',started:Date.now()});
      refreshStartPage();
    });
    // Browser shell opener reached by Tab (no mouse or programmatic focus).
    await open('#btn-tabsearch','#tabsearch-input');
    assert(await focused('#tabsearch-input'));
    await page.keyboard.type('Fixture');
    assert.equal(await page.$$eval('#tabsearch-list [role=option]', rows => rows.length), 2);
    await key('ArrowDown');
    assert.equal(await page.$eval('#tabsearch-input', input => input.getAttribute('aria-activedescendant')), 'ts-option-1');
    await escapeTo('#btn-tabsearch','#tabsearch');

    await tabTo('#bookmark-bar .bm-strip button');
    await page.evaluate(() => {
      favorites = [{title:'New favorite',url:'https://example.test/new'},
        {title:'Renamed saved',url:'https://example.test/saved'}];
      refreshStartPage();
    });
    assert(await focused('#bookmark-bar button[title="https://example.test/saved"]'), 'bar redraw must retain the saved URL');

    await open('#btn-favs','.bm-manager');
    await tabTo('.bm-manager > .bm-actions button:nth-child(2)');
    await key('Enter');
    assert(await focused('.bm-editor input'));
    await page.keyboard.type('Unsaved folder');
    await key('Escape');
    assert(await focused('.bm-manager > .bm-actions button:nth-child(2)'));
    await tabTo('.bm-items .fav .open');
    await escapeTo('#btn-favs','#drawer');

    await open('#btn-history','.history-controls input');
    await tabTo('.history-controls button');
    await key('Enter');
    assert(await focused('.history-question button:first-of-type'));
    await key('Tab');
    assert(await focused('.history-question button:last-of-type'));
    await key('Tab');
    assert(await focused('.history-question button:first-of-type'));
    await key('Shift+Tab');
    assert(await focused('.history-question button:last-of-type'));
    await key('Escape');
    assert(await focused('.history-controls button'));
    await escapeTo('#btn-history','#drawer');

    await open('#btn-downloads','.download-list .dl');
    await tabTo('.download-list .dl [data-action=pause]');
    await page.evaluate(() => testEvents.onDownload({id:42,name:'Fixture.zip',received:6,total:10,state:'progressing'}));
    await page.waitForFunction(() => document.querySelector('.download-list [aria-valuenow="60"]'));
    assert(await focused('.download-list .dl [data-action=pause]'));
    await escapeTo('#btn-downloads','#drawer');

    await open('#btn-settings','.settings-filter');
    assert(await focused('.settings-filter'));
    await tabTo('#modal-close');
    await key('Shift+Tab');
    assert(await focused('#modal *'), 'reverse Tab must remain inside modal');
    await key('Tab');
    assert(await focused('#modal-close'), 'Tab must wrap to modal close');
    await escapeTo('#btn-settings','#modal');
    assert.deepEqual(errors, []);
    console.log('PASS keyboard panel walk', lang);
  } finally { await page.close(); }
}
(async () => {
  const executablePath = process.argv[2] || process.env.CHROME_PATH;
  if (!executablePath) throw Error('Provide Chrome or Chromium executable path.');
  const browser = await puppeteer.launch({executablePath,headless:true,pipe:true});
  try { for (const lang of ['en-US','de','ar']) await run(browser,lang); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
