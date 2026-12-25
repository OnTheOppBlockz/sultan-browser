// node test/reader.js <Chrome path> [--all-languages]
// Actual article extraction and the isolated reader script. Electron IPC and storage are simulated.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { CODES, makeTranslator } = require('../i18n-core');
const reader = require('../reader');
const source = fs.readFileSync(require.resolve('../main.js'), 'utf8');
const article = '<!doctype html><html><title>A day of reading</title><body><article><h1>A day of reading</h1>' +
  '<p>We spent a whole day at the library, sharing stories and exploring books. Here is what we learned during the first hour of our visit.</p>'.repeat(14) +
  '</article></body></html>';

function setup(view) {
  const handlers = {};
  const sandbox = {
    URL, fs, require: Object.assign(name => { assert.equal(name, './reader'); return reader; }, { resolve: require.resolve }),
    videoPrefs: {}, settings: { rememberVideo: true }, mode: 'real', isWebUrl: url => url.startsWith('https:'),
    tabContents: () => view, fromUI: () => true, saveVault() {}, setTimeout: () => 1, clearTimeout() {}, unlessPageLeaves: (_wc, answer) => answer,
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
  };
  const code = source.slice(source.indexOf('const siteKey ='), source.indexOf('/* ---- fresh start:')) +
    source.slice(source.indexOf('let readabilitySrc ='), source.indexOf('/* ====================== autofill: addresses'));
  vm.runInNewContext(code, sandbox);
  return { handlers, sandbox };
}

async function run(browser, languages = ['en-US', 'de', 'ar'], inspect) {
  assert(require('../package.json').build.files.includes('reader.js'));
  const defaults = reader.preferences(null);
  assert.deepEqual(reader.preferences({ font: 'missing', width: -1, size: 77, spacing: 9, theme: 'constructor' }), defaults);
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.setViewport({ width: 860, height: 520, deviceScaleFactor: 1.5 });
    await page.setRequestInterception(true);
    page.on('request', request => request.respond({ contentType: 'text/html', body: article }));
    const visit = async host => {
      await page.goto('https://' + host + '/article');
      // Observe the closed shadow root from the test's isolated world only.
      await realm().evaluate(() => {
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function (opts) { return window.testRoot = attach.call(this, opts); };
      });
    };
    const realm = () => page.mainFrame().isolatedRealm();
    const view = {
      getURL: () => page.url(), isDestroyed: () => false,
      executeJavaScriptInIsolatedWorld: (id, [{ code }]) => {
        assert.equal(id, 1997);
        return realm().evaluate(code);
      },
    };
    const { sandbox, handlers } = setup(view);
    const toggle = () => handlers['reader:toggle']({}, 1);
    const state = () => realm().evaluate(() => {
      const field = name => testRoot.querySelector('[data-a=' + name + ']');
      const article = testRoot.querySelector('article');
      return { font: field('font').value, width: parseInt(article.style.maxWidth), size: parseInt(article.style.fontSize),
        spacing: Number(article.style.lineHeight), theme: field('theme').value };
    });
    const change = () => realm().evaluate(() => {
      const control = key => testRoot.querySelector('[data-a=' + key + ']');
      for (const [key, value] of Object.entries({ font: 'Arial', width: '840', spacing: '2', theme: 'sepia' })) {
        control(key).value = value;
        control(key).dispatchEvent(new Event('change'));
      }
      control('bigger').click();
    });
    await visit('www.first.test');
    sandbox.videoPrefs['first.test'] = { volume: 0.4, zoom: 1.2 };
    for (const lang of languages) {
      sandbox.tLang = lang;
      sandbox.T = makeTranslator(lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'));
      assert((await toggle()).opened, lang);
      assert.deepEqual(await state(), defaults);
      assert(await page.evaluate(() => !window.__sultanReader && !document.getElementById('__sultan_reader').shadowRoot));
      const info = await realm().evaluate(() => {
        const bar = testRoot.querySelector('.bar');
        return [bar.scrollWidth <= bar.clientWidth + 1, bar.querySelectorAll('select').length,
          testRoot.querySelector('[data-a=theme]').selectedOptions[0].textContent];
      });
      assert.deepEqual(info, [true, 4, sandbox.T('Dark')], lang);
      if (inspect) await inspect(page, lang);
      await change();
      const saved = { font: 'Arial', width: 840, spacing: 2, theme: 'sepia', size: 22 };
      assert.deepEqual(await state(), saved);
      for (let n = 0; n < 20 && sandbox.videoPrefs['first.test'].reader?.size !== 22; n++) {
        await realm().evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
      }
      assert.deepEqual(sandbox.videoPrefs['first.test'].reader, saved);
      assert.equal(sandbox.videoPrefs['first.test'].volume, 0.4);
      assert.equal(sandbox.videoPrefs['first.test'].zoom, 1.2);
      await page.keyboard.press('Escape');
      assert(await page.evaluate(() => !document.getElementById('__sultan_reader') && !document.documentElement.style.overflow));
      assert((await toggle()).opened);
      assert.deepEqual(await state(), saved);
      assert((await toggle()).closed);
      delete sandbox.videoPrefs['first.test'].reader;
    }
    // Trace is an additional choice, not a change to the defaults or text sizes.
    sandbox.tLang = 'en-US';
    sandbox.T = makeTranslator({});
    await visit('trace.test');
    sandbox.settings.animations = 'off';
    assert((await toggle()).opened);
    assert.deepEqual(await state(), defaults);
    const trace = await realm().evaluate(() => {
      const field = testRoot.querySelector('[data-a=theme]');
      const choices = [...field.options].map(o => o.value);
      field.value = 'trace'; field.dispatchEvent(new Event('change'));
      const wrap = testRoot.querySelector('.wrap');
      return { choices, color: getComputedStyle(wrap).color, background: getComputedStyle(wrap).backgroundColor,
        scheme: wrap.style.colorScheme, animations: wrap.getAnimations().length };
    });
    assert.deepEqual(trace, { choices: ['light','sepia','dark','trace'], color: 'rgb(245, 245, 245)',
      background: 'rgb(0, 0, 0)', scheme: 'dark', animations: 0 });
    assert.deepEqual(await state(), { ...defaults, theme:'trace' });
    assert((await toggle()).closed);
    sandbox.settings.animations = 'full';
    await page.emulateMediaFeatures([{ name:'prefers-reduced-motion', value:'no-preference' }]);
    await realm().evaluate(() => {
      const animate = Element.prototype.animate;
      window.readerEffects = [];
      Element.prototype.animate = function (frames, options) {
        if (this.classList.contains('wrap')) window.readerEffects.push([frames.at(-1).opacity, options.duration]);
        return animate.call(this, frames, options);
      };
    });
    assert((await toggle()).opened);
    // A shell toggle resolves when the exit fade has cleaned up the host.
    assert((await toggle()).closed);
    assert.deepEqual(await realm().evaluate(() => window.readerEffects), [[1,140],[0,140]]);
    assert(await page.evaluate(() => !document.getElementById('__sultan_reader') && !document.documentElement.style.overflow));
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
    assert((await toggle()).opened);
    assert.equal(await realm().evaluate(() => testRoot.querySelector('.wrap').getAnimations().length),0);
    assert((await toggle()).closed);
    assert.deepEqual(await realm().evaluate(() => window.readerEffects), [[1,140],[0,140]]);
    sandbox.settings.animations = 'off';
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
    await visit('second.test');
    assert((await toggle()).opened);
    assert.deepEqual(await state(), defaults);
    await change();
    await realm().evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    assert(sandbox.videoPrefs['second.test'].reader);
    assert((await toggle()).closed);
    sandbox.settings.rememberVideo = false;
    assert((await toggle()).opened);
    assert.deepEqual(await state(), defaults);
    const before = JSON.stringify(sandbox.videoPrefs);
    await change();
    assert((await toggle()).closed);
    assert.equal(JSON.stringify(sandbox.videoPrefs), before);
    sandbox.settings.rememberVideo = true;
    handlers['video:pref-clear']({});
    assert.equal(sandbox.videoPrefs['second.test']?.reader, undefined);
    sandbox.mode = 'decoy';
    assert((await toggle()).opened);
    await change();
    assert((await toggle()).closed);
    assert.equal(sandbox.videoPrefs['second.test']?.reader, undefined);
    await page.evaluate(() => document.body.replaceChildren());
    assert((await toggle()).none);
    assert.deepEqual(errors, []);
    console.log('PASS  reader appearance, isolation, remember, clear, disabled and decoy cases', languages.length);
  } finally { await page.close(); }
}
module.exports = run;
if (require.main === module) require('puppeteer-core').launch({ executablePath: process.argv[2] })
  .then(async browser => { try { await run(browser, process.argv.includes('--all-languages') ? CODES : undefined); }
    finally { await browser.close(); } });
