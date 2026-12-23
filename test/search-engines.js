// node test/search-engines.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const search = require('../search-engines');
const template = 'https://find.test/search?lang=de&q=%s&limit=10';
const query = '  café & 2+3/#?  ';
const wanted = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  brave: 'https://search.brave.com/search?q=',
  bing: 'https://www.bing.com/search?q=',
  startpage: 'https://www.startpage.com/do/search?query=',
  ecosia: 'https://www.ecosia.org/search?q=',
  custom: 'https://find.test/search?lang=de&q=',
};
for (const bad of [false, null, {}, 'https://x.test/?q=', 'file:///test?q=%s', 'http://x.test/?q=%s',
  'https://%s.example.test/', 'https://x.test/?%s=1', 'https://x.test/?q=%s#frag', 'https://x.test/?q=%s%s',
  'https://user:pass@x.test/?q=%s', 'https://x.test/?q=%s\n', 'https://x.test/?q=%s' + 'x'.repeat(2048)]) {
  assert.equal(search.custom(bad), null);
  assert.deepEqual(search.preferences({ searchEngine: 'custom', searchTemplate: bad }), {});
}
assert.equal(search.selected({ searchEngine: 'constructor' }), search.engines.google);
assert(require('../package.json').build.files.includes('search-engines.js'));

async function run(browser) {
  await sample(browser, path.resolve(__dirname, '..'), session(1), async page => {
    const start = await browser.newPage();
    const requests = [];
    for (const p of [page, start]) {
      await p.setRequestInterception(true);
      p.on('request', r => {
        if (!/^https?:/.test(r.url())) return r.continue();
        requests.push(r.url());
        return r.abort();
      });
    }
    try {
      await page.bringToFront(); console.log('SEARCH shell foreground',await page.evaluate(()=>[document.visibilityState,document.hasFocus()]));
      await page.click('#btn-settings');
      await page.click('[data-category=tabs]');
      await page.select('#search-engine', 'custom');
      await page.waitForSelector('#search-template', { visible: true });
      await page.type('#search-template', 'http://bad.test/?q=%s');
      assert(await page.evaluate(() => document.querySelector('#search-template').closest('.row').querySelector('button').disabled));
      await page.$eval('#search-template', input => { input.select(); });
      await page.type('#search-template', template);
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => settings.searchEngine === 'custom');
      assert.equal(await page.evaluate(() => settings.searchTemplate), template);
      await page.keyboard.press('Escape');
      for (const [key, prefix] of Object.entries(wanted)) {
        const expected = prefix + encodeURIComponent(query.trim()) + (key === 'custom' ? '&limit=10' : '');
        const local = await page.evaluate(key => {
          settings.searchEngine = key;
          refreshStartPage();
          current().view.src = START_PAGE;
          window.loads = [];
          current().view.loadURL = dest => loads.push(dest);
          return START_PAGE;
        }, key);
        assert(!decodeURIComponent(local).includes('/search?'));
        await start.goto('about:blank'); // a fragment-only change would reuse the previous form
        await start.goto(local);
        await start.evaluate(() => {
          window.sent = [];
          window.addEventListener('message', e => { if (e.data.sultanStart) sent.push(e.data); });
        });
        await start.bringToFront(); console.log('SEARCH start foreground',key,await start.evaluate(()=>[document.visibilityState,document.hasFocus()]));
        await start.type('form input', query);
        assert.deepEqual(await start.evaluate(() => sent), []);
        await start.keyboard.press('Enter');
        await start.waitForFunction(() => sent.length);
        const sent = await start.evaluate(() => sent);
        assert.deepEqual(sent, [{ sultanStart: 'search', value: query.trim() }]);
        await page.bringToFront(); console.log('SEARCH shell foreground',key,await page.evaluate(()=>[document.visibilityState,document.hasFocus()]));
        await page.focus('#url');
        await page.keyboard.down('Control');
        await page.keyboard.press('a');
        await page.keyboard.up('Control');
        await page.keyboard.type(query);
        assert.deepEqual(await page.evaluate(() => loads), []);
        await page.keyboard.press('Enter');
        const result = await page.evaluate(async action => {
          const message = { channel: 'start-action', args: [action.sultanStart, action.value] };
          await handleGuestMessage(current().view, message);
          current().view.src = 'https://unrelated.test/';
          await handleGuestMessage(current().view, message);
          return loads;
        }, sent[0]);
        assert.deepEqual(result, [expected, expected], key);
      }
      assert.deepEqual(requests, []);
    } finally { await start.close(); }
  });
  console.log('PASS  six built-ins and custom template, actual start form, bar, guards, escaped queries and no typing requests');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
