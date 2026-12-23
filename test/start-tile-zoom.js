// node test/start-tile-zoom.js <Chromium path>
// Narrow CSS viewports simulate the available space at increased page zoom.
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');

async function run() {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], headless: true });
  try {
    const page = await browser.newPage();
    const d = Array.from({ length: 5 }, (_, i) => ({
      title: 'موقع طويل · 東京 · Example ' + i,
      url: 'https://site-' + i + '.example/'
    }));
    const url = pathToFileURL(path.resolve(__dirname, '../start.html'));
    let cases = 0;
    for (const c of [false, true]) {
      url.hash = encodeURIComponent(JSON.stringify({ d, c, w: 'none' }));
      await page.goto(url.href);
      await page.waitForSelector('#dials a');
      for (const width of [200, 240, 320, 640, 1280]) {
        await page.setViewport({ width, height: 640 });
        for (const reduced of [true, false]) {
          await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }]);
          const failures = await page.evaluate(() => {
            const grid = document.getElementById('dials');
            const bad = [];
            for (const dir of ['ltr', 'rtl']) for (const size of ['auto','small','medium','large']) {
              document.documentElement.dir = dir;
              document.documentElement.dataset.tileSize = size;
              const bounds = grid.getBoundingClientRect();
              for (const tile of grid.children) {
                const box = tile.getBoundingClientRect();
                if (box.left < bounds.left - 1 || box.right > bounds.right + 1 || box.width < 100) {
                  bad.push([dir, size, bounds.width, box.width]);
                  break;
                }
              }
            }
            return bad;
          });
          assert.deepEqual(failures, [], JSON.stringify({ width, c, reduced, failures }));
          cases += 8;
        }
      }
    }
    console.log('PASS', cases, 'tile grid layouts');
  } finally { await browser.close(); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
