// node test/shell-baseline.js <Chromium path> [--long]
// --long measures only the 30-tab scenario, extending it to 500 cycles.
// Simulated shell only. The first page in a fresh process and a repeat
// page share OS caches. Neither measures Electron launch or process RSS.
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { sample, session } = require('./performance');

async function panelCycles(page, limit) {
  const client = await page.createCDPSession();
  try {
    await page.evaluate(() => { closeModal(); closeQuick(); closePanel(); });
    const readings = [];
    for (let cycles = 0; cycles <= limit; cycles += 25) {
      if (cycles) await page.evaluate(() => {
        for (let i = 0; i < 25; i++) {
          document.getElementById('btn-history').click();
          if (drawer.hidden) throw Error('History failed to open');
          closePanel();
          toolbarEditor.open();
          if (modalEl.hidden) throw Error('Toolbar failed to open');
          closeModal();
          openQuick();
          closeQuick();
        }
      });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await client.send('HeapProfiler.collectGarbage');
      const attached = await page.evaluate(() => document.querySelectorAll('webview').length);
      const { documents, nodes, jsEventListeners } = await client.send('Memory.getDOMCounters');
      readings.push({ cycles, attached, documents, nodes, jsEventListeners,
        heapKiB: (await page.metrics()).JSHeapUsedSize / 1024 });
      assert.equal(attached, readings[0].attached);
    }
    return readings;
  } finally { await client.detach(); }
}

async function run() {
  const root = path.resolve(__dirname, '..');
  const extended = process.argv.includes('--long');
  for (const count of extended ? [30] : [1, 10, 30]) {
    const scenario = session(count);
    for (let trial = 1; trial <= 3; trial++) {
      const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
      try {
        const version = await browser.version();
        for (const phase of ['first', 'repeat']) {
          const stats = await sample(browser, root, scenario, async (page, data) => {
            if (phase === 'repeat' && count === 30) data.panels = await panelCycles(page, extended ? 500 : 50);
          });
          console.log(JSON.stringify({ version, trial, phase, ...stats }));
        }
      } finally { await browser.close(); }
    }
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
