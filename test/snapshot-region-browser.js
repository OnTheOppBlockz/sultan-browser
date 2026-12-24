// node test/snapshot-region-browser.js /path/to/chrome /path/to/checkout
// Run against #212 (70d38fe4) or its integration checkout after tools/i18n-build.js.
// A local PNG replaces Electron capture. Keyboard, dialog, CSS and canvas are real.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const root = path.resolve(process.argv[3] || path.join(__dirname, '..'));
const { CODES } = require(path.join(root, 'i18n-core.js'));

async function run() {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: true });
  try {
    console.log(await browser.version());
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.setContent('<!doctype html><body></body>');
    await page.addStyleTag({ path: path.join(root, 'styles.css') });
    await page.evaluate(() => {
      const view = Object.assign(new EventTarget(), { getWebContentsId: () => 1 });
      const tile = document.createElement('canvas');
      tile.width = 64;
      tile.height = 48;
      const ctx = tile.getContext('2d');
      const pixels = ctx.createImageData(64, 48);
      for (let y = 0; y < 48; y++) for (let x = 0; x < 64; x++) {
        pixels.data.set([x, y, x + y, 255], 4 * (64 * y + x));
      }
      ctx.putImageData(pixels, 0, 0);
      const png = tile.toDataURL();
      const noop = () => {};
      Object.assign(window, {
        current: () => ({ view }), safeUrl: () => 'https://example.test/',
        mode: 'real', bossOn: false, closePanel: noop, closeQuick: noop,
        closeModal: noop, closeGxMenu: noop,
        el: (tag, props) => Object.assign(document.createElement(tag), props),
        sultan: { snapshot: async (id, op) => id === 1 && op === 'tile' ? png : null }
      });
    });
    await page.addScriptTag({ path: path.join(root, 'snapshot-ui.js') });
    const key = name => page.keyboard.press(name);
    const enter = async value => {
      await page.keyboard.down('Control');
      try { await key('a'); } finally { await page.keyboard.up('Control'); }
      await page.keyboard.type(String(value));
    };
    for (const code of CODES) {
      const dict = code === 'en-US' ? {} : require(path.join(root, 'i18n', code + '.json'));
      await page.setViewport({ width: code === 'en-US' ? 1280 : 360, height: 640 });
      await page.evaluate((code, dict) => {
        document.documentElement.lang = code;
        window.T = label => dict[label] || label;
        pageSnapshotImpl.open();
      }, code, dict);
      await key('Tab');
      assert.ok(await page.evaluate(() => document.activeElement.textContent === T('Select region')), code);
      await key('Enter');
      await page.waitForSelector('.shot-stage canvas', { timeout: 3000 });
      const fields = await page.evaluate(() => [...document.querySelectorAll('.shot-coordinate input')]
        .map(input => input.labels[0].textContent.trim()));
      assert.deepEqual(fields, ['X1 (px)', 'Y1 (px)', 'X2 (px)', 'Y2 (px)'], code);
      assert.ok(await page.evaluate(() => {
        const dialog = document.querySelector('.snapshot');
        return dialog.scrollWidth <= dialog.clientWidth + 1;
      }), code + ' horizontal overflow');
      await enter(65);
      assert.ok(await page.evaluate(() => document.activeElement.getAttribute('aria-invalid') === 'true'
        && document.querySelector('.shot-actions button').disabled), code);
      // Reverse both axes. The expected rectangle starts at (3, 5).
      for (const [i, value] of [19, 17, 3, 5].entries()) {
        assert.ok(await page.evaluate(i => document.activeElement ===
          document.querySelectorAll('.shot-coordinate input')[i], i), code + ' field ' + i);
        await enter(value);
        await key('Tab');
      }
      assert.ok(await page.evaluate(() => document.activeElement.textContent === T('OK')), code);
      await key('Enter');
      const result = await page.evaluate(() => {
        const c = document.querySelector('.shot-stage canvas');
        const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let mismatch = 0;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
          const offset = (y * c.width + x) * 4;
          if ([x + 3, y + 5, x + y + 8, 255].some((v, i) => data[offset + i] !== v)) mismatch++;
        }
        return [c.width, c.height, mismatch, document.activeElement.textContent === T('Pen')];
      });
      assert.deepEqual(result, [16, 12, 0, true], code);
      await key('Escape');
      await page.waitForSelector('.snapshot', { hidden: true, timeout: 3000 });
    }
    assert.deepEqual(errors, []);
    console.log(CODES.length + ' locales passed keyboard crop, layout, pixels and focus');
  } finally { await browser.close(); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
