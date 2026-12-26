// node test/site-panel-layout.js <Chromium path>. Renderer DOM with simulated Electron services.
'use strict';
const assert = require('node:assert/strict');
const run = require('./site-info');
const puppeteer = require('puppeteer-core');

async function inspect(page, _, lang) {
  const panel = '#site-info', camera = '[data-permission=camera]';
  const original = await page.evaluate(() => ({
    scale: document.documentElement.style.getPropertyValue('--shell-scale'),
    theme: document.documentElement.dataset.shellTheme,
  }));
  const close = async () => {
    await page.keyboard.press('Escape');
    await page.waitForSelector(panel + ':popover-open', { hidden: true });
  };
  const open = async () => {
    await page.focus('#url-lock');
    await page.keyboard.press('Enter');
    await page.waitForSelector(panel + ':popover-open ' + camera);
  };
  await close();
  await page.evaluate(() => {
    window.normalSet = window.sultan.permSet;
    window.sultan.permSet = () => new Promise(resolve => { window.finishPermission = resolve; });
    current().view.src = 'https://' + 'abcdefghijklmnopqrstuvwx'.repeat(2) + '.xn--bcher-kva.example/';
  });
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => {
      document.documentElement.dataset.shellTheme = theme;
      document.documentElement.style.setProperty('--shell-scale', '1.5');
    }, theme);
    await page.setViewport({ width: 720, height: 480 });
    await open();
    for (const width of [720, 510]) {
      await page.setViewport({ width, height: 420 });
      await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await Promise.all(document.querySelector('#site-info').getAnimations().map(a => a.finished.catch(() => {})));
      });
      const m = await page.$eval(panel, p => {
        const b = p.getBoundingClientRect();
        return [Number(getComputedStyle(p).zoom), b.top >= 0, b.left >= 0,
          b.bottom <= innerHeight + 1, b.right <= innerWidth + 1, p.scrollWidth <= p.clientWidth + 1,
          p.querySelector('h3').dir === 'ltr', p.querySelector('h3').textContent.endsWith('xn--bcher-kva.example')];
      });
      assert.deepEqual(m, [1.5, true, true, true, true, true, true, true], [lang, theme, width].join('/'));
    }
    await page.focus(camera);
    await page.select(camera, 'block');
    await page.evaluate(() => finishPermission(false));
    await page.waitForFunction(sel => !document.querySelector(sel).disabled, {}, camera);
    assert.ok(await page.$eval(camera, el => el === document.activeElement && !el.value));
    await page.select(camera, 'allow');
    await page.focus('[data-permission=microphone]');
    await page.evaluate(() => finishPermission(true));
    assert.ok(await page.$eval('[data-permission=microphone]', el => el === document.activeElement));
    await close();
  }
  await page.setViewport({ width: 860, height: 520 });
  await page.evaluate(({ theme, scale }) => {
    document.documentElement.dataset.shellTheme = theme;
    document.documentElement.style.setProperty('--shell-scale', scale);
    window.sultan.permSet = window.normalSet;
    current().view.src = 'https://www.alpha.test/path';
  }, original);
  await open();
}
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser, ['en-US', 'de', 'ar'], inspect); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
