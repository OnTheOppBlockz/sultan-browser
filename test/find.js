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
  await guest.setContent('<iframe srcdoc="cat"></iframe><input value="cat"><textarea>cat</textarea><select><option>cat</option></select><button>cat</button><div id="host"></div><p dir="rtl">أهلا بالعالم أهلا</p><p>Cat cat catfish c<b>at</b> 猫</p><p hidden>cat</p><p>café CAFÉ + [a]</p>');
  await guest.evaluate(() => document.querySelector('#host').attachShadow({ mode:'open' }).textContent = 'cat');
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
  // A new query can be stepped before its debounced initial search.
  assert.equal((await search('café',{step:1})).activeMatchOrdinal,1);
  assert.equal((await search('café',{step:1})).activeMatchOrdinal,2);
  assert.equal((await search('cat',{step:-1})).activeMatchOrdinal,3);
  assert.equal((await search('café',{step:-1})).activeMatchOrdinal,2);
  await search('cat');
  assert.equal((await search('cat',{matchCase:true,step:1})).activeMatchOrdinal,1);
  assert.equal((await search('cat',{matchCase:true})).matches,2);
  assert.equal((await search('cat',{whole:false,all:false})).matches,4);
  assert.equal(await realm.evaluate(() => CSS.highlights.size),1);
  assert.equal((await search('café')).matches,2);
  assert.equal((await search('[a]')).matches,1);
  assert.equal((await search('nope')).matches,0);
  for (const all of [true,false]) {
    assert.equal((await search('أهلا',{ all })).matches,2);
    assert.deepEqual(await realm.evaluate(() => {
      const range = [...CSS.highlights.get('sultan-current')][0];
      return [range.toString(), range.startOffset, range.startContainer.parentElement.dir];
    }),['أهلا',0,'rtl']);
  }
  // Same-document navigation must not accumulate style registrations.
  const highlightStyles = () => guest.evaluate(() => [...document.querySelectorAll('style')]
    .filter(style => style.textContent.includes('::highlight(sultan-current)')).length);
  for (const hash of ['find-one', 'find-two']) {
    await guest.evaluate(hash => { location.hash = hash; }, hash);
    await guest.waitForFunction(hash => location.hash === '#' + hash, {}, hash);
    assert.equal((await search('cat')).matches,3);
    assert.equal(await highlightStyles(),1);
  }
  await search('');
  assert.equal(await highlightStyles(),0);
  const execute = wc.executeJavaScriptInIsolatedWorld;
  wc.executeJavaScriptInIsolatedWorld = async (...args) => {
    const data = await execute(...args);
    wc.executeJavaScriptInIsolatedWorld = execute;
    await guest.evaluate(() => document.querySelector('p[dir]').firstChild.data = 'نص');
    return data;
  };
  assert.equal(await search('أهلا'),null);
  assert.equal(await realm.evaluate(() => CSS.highlights.size),0);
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
    document.activeElement.blur();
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
  if (lang === 'en-US') {
    const open = async () => {
      await page.evaluate(() => testEvents.onHotkey('find'));
      await page.waitForSelector('#find-input',{visible:true});
    };
    for (const selector of ['#url','.tab-select']) {
      await page.focus(selector);
      await open();
      await page.keyboard.press('Escape');
      assert(await page.evaluate(sel => document.activeElement.matches(sel), selector),selector);
    }
    await page.evaluate(() => {
      const frame = document.body.appendChild(document.createElement('iframe'));
      const input = frame.contentDocument.body.appendChild(document.createElement('input'));
      input.focus();
    });
    await open();
    await page.keyboard.press('Escape');
    assert(await page.evaluate(() => document.activeElement.contentDocument?.activeElement.matches('input')));
    await page.evaluate(() => {
      window.sultan.findRanges = (_,opts) => !opts.query ? Promise.resolve() :
        new Promise(resolve => { window.complete = () => resolve({ matches:91,activeMatchOrdinal:1 }); });
    });
    await open();
    await page.evaluate(async () => {
      current().view.dispatchEvent(Object.assign(new Event('did-start-navigation'),{ isMainFrame:true }));
      complete();
      await Promise.resolve();
    });
    assert.equal(await count(),'');
    assert(await page.$eval('#findbar',bar => bar.hidden));
    await page.evaluate(() => { current().view.getURL = () => 'file:///protected'; });
    await open();
    await page.waitForFunction(text => document.querySelector('#find-count').textContent === text,{},T('Not available.'));
    assert(await page.$eval('#find-word',b => b.disabled));
    await page.keyboard.press('Escape');
  }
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
