// node test/tab-audio-focus.js <Chromium path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  try {
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    const cdp = await page.createCDPSession();
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('#tabs .tab-select', { timeout: 5000 });
    await page.evaluate(() => {
      const first = current();
      newTab();
      const second = current();
      const view = first.view;
      view.executeJavaScript = async () => false;
      const button = first.tab.querySelector('.audio');
      const selector = first.tab.querySelector('.tab-select');
      const play = () => view.dispatchEvent(new Event('media-started-playing'));
      const pause = () => view.dispatchEvent(new Event('media-paused'));
      window.probe = { first, second, play, pause, selector, button };
      play();
      selector.focus();
    });
    const check = async expected => assert.ok(await page.evaluate(name =>
      current() === probe.second && document.activeElement === probe[name], expected), lang + ' focus: ' + expected);
    const press = key => page.keyboard.press(key);
    await press('Tab');
    await check('button');
    const audio = await page.$('#tabs .audio:not([hidden])');
    const label = async () => (await page.accessibility.snapshot({ root: audio })).name;
    assert.equal(await label(), await page.evaluate(() => T('Mute tab')));
    await page.evaluate(() => probe.pause());
    await page.waitForFunction(() => probe.button.hidden, { timeout: 2000 });
    await check('selector');
    assert.ok(await page.evaluate(() => matchMedia('(forced-colors: active)').matches &&
      probe.selector.matches(':focus-visible') && getComputedStyle(probe.first.tab).outlineStyle === 'solid'));
    await press('ArrowRight');
    assert.ok(await page.evaluate(() => document.activeElement === probe.second.tab.querySelector('.tab-select')));
    await press('Home');
    await check('selector');
    await page.evaluate(() => probe.play());
    await press('Tab');
    await press('Enter');
    await check('button');
    await page.evaluate(() => probe.pause());
    assert.equal(await label(), await page.evaluate(() => T('Unmute tab')));
    await press('Enter');
    await check('selector');
    // Background playback ending must not steal focus from another tab.
    await press('End');
    await page.evaluate(() => { probe.play(); probe.pause(); });
    await page.waitForFunction(() => probe.button.hidden, { timeout: 2000 });
    assert.ok(await page.evaluate(() => document.activeElement === probe.second.tab.querySelector('.tab-select')));
    assert.deepEqual(errors, []);
    console.log('PASS', lang);
  } finally { await page.close(); }
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: true });
  try {
    for (const lang of process.argv.includes('--all-languages') ? CODES : ['en-US', 'ar']) await run(browser, lang);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
