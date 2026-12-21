// node test/forced-colors.js <Chrome executable>
// CSS fixture only. Emulation does not cover Narrator or native Windows controls.
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

async function run(browser) {
  const page = await browser.newPage();
  const session = await page.createCDPSession();
  await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
  await page.setContent(`<div class="tab active"><button class="tab-select" aria-pressed="true">Tab</button></div>
    <button class="swatch sel" aria-pressed="true">Selected</button>
    <button class="wp sel" aria-pressed="true">Pattern</button>
    <button class="shader" aria-pressed="true">Filter</button>
    <nav class="settings-nav"><button aria-current="page">Settings</button></nav>
    <input class="sw" type="checkbox" checked>`);
  await page.addStyleTag({ path: path.resolve(__dirname, '../styles.css') });
  assert(await page.evaluate(() => matchMedia('(forced-colors: active)').matches));
  await page.keyboard.press('Tab');
  const actual = await page.evaluate(() => {
    const css = selector => getComputedStyle(document.querySelector(selector));
    return {
      tabFocus: document.activeElement.matches('.tab-select:focus-visible'),
      outline: css('.tab').outlineWidth,
      selected: ['.tab', '.swatch', '.wp', '.shader', '.settings-nav button'].map(s => css(s).borderBottomStyle),
      native: css('.sw').appearance !== 'none',
    };
  });
  assert.deepEqual(actual, { tabFocus: true, outline: '2px', selected: Array(5).fill('double'), native: true });
  await page.close();
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser); console.log('PASS forced colors'); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
