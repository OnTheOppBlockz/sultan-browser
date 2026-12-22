// node test/paste-go.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');
async function run(browser) {
  await sample(browser, path.resolve(__dirname, '..'), session(1), async page => {
    const requests = [];
    page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
    await page.evaluate(() => {
      window.reads = 0;
      window.loads = [];
      current().view.loadURL = url => loads.push(url);
      Object.defineProperty(navigator, 'clipboard', { value: {
        readText: async () => { reads++; return '  example.test/hello  '; }
      } });
    });
    await page.type('#url', 'unfinished');
    await page.keyboard.press('Escape');
    await page.click('#crest');
    assert.equal(await page.evaluate(() => reads), 0);
    await page.evaluate(() => [...gxMenu.querySelectorAll('button')].find(b => b.textContent.startsWith('Paste')).click());
    const state = () => page.evaluate(() => {
      const field = document.getElementById('paste-target');
      const button = field.form.querySelector('[type=submit]');
      return [reads, field.value, button.textContent, button.disabled, loads.length];
    });
    assert.deepEqual(await state(), [1, 'example.test/hello', 'Open', false, 0]);
    assert.equal(await page.$eval('#paste-target', input => input.form.querySelector('[role=status]').textContent), 'example.test');
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.evaluate(() => loads), ['https://example.test/hello']);
    await page.evaluate(() => {
      navigator.clipboard.readText = async () => { reads++; return ' \n  '; };
      testEvents.onHotkey('palette');
    });
    await page.waitForSelector('.palette input');
    await page.type('.palette input', 'Paste');
    assert.equal(await page.evaluate(() => reads), 1);
    await page.keyboard.press('Enter');
    assert.deepEqual(await state(), [2, '', 'Open', true, 1]);
    const edit = text => page.$eval('#paste-target', (field, text) => {
      field.value = text;
      field.dispatchEvent(new Event('input'));
    }, text);
    for (const bad of ['   ', 'javascript:alert(1)', 'file:///local', 'https://a:b@example.test', 'data:text/plain,x']) {
      await edit(bad);
      assert((await state())[3]);
    }
    await edit('https://www.google.com/search?q=already');
    assert.equal((await state())[2], 'Open');
    await edit('  café & tea  ');
    assert.deepEqual(await state(), [2, '  café & tea  ', 'Search the web', false, 1]);
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => loads.at(-1)), 'https://www.google.com/search?q=caf%C3%A9%20%26%20tea');
    const pending = await page.evaluate(async () => {
      navigator.clipboard.readText = () => new Promise(resolve => { window.complete = resolve; });
      const done = pasteAndGo();
      closeModal();
      complete('discard me');
      await done;
      navigator.clipboard.readText = async () => { throw Error('denied'); };
      await pasteAndGo();
      return [document.querySelector('#paste-target').value, loads.length, pasteTarget('localhost:8080').href];
    });
    assert.deepEqual(pending, ['', 2, 'http://localhost:8080/']);
    await page.keyboard.press('Escape');
    assert.deepEqual(requests, []);
  });
  console.log('PASS  deliberate clipboard read, confirmation, empty and restricted inputs, cancel, denied read and no web requests');
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
