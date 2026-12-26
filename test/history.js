// node test/history.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.emulateTimezone('Europe/Berlin');
  await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');

  // Calendar days, including the two different length Sundays.
  assert.deepEqual(await page.evaluate(() => [new Date(2026,2,29,12),new Date(2026,9,25,12)].map(now => {
    const [start,end] = historyBounds('today', now);
    const [week,last] = historyBounds('week', now);
    const [yesterday,midnight] = historyBounds('yesterday', now);
    return [(end-start)/3600000, (last-week)/3600000, midnight===start, yesterday<start];
  })), [[23,167,true,true],[25,169,true,true]]);

  await page.evaluate(() => {
    const item = { title:'<img onerror=alert(1)>', url:'https://example.test/abc', at:Date.now() };
    history.push(item,{ ...item, at:item.at-1 },{ ...item, at:NaN });
    settings.keepHistory = true;
    window.calls = 0;
    window.sultan.historyKeep = () => new Promise(resolve => { calls++; window.finishWrite = resolve; });
    testEvents.onHotkey('history');
  });
  await page.waitForSelector('.history-list', { visible:true });
  const rows = () => page.$$eval('.history-list .hist', list => list.length);
  const confirm = async () => {
    await page.click('.history-list .hist .btn');
    await page.click('.history-question button:last-child');
  };
  assert.equal(await rows(),2);
  assert.equal(await page.$('.history-list img'),null);
  await confirm();
  assert(await page.$eval('.history-question button', b => b.disabled));
  await page.evaluate(() => {
    history.unshift({ ...history[0], title:'New visit', at:Date.now()+1 });
    finishWrite(true);
  });
  await page.waitForSelector('.history-question',{ hidden:true });
  assert.equal(await rows(),2);
  assert.equal(await page.evaluate(() => history[0].title),'New visit');
  await confirm();
  await page.evaluate(() => finishWrite(false));
  await page.waitForSelector('.history-question',{ hidden:true });
  assert.equal(await rows(),2);
  await page.evaluate(() => { clearTimeout(historyTimer); settings.keepHistory = false; calls = 0; });
  await confirm();
  assert.equal(await rows(),1);
  await page.evaluate(() => { mode = 'decoy'; settings.keepHistory = true; });
  await confirm();
  assert.equal(await rows(),0);
  assert.equal(await page.evaluate(() => calls),0);
  // everything from one site, and one whole day
  const left = () => page.evaluate(() => history.map(h => h.url).sort().join(' '));
  await page.evaluate(() => {
    const now = Date.now(), day = 86400000; closePanel();
    history.splice(0, history.length, ...[['https://www.shop.test/a', now], ['https://shop.test/b', now - 3 * day], ['https://myshop.test/c', now], ['https://news.test/?q=shop.test', now - 3 * day]].map(([url, at]) => ({ url, title: url, at })));
    document.getElementById('btn-history').click();
  });
  await page.waitForSelector('.history-list .hist .btn');
  const press = (part) => page.evaluate((t) => { const b = [...document.querySelectorAll('.history-question button')].find(x => !x.hidden && x.textContent.includes(t)); b?.click(); return b?.textContent || ''; }, part);
  await page.evaluate(() => [...document.querySelectorAll('.hist')].find(r => r.textContent.includes('www.shop.test/a')).querySelector('.btn').click());
  assert.match(await press('shop.test'), /shop\.test \(2\)$/);
  await page.waitForSelector('.history-question',{ hidden:true });
  assert.equal(await left(), 'https://myshop.test/c https://news.test/?q=shop.test');
  await page.evaluate(() => document.querySelectorAll('.hist-day .btn')[1].click());
  await page.click('.history-question button:last-child'); await page.waitForSelector('.history-question',{ hidden:true });
  assert.equal(await left(), 'https://myshop.test/c');
  assert.deepEqual(errors,[]);
  console.log('PASS history boundaries, duplicates, concurrent visit, failed write and memory-only deletion');
}
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
