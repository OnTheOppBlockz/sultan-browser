// node test/panel-lifetime.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.emulateTimezone('Europe/Berlin');
  await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');

  const result = await page.evaluate(async () => {
    closeModal();
    closeQuick();
    closePanel();
    const bodies = '#drawer-body, #modal-body, #quick-body';
    const retained = () => [...document.querySelectorAll(bodies)].map(b => b.childElementCount);
    for (let i = 0; i < 50; i++) {
      document.getElementById('btn-history').click();
      if (drawer.hidden) throw Error('History failed to open');
      closePanel();
      toolbarEditor.open();
      if (modalEl.hidden) throw Error('Toolbar failed to open');
      closeModal();
      openQuick();
      closeQuick();
      if (retained().some(Boolean)) throw Error('Retained content in cycle ' + i);
    }
    let complete;
    openPanel('late', 'Late', async body => {
      await new Promise(resolve => { complete = resolve; });
      body.append(document.createElement('span'));
    });
    closePanel();
    complete();
    await Promise.resolve();
    return retained();
  });
  assert.deepEqual(result,[0,0,0]);
  assert.deepEqual(errors,[]);
  console.log('PASS 50 cycles and a delayed drawer response');
}
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
