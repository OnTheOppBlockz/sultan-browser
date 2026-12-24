// node test/download-progress-contrast.js <Chromium path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  try {
    page.setDefaultTimeout(8000);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
    const cdp = await page.createCDPSession();
    const colors = value => cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'forced-colors', value }]
    });
    await colors('active');
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    await page.evaluate(() => {
      window.commands = [];
      window.sample = { id: 2, state: 'progressing', name: 'report.pdf', received: 25, total: 100, canOpenAfter: true };
      window.sultan.downloadAction = async (id, action) => {
        commands.push([id, action]);
        if (action === 'pause' || action === 'resume') {
          sample.paused = action === 'pause';
          testEvents.onDownload({ ...sample });
        }
        return true;
      };
      testEvents.onDownload({ ...sample, id: 1, name: 'other.zip', total: 0 });
      testEvents.onDownload({ ...sample });
      testEvents.onHotkey('downloads');
    });
    const row = '.dl[data-download="2"]';
    const bar = row + ' .prog';
    const pause = row + ' [data-action=pause]';
    await page.waitForSelector(bar);
    const ax = async selector => page.accessibility.snapshot({ root: await page.$(selector), interestingOnly: false });
    const progress = await ax(bar);
    assert.deepEqual([progress.role, progress.name, progress.value], ['progressbar', 'report.pdf', 25]);
    assert.equal(await page.$eval('.dl[data-download="1"] .prog', el => el.hasAttribute('aria-valuenow')), false);
    await page.focus(pause);
    for (const label of ['Resume', 'Pause']) {
      await page.keyboard.press('Enter');
      await page.waitForFunction((s, text) => document.querySelector(s)?.textContent === T(text), {}, pause, label);
      assert.equal((await ax(pause)).name, await page.$eval(pause, el => el.innerText));
      assert.ok(await page.$eval(pause, el => el === document.activeElement));
    }
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const option = row + ' [data-action=open-after]';
    assert.ok(await page.$eval(option, el => el === document.activeElement));
    assert.equal((await ax(option)).name, await page.evaluate(() => T('Open when finished')));
    await page.keyboard.press('Space');
    assert.deepEqual(await page.evaluate(() => commands), [[2,'pause'], [2,'resume'], [2,'open-after']]);
    for (const pct of [0, 50, 100]) {
      await page.evaluate(received => testEvents.onDownload({ ...sample, received, openAfter: true }), pct);
      await page.waitForFunction((s, n) => document.querySelector(s)?.getAttribute('aria-valuenow') === String(n), {}, bar, pct);
      const state = await page.$eval(bar, el => {
        const fill = el.firstElementChild;
        const style = getComputedStyle(fill);
        return [Math.round(100 * fill.getBoundingClientRect().width / el.getBoundingClientRect().width),
          getComputedStyle(el).outlineStyle, style.borderTopStyle, style.borderBottomStyle];
      });
      assert.deepEqual(state, [pct, 'solid', 'solid', 'solid'], lang + ' forced colors');
    }
    await colors('none');
    assert.equal(await page.$eval(bar, el => getComputedStyle(el.firstElementChild).borderTopWidth), '0px');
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
