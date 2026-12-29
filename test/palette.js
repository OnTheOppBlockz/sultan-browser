// node test/palette.js <Chromium path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES, makeTranslator } = require('../i18n-core');

const main = require('./source')('main.js');
const hotkeyFor = require('node:vm').runInNewContext(main.slice(main.indexOf('function hotkeyFor('),
  main.indexOf('function hotkeyHandler(')) + '\nhotkeyFor');
const shortcut = hotkeyFor({ type:'keyDown', key:'K', control:true });
assert.equal(shortcut,'palette');
assert.equal(hotkeyFor({ type:'keyDown', key:'S', control:true, shift:true }),'snapshot');

async function run(browser, lang) {
  const page = await browser.newPage();
  const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
  const T = makeTranslator(dict);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4000);
  await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  const open = async () => {
    await page.evaluate(name => testEvents.onHotkey(name),shortcut);
    await page.waitForSelector('.palette input');
  };
  const search = text => page.$eval('.palette input', (input, value) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }, text);
  const key = name => page.keyboard.press(name);
  const active = () => page.$eval('.palette input', input => {
    const row = document.getElementById(input.getAttribute('aria-activedescendant'));
    return row && [row.firstChild.textContent,row.lastChild.textContent];
  });
  await page.evaluate(() => {
    favorites.push({ title:'Quasar Marker', url:'https://example.org/bookmark' });
    history.unshift({ title:'Orion Visit', url:'https://example.org/recent', at:Date.now() });
    current().title = 'Vega Document';
    window.firstId = current().id;
    newTab();
  });
  await page.click('#crest');
  const count = await page.$$eval('#gxmenu button', nodes => nodes.length);
  await page.$$eval('#gxmenu button', buttons => buttons.find(b => b.querySelector('kbd')?.textContent === 'Ctrl+K').click());
  await page.waitForSelector('.palette input');
  await key('Escape');
  await open();
  assert.equal(await page.evaluate(() => document.activeElement.matches('.palette [role=combobox]')), true);
  assert.equal(await page.$$eval('#command-results kbd', nodes => nodes.length),count); // without itself, with "Mute tab"
  assert.equal(await page.evaluate(() => document.querySelectorAll('#command-results [aria-checked]').length >=
    TOGGLES.filter(Array.isArray).length), true);
  assert.deepEqual(await active(), [T('New tab'),'Ctrl+T']);
  await key('ArrowDown'); assert.equal((await active())[1], 'Ctrl+Shift+T');
  await key('ArrowUp'); assert.equal((await active())[1], 'Ctrl+T');
  for (const combo of ['Ctrl+2', 'Ctrl+9', 'Ctrl + 9']) {
    await search(combo);
    const match = await active();
    assert(match && match[1].includes('Ctrl+2') && match[1].includes('Ctrl+9'), combo + ' must find the last tab');
  }
  await search('zzzzzqqqqq'); assert.equal(await active(), null);
  await search('quasar mark'); assert.equal((await active())[0], 'Quasar Marker');
  await search('example.org/recent'); assert.equal((await active())[0], 'Orion Visit');
  await search(T('Interface sounds'));
  await key('Enter');
  await page.waitForFunction(() => settings.uiSounds && document.querySelector('.palette [aria-checked=true]'));
  assert(await page.evaluate(() => {
    const box = document.activeElement;
    return box.matches('.palette input') && document.getElementById(box.getAttribute('aria-activedescendant')).ariaSelected === 'true';
  }));
  await search('vega doc'); assert.equal((await active())[0], 'Vega Document');
  await key('Enter');
  assert(await page.evaluate(() => activeId === firstId && !document.querySelector(".palette") &&
    document.activeElement === current().tab.querySelector(".tab-select")));
  await open(); await search('Quasar Marker'); await key('Enter');
  assert.equal(await page.evaluate(() => current().view.src),'https://example.org/bookmark');
  await open(); await key('Escape');
  assert.equal(await page.$('.palette'), null);
  if (lang === 'en-US') {
    await page.evaluate(() => {
      history.splice(0, history.length, ...Array.from({ length:101 }, (_,i) =>
        ({ title:'Visit ' + i, url:'https://example.org/' + i, at:i + 1 })));
      favorites.push({ title:'مرحباً بالعالم', url:'https://example.org/ar' },
        { title:'日本語検索', url:'https://example.org/ja' }, { title:'Local only', url:'file:///local' });
    });
    await open();
    // At most 80 lines: without a word the commands come first, with one the newest visits
    assert.equal(await page.$$eval('#command-results [role=option]', (rows) => rows.length), 80);
    await search('example.org/');
    assert.equal(await page.$$eval('#command-results [role=option]', (rows) => rows.length), 80);
    assert(await page.evaluate(() => history[0].at === 1), 'the history itself keeps its order');
    await search('Visit 100'); assert.equal((await active())[0], 'Visit 100');
    await search('Local only'); assert.equal(await active(), null);
    const names = await page.evaluate(() => [...[...TOGGLES, ...QUICK_SWITCHES].filter(Array.isArray).map((x) => x[1]), ...SIDEBAR_ITEMS.map((x) => x[2]), 'RAM limiter', 'CPU limiter', 'Network limiter']);
    for (const name of names) {
      await search(name);
      assert(await page.$$eval('#command-results [role=option]', (rows, label) => rows.some((r) => r.firstChild.textContent === label), name), name);
    }
    await search('Tab sleep');
    assert(!await page.$$eval('#command-results small', (n) => n.some((x) => x.textContent === 'Sultan Control')));
    for (const [query,title] of [['Quxsar','Quasar Marker'],['DarkPages','Dark pages (sites that have a dark design)'],
      ['検索','日本語検索'],['مرحبا','مرحباً بالعالم']]) {
      await search(query);
      assert.equal((await active())?.[0],title,query);
    }
    await key('Escape');
    for (const size of [8, 9, 10]) {
      await page.evaluate(count => {
        while (tabs.length < count) newTab();
        tabs.forEach((tab, i) => { tab.title = 'Position ' + (i + 1); });
      }, size);
      await open();
      await search('Ctrl+9');
      assert.equal((await active())[0], 'Position ' + size);
      assert.equal(await page.$$eval('#command-results [role=option]', rows =>
        rows.filter(row => row.lastChild.textContent.includes('Ctrl+9')).length), 1);
      await search('Ctrl+8');
      assert.equal((await active())[0], 'Position 8');
      await key('Escape');
    }
  }
  // Recover an empty toolbar without relying on any of its configurable buttons.
  await page.evaluate(() => saveSetting({ toolbarButtons: [] }));
  const shown = () => page.evaluate(() => SultanToolbar.ids.filter(id =>
    !document.getElementById(id).classList.contains('toolbar-off')));
  assert.deepEqual(await shown(), []);
  await page.focus('#url');
  await open();
  await search(T('Customise toolbar'));
  assert.equal(await page.$$eval('#command-results [role=option]', (rows, label) =>
    rows.filter(row => row.firstChild.textContent === label).length, T('Customise toolbar')), 1);
  assert.deepEqual(await active(), [T('Customise toolbar'), '']);
  await key('Enter');
  await page.waitForSelector('.toolbar-options');
  assert.equal(await page.$('.palette'), null);
  assert(await page.evaluate(() => document.activeElement.id === 'modal-close'));
  // From Close, cycle backwards through Save and Cancel to Reset.
  await page.keyboard.down('Shift');
  for (let i = 0; i < 3; i++) await key('Tab');
  await page.keyboard.up('Shift');
  assert(await page.evaluate(() => document.activeElement.matches('.toolbar-actions button:first-child')));
  await key('Enter');
  await key('Tab');
  await key('Tab');
  await key('Enter');
  await page.waitForSelector('#modal', { hidden:true });
  assert.deepEqual(await shown(), require('../toolbar').ids);
  assert(await page.evaluate(() => document.activeElement.id === 'url'));

  await page.evaluate(() => { mode = 'decoy'; });
  await open();
  assert(await page.evaluate(() => !document.querySelector('.palette [aria-checked]') &&
    ![...document.querySelectorAll('.palette small')].some(n => [T('Favorites'),T('History')].includes(n.textContent))));
  assert(await page.evaluate(() => {
    const forbidden = ['Favorites','History','Quick setup (look and colour)','Settings','Private videos',
      'Saved logins','Page snapshot','Welcome guide','Customise toolbar'].map(x => T(x));
    return [...document.querySelectorAll('.palette [role=option]')].every(row =>
      [T('Browser'),T('Search in open tabs')].includes(row.children[1].textContent) &&
      !forbidden.includes(row.firstChild.textContent));
  }));
  await page.evaluate(() => testEvents.onBoss(true));
  assert.equal(await page.$('.palette'),null);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS', lang);
}
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true });
  try {
    for (const lang of process.argv.includes('--all-languages') ? CODES : ['en-US','de','ar']) await run(browser,lang);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
