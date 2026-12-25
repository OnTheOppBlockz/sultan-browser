// node test/shortcuts.js <Chrome path> [--all-languages]
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES, CODES, makeTranslator } = require('../i18n-core');
const root = path.resolve(__dirname, '..');

function checkBindings(badges) {
  // Exercise Sultan's actual key mapping without loading the Electron main process.
  const source = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const body = source.slice(source.indexOf('function hotkeyFor('), source.indexOf('function hotkeyHandler('));
  const map = vm.runInNewContext('(' + body + ')');
  const keys = new Map([
    ['t', 'new-tab'], ['w', 'close-tab'], ['l', 'focus-url'], ['Tab', 'next-tab'],
    ['PageDown', 'next-tab'], ['PageUp', 'prev-tab'], ['r', 'reload'], ['f', 'find'],
    ['p', 'print'], ['d', 'bookmark'], ['Space', 'tab-search'], ['0', 'zoom-reset'],
    ['=', 'zoom-in'], ['+', 'zoom-in'], ['-', 'zoom-out'],
  ]);
  const check = (prefix, pair, mods) => {
    for (const [key, command] of pair) {
      assert.equal(map({ type: 'keyDown', key, ...mods }), command);
      const label = prefix + ({ ArrowLeft: '←', ArrowRight: '→', '-': '−' }[key] ||
        (key.length === 1 ? key.toUpperCase() : key));
      assert(badges.includes(label), label);
    }
  };
  check('Ctrl+', [['k', 'palette'], ['h', 'history'], ['j', 'downloads']], { control: true });
  check('Ctrl+Shift+', [['s', 'snapshot']], { control: true, shift: true });
  check('Ctrl+', keys, { control: true });
  check('Ctrl+Shift+', [['Tab', 'prev-tab'], ['t', 'reopen-tab'], ['Delete', 'fresh-start']], { control: true, shift: true });
  check('', [['F5', 'reload'], ['F11', 'fullscreen'], ['F6', 'focus-url'], ['F3', 'find-next']], {});
  check('Ctrl+', [['F5', 'hard-reload'], ['F4', 'close-tab'], ['g', 'find-next']], { control: true });
  check('Ctrl+Shift+', [['r', 'hard-reload']], { control: true, shift: true });
  check('Shift+', [['F3', 'find-prev']], { shift: true });
  assert.equal(map({ type: 'keyDown', key: 's', control: true }), 'save-page');
  assert.equal(map({ type: 'keyDown', key: 'Home', alt: true }), 'home');
  // Russian, Greek, French and German keyboards
  assert.equal(map({ type: 'keyDown', key: '\u0435', code: 'KeyT', control: true }), 'new-tab');
  assert.equal(map({ type: 'keyDown', key: '\u03ba', code: 'KeyK', control: true }), 'palette');
  assert.equal(map({ type: 'keyDown', key: '&', code: 'Digit1', control: true }), 'tab-1');
  assert.equal(map({ type: 'keyDown', key: '\u00fc', code: 'BracketLeft', alt: true }), 'slower');
  assert.equal(map({ type: 'keyDown', key: 'z', code: 'KeyY', control: true }), null);
  check('Alt+', [['p', 'pip'], ['t', 'theater'], ['[', 'slower'], [']', 'faster'], ['m', 'mute'],
    ['o', 'open-blocked'], ['w', 'watch-later'], ['j', 'skip-back'], ['l', 'skip-forward'], ['k', 'play-pause'],
    ['r', 'ab-loop'], ['d', 'save-video'], ['ArrowLeft', 'back'], ['ArrowRight', 'forward']], { alt: true });
  for (let n = 1; n <= 9; n++) assert.equal(map({ type: 'keyDown', key: String(n), control: true }), 'tab-' + n);
  assert(badges.includes('Ctrl+1–9'));
  for (const key of ['ArrowLeft', 'ArrowRight']) {
    assert.equal(map({ type: 'keyDown', key, control: true, shift: true }), null, 'speed dial keys reach the guest');
  }
}
async function run(browser, languages = ['en-US', 'de', 'ar'], inspect) {
  for (const lang of languages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
    const t = makeTranslator(dict);
    try {
      await page.setViewport({ width: 860, height: 520, deviceScaleFactor: 1.5 });
      await page.evaluateOnNewDocument(installUIStubs, lang, dict, LANGUAGES);
      await page.goto(pathToFileURL(path.resolve(root, 'index.html')).href);
      await page.waitForSelector('.tab-select');
      await page.evaluate(() => {
        settings.panicKey = 'CommandOrControl+Shift+X';
        settings.bossKey = 'CommandOrControl+Shift+B';
      });
      await page.click('#btn-settings');
      await page.click('[data-category=shortcuts]');
      await page.waitForSelector('.shortcut-filter', { visible: true });
      const visible = () => page.$$eval('#settings-shortcuts .row', rows => rows.filter(r => r.offsetWidth).map(r => r.textContent));
      assert.equal(await page.$$eval('#settings-shortcuts .keycap', rows => rows.length), 2);
      assert.equal(await page.$eval('.shortcut-filter', el => el.placeholder), t('Search shortcuts'));
      checkBindings(await page.$$eval('#settings-shortcuts kbd', keys => keys.map(k => k.textContent)));
      assert(await page.$eval('.settings-results', el => el.scrollWidth <= el.clientWidth + 1));
      if (inspect) await inspect(page, 'shortcuts', lang);
      const search = (value, selector = '.shortcut-filter') => page.$eval(selector, (el, v) => {
        el.value = v;
        el.dispatchEvent(new Event('input'));
      }, value);
      for (const selector of ['.shortcut-filter', '.settings-filter']) {
        for (let n = 1; n <= 9; n++) {
          await search('Ctrl + ' + n, selector);
          assert((await visible()).some(label => label.includes('Ctrl+1–9')), selector + ' missing Ctrl+' + n);
        }
        await search('Ctrl+10', selector);
        assert.equal((await visible()).length, 0);
        await search('', selector);
      }
      await search(t('Move speed dial tile'));
      assert((await visible()).some(s => s.includes('Ctrl+Shift+←')));
      await search('CTRL + SHIFT + X');
      assert.equal((await visible()).length, 1);
      await search('zzxx___');
      assert.equal((await visible()).length, 0);
      assert.equal(await page.$eval('#settings-shortcuts [role=status]', e => e.textContent), t('No matches'));
      for (const selector of ['.shortcut-filter', '.settings-filter']) {
        await page.focus(selector);
        await search('zzxx___', selector);
        await page.keyboard.press('Enter');
        assert(await page.evaluate(sel => document.activeElement.matches(sel), selector));
        await search('ctrl+pageup', selector);
        await page.$eval(selector, input => input.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Enter', isComposing: true, bubbles: true
        })));
        assert(await page.evaluate(sel => document.activeElement.matches(sel), selector));
        await page.keyboard.press('Enter');
        assert(await page.evaluate(() => document.activeElement.tabIndex === -1 &&
          document.activeElement.ariaLabel.includes('Ctrl+PageUp')));
        assert(await page.evaluate(() => document.activeElement.matches('#settings-shortcuts .row') &&
          document.activeElement.textContent.includes('Ctrl+PageUp')), selector + ' should focus the matching shortcut');
      }
      assert.deepEqual(await visible(), [t('Previous tab') + 'Ctrl+Shift+TabCtrl+PageUp']);
      await page.click('[data-category=shortcuts]');
      assert((await visible()).length >= 35);
      assert.deepEqual(errors, []);
      console.log('PASS  shortcuts', lang);
    } finally { await page.close(); }
  }
}
module.exports = run;
if (require.main === module) require('puppeteer-core').launch({ executablePath: process.argv[2] })
  .then(async browser => { try { await run(browser, process.argv.includes('--all-languages') ? CODES : undefined); }
    finally { await browser.close(); } });
