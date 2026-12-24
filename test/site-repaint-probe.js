// Diagnostic only. Never use these screenshots as replacement baselines.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {captureViews, settle} = require('./visual-regression');
const {difference} = require('./visual-matrix');

async function state(page) {
  return page.evaluate(() => {
    const button = document.querySelector('#url-lock');
    const css = getComputedStyle(button);
    return {
      rect: button.getBoundingClientRect().toJSON(),
      radius: css.borderRadius, background: css.backgroundColor,
      expanded: button.getAttribute('aria-expanded'), focus: document.activeElement.id,
      hover: button.matches(':hover'), scale: devicePixelRatio,
      panel: document.querySelector('#site-info').matches(':popover-open')
    };
  });
}

// Force a paint of a small or large area, then restore the exact inline style.
// Wait through a paint on both sides so the changes cannot be coalesced.
async function repaint(page, selector) {
  const prior = await page.$eval(selector, el => {
    const old = el.getAttribute('style');
    el.style.setProperty('background-color', 'magenta', 'important');
    return old;
  });
  try {
    await settle(page);
  } finally {
    await page.$eval(selector, (el, old) => {
      if (old === null) el.removeAttribute('style');
      else el.setAttribute('style', old);
    }, prior);
    await settle(page);
  }
}

async function run(chrome, out, ...args) {
  if (!chrome || !out || args.length > 1 || (args.length && args[0] !== '--disable-partial-raster'))
    throw Error('Usage: node test/site-repaint-probe.js <chrome> <new directory> [--disable-partial-raster]');
  fs.mkdirSync(out);
  const browser = await require('puppeteer-core').launch({executablePath:chrome, pipe:true, args});
  const report = {browser:await browser.version(), platform:process.platform, args, rows:[]};
  try {
    const context = await browser.createBrowserContext();
    await captureViews(context, 'he', {width:1100,height:760,deviceScaleFactor:1}, async (page, name) => {
      if (name !== 'site-dark') return;
      const snapshot = label => page.screenshot({path:path.join(out, label + '.png')});
      async function trial(prefix) {
        const initial = await state(page);
        report[prefix] = initial;
        assert.equal(initial.panel, true);
        const base = Buffer.from(await snapshot(prefix + '-initial'));
        for (const [label, selector] of [
          ['control', null], ['local', '#url-lock'], ['wide', '.url-frame'],
          ['local-again', '#url-lock'], ['wide-again', '.url-frame'], ['settled', null]
        ]) {
          if (selector) await repaint(page, selector);
          else await settle(page);
          assert.deepEqual(await state(page), initial);
          const image = Buffer.from(await snapshot(prefix + '-' + label));
          const diff = await difference(page, base, image);
          report.rows.push({prefix, label, ...diff});
          console.log(prefix, label, diff.pixels, diff.bounds || '');
        }
      }
      await trial('original');
      // Diagnostic variants only. Compare to its own initial frame, never to the fixture.
      for (const [prefix, content] of [
        ['square', '#url-lock {border-radius:0!important}'],
        ['unclipped', '.url-frame {clip-path:none!important}'],
        ['both', '#url-lock {border-radius:0!important} .url-frame {clip-path:none!important}']
      ]) {
        const style = await page.addStyleTag({content});
        try {
          await settle(page);
          await trial(prefix);
          if (prefix !== 'unclipped') assert.equal(report[prefix].radius, '0px');
          if (prefix !== 'square') {
            assert.equal(await page.$eval('.url-frame', el => getComputedStyle(el).clipPath), 'none');
          }
          assert.deepEqual({...report[prefix], radius:report.original.radius}, report.original);
        } finally {
          await style.evaluate(el => el.remove());
          await settle(page);
          assert.deepEqual(await state(page), report.original);
        }
      }
    });
    assert.equal(report.rows.length, 24);
    if (report.rows.some(row => row.pixels !== 0)) process.exitCode = 1;
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  }
}
if (require.main === module) run(...process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
