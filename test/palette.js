// node test/palette.js <Chromium path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES, makeTranslator } = require('../i18n-core');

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
    await page.evaluate(() => testEvents.onHotkey('palette'));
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
  await key('Escape');
  await open();
  assert.equal(await page.evaluate(() => document.activeElement.matches('.palette [role=combobox]')), true);
  assert.equal(await page.$$eval('#command-results kbd', nodes => nodes.length),count);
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
  await search('qsr mrk'); assert.equal((await active())[0], 'Quasar Marker');
  await search('example.org/recent'); assert.equal((await active())[0], 'Orion Visit');
  await search(T('Interface sounds'));
  await key('Enter');
  await page.waitForFunction(() => settings.uiSounds && document.querySelector('.palette [aria-checked=true]'));
  await search('vgdc'); assert.equal((await active())[0], 'Vega Document');
  await key('Enter');
  assert(await page.evaluate(() => activeId === firstId));
  await open(); await search('Quasar Marker'); await key('Enter');
  assert.equal(await page.evaluate(() => current().view.src),'https://example.org/bookmark');
  await open(); await key('Escape');
  assert.equal(await page.$('.palette'), null);
  if (lang === 'en-US') {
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
  await page.evaluate(() => { mode = 'decoy'; });
  await open();
  assert(await page.evaluate(() => !document.querySelector('.palette [aria-checked]') &&
    ![...document.querySelectorAll('.palette small')].some(n => [T('Favorites'),T('History')].includes(n.textContent))));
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
