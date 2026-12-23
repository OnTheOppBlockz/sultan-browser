// Compare the local shell in one Chromium process with identical simulated
// Electron services. No websites, saved profiles or actual guest processes.
// node test/performance.js <Chrome path> <baseline checkout> [samples]
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');
const root = path.resolve(__dirname, '..');

function instrument(scenario) {
  const init = window.sultan.init;
  const create = document.createElement.bind(document);
  const counters = window.restoreMetrics = { mutes: 0, scrolls: 0, views: 0 };
  const scroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (...args) {
    if (this.matches('.tab')) counters.scrolls++;
    return scroll.apply(this, args);
  };
  document.createElement = (tag, ...args) => {
    const node = create(tag, ...args);
    if (tag === 'webview') {
      counters.views++;
      node.setAudioMuted = value => { counters.mutes++; node.testMuted = value; };
      node.loadURL = async url => { node.src = url; };
    }
    return node;
  };
  window.sultan.init = async () => {
    const data = await init();
    data.restoreTabs = scenario.saved;
    data.pinned = scenario.pinned || [];
    data.workspaces = scenario.spaces || [];
    Object.assign(data.settings, { restoreTabs: true, animations: 'off' }, scenario.preferences);
    const observer = new MutationObserver(() => {
      if (!interfaceReady) return;
      counters.readyMs = performance.now();
      counters.restoreMs = counters.readyMs - counters.begin;
      observer.disconnect();
    });
    observer.observe(document.querySelector('#tabs'), { childList: true });
    counters.begin = performance.now();
    return data;
  };
}

function session(count) {
  return { saved: Array.from({ length: count }, (_, i) => ({
    url: 'https://example.test/' + i, title: 'Tab ' + i, active: i === 0, ws: 0,
  })) };
}

async function sample(browser, dir, scenario, check) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(7500);
  try {
    await page.setViewport({ width: 1280, height: 800 });
    await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
    await page.evaluateOnNewDocument(instrument, scenario);
    await page.goto(pathToFileURL(path.resolve(dir, 'index.html')).href);
    await page.waitForFunction(() => window.restoreMetrics?.readyMs > 0);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const stats = await page.evaluate(() => ({
      ...window.restoreMetrics, attached: document.querySelectorAll('#views webview').length,
      tabs: tabs.length, awake: tabs.filter(t => !t.sleeping).length,
    }));
    assert.equal(stats.tabs, Math.max(1, scenario.saved.length) + (scenario.pinned?.length || 0));
    assert.equal(stats.awake, 1);
    const client = await page.createCDPSession();
    await client.send('HeapProfiler.collectGarbage');
    stats.heapKiB = (await page.metrics()).JSHeapUsedSize / 1024;
    await client.detach();
    if (check) await check(page, stats);
    assert.deepEqual(errors, []);
    return stats;
  } finally { await page.close(); }
}

function median(rows, field) {
  const values = rows.map(r => r[field]).sort((a, b) => a - b);
  return Number(values[Math.floor(values.length / 2)].toFixed(2));
}

async function compare(browser, before, repeats = 9) {
  assert(Number.isInteger(repeats) && repeats > 0 && repeats % 2, 'Use an odd sample count');
  console.log(await browser.version(), 'Median of', repeats, 'measured loads after one warm-up per case');
  for (const count of [1, 10, 30, 50]) {
    const scenario = session(count);
    const cases = [{ name: 'before', dir: before, rows: [] }, { name: 'after', dir: root, rows: [] }];
    for (let i = 0; i <= repeats; i++) {
      for (const entry of (i % 2 ? [...cases].reverse() : cases)) {
        const stats = await sample(browser, entry.dir, scenario);
        if (i) entry.rows.push(stats);
      }
    }
    for (const { name, rows } of cases) {
      const fields = ['readyMs', 'restoreMs', 'heapKiB', 'attached', 'views', 'mutes', 'scrolls'];
      console.log(count, name, JSON.stringify(Object.fromEntries(fields.map(field => [field, median(rows, field)]))));
    }
  }
}

module.exports = { sample, session, compare };
if (require.main === module) {
  (async () => {
    if (!process.argv[3]) throw new Error('Provide Chrome and a baseline checkout.');
    const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
    try { await compare(browser, process.argv[3], Number(process.argv[4] || 9)); }
    finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
