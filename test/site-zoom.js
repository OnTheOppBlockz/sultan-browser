// node test/site-zoom.js <Chrome path>
const assert = require('node:assert/strict');
const path = require('node:path');
const { session, sample } = require('./performance');

async function run(browser) {
  await sample(browser, path.resolve(__dirname, '..'), session(2), async page => {
    await page.evaluate(() => {
      const view = current().view;
      view.getZoomFactor = () => view.scale || 1;
      view.setZoomFactor = n => { view.scale = n; };
      window.savedZoom = [];
      window.sultan.videoPrefSet = async (...args) => { savedZoom.push(args); };
      window.sultan.videoPrefGet = async () => ({ zoom: 1.25 });
      return applyVideoPref(view);
    });
    const key = name => page.keyboard.press(name);
    await page.focus('#url-lock');
    await key('Enter');
    await page.waitForSelector('#site-info:popover-open .site-zoom');
    assert(await page.evaluate(() => document.activeElement.matches('#site-info button[autofocus]')));
    const read = () => page.$eval('.site-zoom output', e => e.textContent);
    assert.equal(await read(), '125%');
    await key('Tab');
    await key('Tab');
    assert(await page.evaluate(() => document.activeElement.matches('.site-zoom button:nth-of-type(2)')));
    await key('Space');
    assert.equal(await read(), '150%');
    assert.deepEqual(await page.evaluate(() => savedZoom), [['example.test', { zoom: 1.5 }]]);
    await key('Escape');
    await page.waitForSelector('#site-info:popover-open', { hidden: true });
    assert(await page.evaluate(() => document.activeElement.id === 'url-lock'));
    await page.click('#url-lock');
    await page.click('.site-zoom button:first-of-type');
    assert.equal(await read(), '125%');
    await page.evaluate(() => testEvents.onHotkey('zoom-reset'));
    assert.equal(await read(), '100%');
    await page.evaluate(() => { for (let i = 0; i < 10; i++) zoom(-1); });
    assert.equal(await read(), '50%');
    assert(await page.$eval('.site-zoom button', e => e.disabled));
    const checks = await page.evaluate(async () => {
      const view = current().view;
      let finish;
      window.sultan.videoPrefGet = () => new Promise(resolve => { finish = resolve; });
      const late = applyVideoPref(view);
      zoom(0);
      finish({ zoom: 2 });
      await late;
      const afterClick = view.scale;
      const nav = applyVideoPref(view);
      view.src = 'https://other.test/';
      finish({ zoom: 2.5 });
      await nav;
      const afterNavigation = view.scale;
      const count = savedZoom.length;
      settings.rememberVideo = false;
      zoom(1);
      settings.rememberVideo = true;
      mode = 'decoy';
      zoom(1);
      mode = 'real';
      view.src = 'file:///start.html';
      zoom(1);
      return [afterClick, afterNavigation, savedZoom.length - count];
    });
    assert.deepEqual(checks, [1, 1, 0]);
  });
  console.log('PASS  per-site zoom controls, keyboard, bounds, stale reads and no-write cases');
}
module.exports = run;
if (require.main === module) {
  (async () => {
    const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], pipe: true });
    try { await run(browser); } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
