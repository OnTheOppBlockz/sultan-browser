// node test/search-integration.js <Chromium path>
// Synthetic composition events with Chromium's real form submission and Escape behavior.
// The Electron bridge, clipboard and guest navigation are simulated.
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');

const prefs = {
  searchEngine: 'custom', searchTemplate: 'https://find.test/?q=%s&view=all',
  siteSearch: [{ key: 'docs', template: 'https://docs.test/?q=%s' }],
};
const shortcut = '@docs =2+2';
const destination = 'https://docs.test/?q=%3D2%2B2';
const pasted = 'https://example.test/a+b?q=2+2&token=a%2Bb==#sum=4+0';

async function composingEnter(page, selector) {
  const fire = type => page.$eval(selector, (input, type) => {
    input.dispatchEvent(new CompositionEvent(type, { bubbles: true }));
  }, type);
  await page.focus(selector);
  await fire('compositionstart');
  await page.keyboard.press('Enter');
  await fire('compositionend');
}

async function run(browser) {
  await sample(browser, path.resolve(__dirname, '..'), session(1), async page => {
    const start = await browser.newPage();
    const requests = [];
    const errors = [];
    start.on('pageerror', err => errors.push(err.message));
    try {
      for (const p of [page, start]) {
        await p.setRequestInterception(true);
        p.on('request', request => {
          if (!/^https?:/.test(request.url())) return request.continue();
          requests.push(request.url());
          return request.abort();
        });
      }
      const local = await page.evaluate(async prefs => {
        await saveSetting(prefs);
        window.loads = [];
        current().view.loadURL = dest => loads.push(dest);
        Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => window.clip } });
        return START_PAGE;
      }, prefs);
      const expectLoads = async (...urls) => assert.deepEqual(await page.evaluate(() => loads.splice(0)), urls);
      const enter = () => page.keyboard.press('Enter');
      const type = async value => {
        await page.$eval('#url', input => { input.focus(); input.select(); });
        await page.keyboard.type(value);
        await expectLoads();
        assert.deepEqual(requests, []);
      };
      const paste = value => page.evaluate(async value => { window.clip = value; await pasteAndGo(); }, value);
      const preview = () => page.$eval('#paste-target', input =>
        [input.value, input.form.querySelector('[role=status]').textContent]);

      await type('=2+2');
      await enter();
      assert.equal(await page.$eval('#url', input => input.value), '4');
      await type(shortcut);
      assert.equal(await page.evaluate(() => suggestions[0].url), destination);
      await composingEnter(page, '#url');
      await expectLoads();
      // Some IMEs finish composition between the Enter keydown and submit.
      await page.$eval('#url', input => {
        input.dispatchEvent(new CompositionEvent('compositionstart'));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
        input.dispatchEvent(new CompositionEvent('compositionend'));
        input.form.requestSubmit();
        input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
      });
      await expectLoads();
      await page.keyboard.press('Escape');
      assert.deepEqual(await page.evaluate(() => [urlEl.value, suggestEl.hidden, document.activeElement === urlEl]),
        [shortcut, true, true]);
      await enter();
      await expectLoads(destination);

      await start.goto(local);
      await start.evaluate(() => {
        window.sent = [];
        window.addEventListener('message', e => { if (e.data?.sultanStart) sent.push(e.data); });
      });
      await start.type('form input', shortcut);
      await start.keyboard.press('Escape');
      assert.equal(await start.$eval('form input', input => input.value), shortcut);
      await composingEnter(start, 'form input');
      // Flush earlier messages before checking the absence of a submitted query.
      await start.evaluate(() => new Promise(resolve => {
        function received(e) {
          if (e.data !== 'fixture-ready') return;
          window.removeEventListener('message', received);
          resolve();
        }
        window.addEventListener('message', received);
        window.postMessage('fixture-ready', '*');
      }));
      assert.deepEqual(await start.evaluate(() => sent), []);
      await start.keyboard.press('Enter');
      await start.waitForFunction(() => sent.length, { timeout: 3000 });
      assert.deepEqual(await start.evaluate(() => sent), [{ sultanStart: 'search', value: shortcut }]);

      await paste(pasted);
      assert.deepEqual(await preview(), [pasted, 'example.test']);
      await page.$eval('#paste-target', input => {
        input.dispatchEvent(new CompositionEvent('compositionstart'));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        input.dispatchEvent(new CompositionEvent('compositionend'));
      });
      assert.deepEqual(await preview(), [pasted, 'example.test']);
      await composingEnter(page, '#paste-target');
      await expectLoads();
      await enter();
      await expectLoads(pasted);

      // Delete through the real editor, then simulate a settings update while
      // the keyboard selection is still live (e.g. another settings surface).
      await page.click('#btn-settings');
      await page.click('[data-category=tabs]');
      await page.click('#site-search > div:nth-child(2) button');
      await page.click('#site-search > .row:last-child button');
      await page.keyboard.press('Escape');
      assert.deepEqual(await page.evaluate(() => [settings.siteSearch, engine().name]), [[], 'find.test']);
      await page.evaluate(prefs => testEvents.onSettings({ ...settings, ...prefs }), prefs);
      await type(shortcut);
      await page.evaluate(() => testEvents.onSettings({ ...settings, siteSearch: [] }));
      await enter();
      await expectLoads();

      await type('draft');
      await page.evaluate(() => testEvents.onSettings({ ...settings, searchTemplate: null }));
      assert.deepEqual(await page.evaluate(() => [engine().name, suggestions[0]?.detail]), ['Google', 'Google']);
      await enter();
      await expectLoads('https://www.google.com/search?q=draft');

      // Never send clipboard text to a destination different from the one shown.
      await paste('new query');
      assert.deepEqual(await preview(), ['new query', 'www.google.com']);
      await page.evaluate(prefs => testEvents.onSettings({ ...settings, ...prefs }), prefs);
      await enter();
      await expectLoads();
      assert.deepEqual(await preview(), ['new query', 'find.test']);
      await enter();
      await expectLoads('https://find.test/?q=new%20query&view=all');
      assert.deepEqual(requests, []);
      assert.deepEqual(errors, []);
    } finally { await start.close(); }
  });
  console.log('PASS  shortcuts vs math, URL paste, IME, Escape, engine removal, destination confirmation and zero HTTP(S) requests');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
