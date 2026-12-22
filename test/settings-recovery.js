// node test/settings-recovery.js <Chrome executable>
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');
async function run(browser, languages = ['en-US','ar','he','ja']) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setOfflineMode(true);
    await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
    await page.setViewport({ width: 860, height: 520 });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('.tab-select');
    await page.click('#btn-settings');
    const checks = await page.evaluate(() => {
      const field = document.querySelector('.settings-filter');
      const results = document.querySelector('.settings-results');
      const look = document.querySelector('#settings-look');
      const active = () => document.querySelector('.settings-nav [aria-current]')?.dataset.category;
      const enter = (value, composing = false) => {
        field.value = value;
        field.dispatchEvent(new InputEvent('input', { isComposing: composing }));
      };
      results.scrollTop = 90;
      const offset = results.scrollTop;
      const missing = 'zz-nonexistent-xyz';
      enter(missing, true);
      const composition = active() === 'look' && results.scrollTop === offset;
      field.dispatchEvent(new CompositionEvent('compositionend'));
      const empty = !active() && results.querySelector(':scope > .settings-status').textContent === T('No matches');
      enter(look.querySelector('h3').textContent);
      const counts = document.querySelector('[data-category=look] .match-count')?.textContent.includes(
        new Intl.NumberFormat(SULTAN_LANG).format(look.children.length - 1));
      enter('');
      const recovered = active() === 'look' && offset > 0 && results.scrollTop === offset;
      document.querySelector('[data-category=privacy]').click();
      document.querySelector('[data-category=look]').click();
      const category = results.scrollTop === offset;
      revealSetting(document.querySelector('#af-section'));
      const deepLink = document.activeElement.id === 'af-section';
      return { composition, empty, counts: !!counts, recovered, category, deepLink };
    });
    // Simulate the existing rejection from the desktop app. Never register OS shortcuts.
    checks.collision = await page.evaluate(async () => {
      const pauses = [];
      window.sultan.pauseKeys = async value => pauses.push(value);
      window.sultan.setKey = async () => ({ ok: false, error: 'Conflict fixture' });
      document.querySelector('[data-category=shortcuts]').click();
      await new Promise(resolve => setTimeout(resolve, 0));
      const button = document.getElementById('key-bossKey');
      settings.bossKey = 'CommandOrControl+Shift+B';
      button.textContent = prettyKey(settings.bossKey);
      const before = button.textContent;
      button.focus();
      button.click();
      await new Promise(resolve => setTimeout(resolve, 0));
      button.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'X', code: 'KeyX', ctrlKey: true, shiftKey: true, bubbles: true,
      }));
      await new Promise(resolve => setTimeout(resolve, 0));
      return pauses.join() === 'true,false' && button.textContent === before &&
        button.closest('.row').querySelector('.hint').textContent === 'Conflict fixture';
    });
    checks.shortcutIME = await page.evaluate(() => {
      const field = document.querySelector('.shortcut-filter');
      const visible = () => document.querySelectorAll('#settings-shortcuts .keys .row:not([hidden])').length;
      const before = visible();
      field.value = 'zz-nonexistent-xyz';
      field.dispatchEvent(new InputEvent('input', { isComposing:true }));
      const untouched = before > 0 && visible() === before;
      field.dispatchEvent(new CompositionEvent('compositionend'));
      const empty = visible() === 0;
      field.value = '';
      field.dispatchEvent(new Event('input'));
      return untouched && empty && visible() === before;
    });
    assert.deepEqual(errors, []);
    console.log(lang, checks);
    assert(Object.values(checks).every(Boolean));
    await page.close();
  }
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
