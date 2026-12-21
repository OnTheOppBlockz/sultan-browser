// node test/snapshot.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');
const { install } = require('../snapshot');

async function guards() {
  let handle, allowed = false;
  const guest = { getURL: () => 'https://example.org/', getType: () => 'webview',
    isDestroyed: () => false, capturePage: async () => ({ isEmpty: () => false, toDataURL: () => 'tile' }) };
  install({ ipcMain: { handle: (_, fn) => { handle = fn; } }, allowed: () => allowed,
    tabContents: (_, id) => id === 1 ? guest : null });
  assert.equal(await handle({}, 1, 'tile'), null);
  allowed = true;
  assert.equal(await handle({}, 2, 'tile'), null);
  assert.equal(await handle({}, 1, 'tile'), 'tile');
  assert.equal(await handle({}, 1, 'scroll', 'bad'), null);
  assert.equal(await handle({}, 1, 'save', new Uint8Array(20)), null);
  guest.getURL = () => 'file:///start.html';
  assert.equal(await handle({}, 1, 'tile'), null);
}

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  await page.evaluate(() => {
    current().view.getURL = () => 'https://example.org/';
    window.offset = 15;
    window.total = 250;
    window.sultan.snapshot = async (_, op, value) => {
      if (op === 'measure') return { height: total > 20000 ? 5000 : 100, total, y: offset };
      if (op === 'scroll') return (window.offset = value);
      if (op === 'save') { window.saved = [...value.slice(0,4)]; return true; }
      const tile = el('canvas', { width: 200, height: total > 20000 ? 5000 : 100 });
      const ctx = tile.getContext('2d');
      ctx.fillStyle = 'rgb(' + offset + ',0,0)';
      ctx.fillRect(0,0,200,100);
      return tile.toDataURL();
    };
    Object.defineProperty(navigator, 'clipboard', { value: { write: async items => {
      window.copied = (await items[0].getType('image/png')).size;
    } } });
    testEvents.onHotkey('snapshot');
  });
  await page.waitForSelector('.shot-actions button', { visible:true });
  const click = n => page.click('.shot-actions button:nth-child(' + n + ')');
  const area = '.shot-stage canvas';
  const info = () => page.$eval(area, c => [c.width,c.height,offset,c.getContext('2d').getImageData(0,c.height-1,1,1).data[0]]);
  await click(3);
  await page.waitForSelector(area);
  assert.deepEqual(await info(), [200,250,15,150]);
  const drag = async () => {
    const { x,y } = await (await page.$(area)).boundingBox();
    await page.mouse.move(x+5,y+5);
    await page.mouse.down();
    await page.mouse.move(x+75,y+45,{ steps:5 });
    await page.mouse.up();
  };
  const pixels = () => page.$eval(area, c => c.toDataURL());
  const before = await pixels();
  for (const n of [1,2]) {
    await click(n); await drag();
    assert.notEqual(await pixels(),before);
    await click(3); assert.equal(await pixels(),before);
  }
  await click(4);
  await page.waitForFunction(() => window.copied > 0);
  assert.equal(await page.evaluate(() => window.saved), undefined);
  await click(5);
  await page.waitForSelector(area, { hidden:true });
  assert.deepEqual(await page.evaluate(() => saved), [137,80,78,71]);
  await page.click('#btn-snapshot'); await click(2);
  await page.waitForSelector(area); await drag();
  assert.deepEqual((await info()).slice(0,2), [70,40]);
  await page.keyboard.press('Escape');
  await page.waitForSelector(area, { hidden:true });
  await page.click('#btn-snapshot'); await click(1);
  await page.waitForSelector(area);
  await page.evaluate(() => { pageSnapshot.cancel(); total = 27000; });
  await page.click('#btn-snapshot'); await click(3);
  await page.waitForSelector(area, { timeout: 30000 });
  assert.equal((await info())[1], 20000);
  assert.match(await page.$eval('.snapshot strong', n => n.textContent), /Height limit/);
  await page.evaluate(() => newTab());
  assert.equal(await page.$('.snapshot'), null);
  assert.deepEqual(errors, []);
}
(async () => {
  await guards();
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true });
  try { await run(browser); console.log('PASS snapshot'); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
