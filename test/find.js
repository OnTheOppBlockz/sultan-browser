// node test/find.js <Chromium path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES, makeTranslator } = require('../i18n-core');
const { searchGuest } = require('../find-page');

async function matching(browser) {
  const guest = await browser.newPage();
  await guest.setContent('<p>Cat cat catfish c<b>at</b> 猫</p><p hidden>cat</p><p>café CAFÉ + [a]</p>');
  const realm = guest.mainFrame().isolatedRealm();
  const wc = {
    mainFrame: guest.mainFrame(), getURL: () => guest.url(), isDestroyed: () => false,
    insertCSS: css => guest.addStyleTag({ content:css }), removeInsertedCSS: style => style.evaluate(s => s.remove()),
    executeJavaScriptInIsolatedWorld: (_, [{code}]) => realm.evaluate(code),
  };
  const search = (query, opts) => searchGuest(wc, { query, all:true, whole:true, ...opts });
  assert.equal((await search('cat')).matches,3);
  assert.equal(await realm.evaluate(() => CSS.highlights.get('sultan-results').size),3);
  assert.equal((await search('cat',{step:-1})).activeMatchOrdinal,3);
  assert.equal((await search('cat',{step:1})).activeMatchOrdinal,1);
  assert.equal((await search('cat',{matchCase:true})).matches,2);
  assert.equal((await search('cat',{whole:false,all:false})).matches,4);
  assert.equal(await realm.evaluate(() => CSS.highlights.size),1);
  assert.equal((await search('café')).matches,2);
  assert.equal((await search('[a]')).matches,1);
  assert.equal((await search('nope')).matches,0);
  await search('');
  assert.equal(await realm.evaluate(() => CSS.highlights.size),0);
  await guest.close();
}

async function run(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
  const T = makeTranslator(dict);
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4000);
  await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  await page.evaluate(() => {
    const view = current().view;
    view.getURL = () => 'https://example.org/';
    view.findInPage = (_, options) => { window.last = options; return ++window.request; };
    window.request = 0;
    view.stopFindInPage = () => { window.stopped = true; };
    view.focus = () => { window.returned = true; };
    window.sultan.findRanges = async (_, options) => {
      window.options = options;
      return { matches: 12, activeMatchOrdinal: 3 };
    };
    testEvents.onHotkey('find');
  });
  await page.waitForSelector('#find-input', { visible:true });
  const click = id => page.click('#find-' + id);
  const count = () => page.$eval('#find-count', node => node.textContent);
  assert.equal(await page.$eval('#find-word', b => b.ariaLabel), T('Whole words'));
  await page.type('#find-input','cat');
  await click('case');
  assert(await page.evaluate(() => last.matchCase && last.findNext));
  await page.keyboard.down('Shift');
  await page.keyboard.press('Enter');
  await page.keyboard.up('Shift');
  assert(await page.evaluate(() => !last.forward && !last.findNext));
  await page.evaluate(() => {
    pageFind.result(current(), { finalUpdate:true, requestId: request, matches:5, activeMatchOrdinal:2 });
    pageFind.result(current(), { finalUpdate:true, requestId: request-1, matches:0 });
  });
  assert.equal(await count(), '2 / 5');
  await click('word');
  assert(await page.evaluate(() => stopped && options.whole && options.all));
  assert.equal(await count(), '3 / 12');
  await click('all');
  await page.keyboard.press('Enter');
  assert(await page.evaluate(() => !options.all && options.step === 1));
  await page.keyboard.press('Escape');
  assert(await page.evaluate(() => returned && document.querySelector('#findbar').hidden && options.query === ''));
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS', lang);
}
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true });
  try {
    await matching(browser);
    for (const lang of process.argv.includes('--all-languages') ? CODES : ['en-US','de','ar']) await run(browser,lang);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
