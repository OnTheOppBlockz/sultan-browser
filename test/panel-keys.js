// node test/panel-keys.js <Chrome executable>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, languages = ['en-US', 'ar', 'he']) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setOfflineMode(true);
    await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
    await page.evaluateOnNewDocument(() => { window.sultan.loginsList = async () => []; });
    await page.setViewport({ width: 860, height: 520 });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('.tab-select');
    const key = name => page.keyboard.press(name);
    const focused = selector => page.evaluate(s => document.activeElement.matches(s), selector);
    for (const name of ['control', 'favs', 'later', 'videos', 'logins', 'downloads', 'history', 'quick', 'tabsearch', 'settings']) {
      const opener = '#btn-' + name;
      const panel = ({ quick: '#quick', tabsearch: '#tabsearch', settings: '#modal' })[name] || '#drawer';
      await page.focus(opener);
      await key('Enter');
      await page.waitForSelector(panel, { visible: true, timeout: 5000 });
      assert(await focused(panel + ' *'), 'entry focus: ' + name);
      if (panel === '#modal') {
        await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
          { key: 'Escape', isComposing: true, bubbles: true })));
        assert(await focused('.settings-filter'), 'IME cancellation must keep settings open');
        await key('Tab');
        await key('End');
        await key('Home');
        assert(await focused('.settings-nav [aria-current]'));
      }
      await key('Escape');
      assert(await focused(opener), 'return focus: ' + name);
    }
    const events = await page.evaluate(async () => {
      const status = document.querySelector('#tab-status');
      const heard = [];
      new MutationObserver(records => records.forEach(() => heard.push(status.textContent)))
        .observe(status, { childList: true });
      const first = current();
      const second = newTab();
      await new Promise(resolve => setTimeout(resolve, 0));
      activate(first.id);
      await new Promise(resolve => setTimeout(resolve, 0));
      activate(first.id);
      await new Promise(resolve => setTimeout(resolve, 0));
      closeTab(first.id);
      await new Promise(resolve => setTimeout(resolve, 0));
      closeTab(second.id);
      await new Promise(resolve => setTimeout(resolve, 0));
      return { heard, actions: ['New tab', 'Switch to tab', 'Close tab', 'Close tab'].map(s => T(s)) };
    });
    assert.equal(events.heard.length, 4);
    events.heard.forEach((value, i) => assert(value.startsWith(events.actions[i]) && !value.includes('://'), value));
    assert.deepEqual(errors, []);
    await page.close();
    console.log('PASS keyboard', lang);
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
