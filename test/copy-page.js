// node test/copy-page.js <Chromium path> — synthetic guests and clipboard only.
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
const { CODES, makeTranslator } = require('../i18n-core');
const root = path.resolve(__dirname, '..');
const label = 'Copy title and URL';

async function run(browser) {
  for (const lang of CODES) {
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    if (!lang.startsWith('en-')) assert(dict[label], lang);
    assert(makeTranslator(dict)(label).trim());
  }
  await sample(browser, root, session(1), async page => {
    const requests = [];
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    const address = 'https://example.test/x(y)?a=1&b=2#z';
    await page.evaluate(address => {
      const view = current().view;
      view.src = address;
      view.getTitle = () => '  [日本語]  (café)\n🌊 *a*  ';
      urlEl.value = 'private unfinished search';
      window.writes = [];
      Object.defineProperty(navigator, 'clipboard', { value: {
        writeText: async text => { writes.push(text); }
      } });
    }, address);

    await page.click('#crest');
    assert.deepEqual(await page.evaluate(() => writes), []);
    await page.evaluate(label => [...gxMenu.querySelectorAll('button')].find(b => b.textContent === label).click(), label);
    assert.deepEqual(await page.evaluate(() => writes), ['[日本語] (café) 🌊 *a*\n' + address]);

    await page.evaluate(() => testEvents.onHotkey('palette'));
    await page.waitForSelector('.palette input');
    await page.type('.palette input', 'Markdown');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => writes[1]),
      '[\\[日本語\\] \\(café\\) 🌊 \\*a\\*](https://example.test/x\\(y\\)?a=1\\&b=2#z)');

    const result = await page.evaluate(async () => {
      const view = current().view;
      view.src = 'https://example.test/';
      view.getTitle = () => ' ';
      await copyPage(false);
      await copyPage(true);
      for (const url of [START_PAGE, 'about:blank', 'sultan-video://local/1', 'data:text/plain,x',
        'file:///local', 'https://user:pass@example.test/', 'invalid']) {
        view.src = url;
        await copyPage(false);
        await copyPage(true);
      }
      view.src = 'https://example.test/';
      bossOn = true;
      await copyPage(false);
      bossOn = false;
      navigator.clipboard.writeText = async () => { throw Error('denied'); };
      await copyPage(false);
      return [writes.slice(2), toastEl.textContent];
    });
    assert.deepEqual(result, [['https://example.test/', '[https://example.test/](https://example.test/)'], 'Copy failed']);
    assert.deepEqual(requests, []);
  });
  console.log('PASS  copy menu, palette, 55 locales, Markdown, URL fallback, restricted pages, clipboard denial and no web requests');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
