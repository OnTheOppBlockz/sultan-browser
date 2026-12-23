// node test/local-ranking.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
async function run(browser) {
  for (const keep of [true, false]) await sample(browser, path.resolve(__dirname, '..'), session(10), async page => {
    const requests = [];
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    await page.evaluate(keep => {
      settings.keepHistory = keep;
      favorites = [
        { title: 'Recent Nebula', url: 'https://other.test/abc' },
        { title: 'Nebula files', url: 'https://saved.test' },
        { title: 'Nebula notes', url: 'https://saved.test/page' },
        { title: 'Nebula', type: 'folder' },
        { title: 'Nebula', url: 'https://x:y@private.test' },
      ];
      watchLater = [{ title: 'Nebula video', url: 'https://saved.test:443/' }];
      history.splice(0, history.length,
        { title: 'Nebula', url: 'https://history.test/' },
        { title: 'Nebula duplicate', url: 'https://SAVED.test/' });
      window.initial = JSON.stringify([favorites, history, watchLater]);
      window.loads = [];
      current().view.loadURL = url => loads.push(url);
      urlEl.focus();
    }, keep);
    const rows = () => page.evaluate(() => suggestions.slice(1).map(s => [s.kind, s.url]));
    const expected = [['fav', 'https://saved.test/'], ['fav', 'https://saved.test/page'], ['fav', 'https://other.test/abc']];
    if (keep) expected.unshift(['hist', 'https://history.test/']);
    await page.keyboard.type('nebula');
    assert.deepEqual(await rows(), expected);
    await page.keyboard.press('ArrowDown');
    if (keep) await page.keyboard.press('ArrowDown');
    await page.keyboard.down('Shift');
    await page.keyboard.press('Delete');
    await page.keyboard.up('Shift');
    const filtered = expected.filter(([, url]) => url !== 'https://saved.test/');
    assert.deepEqual(await rows(), filtered);
    assert(await page.evaluate(() => document.getElementById(urlEl.getAttribute('aria-activedescendant')).ariaSelected === 'true'));
    await page.keyboard.press('Escape');
    assert(await page.evaluate(() => suggestEl.hidden && !urlEl.hasAttribute('aria-activedescendant')));
    await page.evaluate(() => urlEl.dispatchEvent(new Event('input')));
    assert.deepEqual(await rows(), filtered);
    assert(await page.evaluate(() => initial === JSON.stringify([favorites, history, watchLater]) && !loads.length));
    assert.deepEqual(requests, []);
    const more = await page.evaluate(() => {
      favorites = Array.from({ length: 60 }, (_, i) => ({ title: 'Item ' + i, url: 'https://example.test/' + i }));
      return [buildSuggestions('item').length, buildSuggestions('example.test/1')[1].kind,
        buildSuggestions('example.test/1').filter(x => x.url === 'https://example.test/1').length,
        tabs.filter(t => t.sleeping).length];
    });
    assert.deepEqual(more, [8, 'fav', 1, 9]);
    // A matching saved title must not take over a shortcut, even when the
    // shortcut is incomplete or invalid. No automatic fallback to web search.
    const conflicts = await page.evaluate(() => {
      settings.siteSearch = [{ key: 'wiki', template: 'https://docs.test/?q=%s' }];
      favorites = [{ title: '@wiki moon', url: 'https://other.test/' }];
      history.unshift({ title: '@missing moon', url: 'https://old.test/' });
      return ['@wiki', '@missing moon', '@wiki moon', '@ＷＩＫＩ moon'].map(text =>
        buildSuggestions(text).map(row => [row.kind, row.url]));
    });
    const docs = [['search', 'https://docs.test/?q=moon']];
    assert.deepEqual(conflicts, [[], [], docs, docs]);
    // Display text may come from keyboards or pages with different Unicode forms.
    const unicode = await page.evaluate(() => {
      favorites = [
        { title: 'Find Café', url: 'https://contains.test/' },
        { title: 'Café radar', url: 'https://prefix.test/' },
        { title: 'Cafe\u0301', url: 'https://exact.test/' },
      ];
      return ['CAFÉ', 'Cafe\u0301'].map(text => buildSuggestions(text).map(row => row.url));
    });
    for (const [i, query] of ['CAFÉ', 'Cafe\u0301'].entries()) {
      assert.deepEqual(unicode[i], ['https://www.google.com/search?q=' + encodeURIComponent(query),
        'https://exact.test/', 'https://prefix.test/', 'https://contains.test/']);
    }
    assert.deepEqual(requests, []);
  });
  console.log('PASS  stable ordering, normalized duplicates, Shift+Delete, history on/off, sleeping tabs and zero typing requests');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
