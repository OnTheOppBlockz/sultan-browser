// node test/start-visuals.js /path/to/chrome
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');

function luminance(hex) {
  const values = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255)
    .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  return .2126 * values[0] + .7152 * values[1] + .0722 * values[2];
}

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  await page.setOfflineMode(true);
  await page.setViewport({ width: 360, height: 640 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const start = pathToFileURL(path.resolve(__dirname, '../start.html')).href;
  await page.goto(start + '#' + encodeURIComponent(JSON.stringify({ w: 'orbit', c: true })));
  const patterns = new Set();
  for (const w of ['orbit', 'weave', 'dunes']) {
    const view = await page.evaluate(w => {
      dispatchEvent(new CustomEvent('sultan-appearance', { detail: { w, c: true, motion: 'full' } }));
      return [document.documentElement.dataset.pattern, getComputedStyle(document.body).backgroundImage,
        getComputedStyle(document.querySelector('#bg')).display, document.documentElement.classList.contains('still'),
        document.querySelector('#clock').offsetHeight > 0];
    }, w);
    assert.equal(view[0], w);
    assert.match(view[1], /gradient/);
    patterns.add(view[1]);
    assert.deepEqual(view.slice(2), ['none', true, true]);
  }
  assert.equal(patterns.size, 3);
  await page.evaluate(() => { localStorage.setItem('sultan-trace', 'done'); localStorage.setItem('sultan-theme', '8'); });
  await page.addScriptTag({ url: new URL('theme.js', start).href });
  const result = await page.evaluate(() => {
    const theme = window.SultanTheme;
    const custom = theme.ACCENTS[theme.saved()];
    const samples = ['#000000', '#ffffff', '#757575', '#767676', '#777777'].map(color => {
      theme.setCustom(color);
      return { ...custom };
    });
    return { presets: theme.ACCENTS.filter(a => !a.custom), samples, index: theme.CUSTOM_INDEX,
      savedCustom: custom.custom, invalid: theme.setCustom('invalid') };
  });
  assert.equal(result.presets.length, 13);
  assert.equal(new Set(result.presets.map(a => a.color)).size, 13);
  assert.equal(result.index, 8);
  assert(result.savedCustom && !result.invalid);
  for (const a of [...result.presets, ...result.samples]) {
    const x = luminance(a.color), y = luminance(a.on);
    assert((Math.max(x, y) + .05) / (Math.min(x, y) + .05) >= 4.5, a.color);
  }
  assert.deepEqual(errors, []);
  await page.close();
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); console.log('PASS start visuals'); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
