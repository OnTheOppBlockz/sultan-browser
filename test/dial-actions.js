// node test/dial-actions.js /path/to/chrome
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const data = { w: 'none', d: ['one', 'two'].map(name => ({ url: 'https://' + name + '.example/' })) };
  const url = pathToFileURL(path.resolve(__dirname, '../start.html'));
  url.hash = encodeURIComponent(JSON.stringify(data));
  await page.goto(url.href);
  await page.evaluate(() => {
    window.actions = [];
    window.addEventListener('message', e => {
      if (e.data?.sultanStart) window.actions.push(e.data);
    });
  });
  const focus = () => page.evaluate(() => document.activeElement.dataset.action || document.activeElement.dataset.key);
  const check = async (key, expected) => {
    await page.keyboard.press(key);
    assert.equal(await focus(), expected, key);
  };
  await page.focus('#dials a');
  await page.keyboard.down('Shift');
  try { await page.keyboard.press('F10'); } finally { await page.keyboard.up('Shift'); }
  assert.equal(await focus(), 'edit', 'keyboard opens the action list');
  await check('ArrowDown', 'remove');
  await check('ArrowDown', 'edit');
  await check('ArrowUp', 'remove');
  await check('Home', 'edit');
  await check('End', 'remove');
  await page.keyboard.down('Control');
  try { await check('ArrowUp', 'remove'); } finally { await page.keyboard.up('Control'); }
  await check('Escape', data.d[0].url);
  assert.deepEqual(await page.evaluate(() => window.actions), []);
  await page.click('#dials a:nth-child(2)', { button: 'right' });
  assert.equal(await focus(), 'edit');
  await check('ArrowDown', 'remove');
  await check('Enter', data.d[1].url);
  await page.waitForFunction(() => window.actions.length > 0);
  assert.deepEqual(await page.evaluate(() => window.actions), [{ sultanStart: 'remove', value: data.d[1].url }]);
  assert.deepEqual(errors, []);
  console.log('Speed dial keyboard actions passed');
}

async function main() {
  const browser = await require('puppeteer-core').launch({ executablePath: process.argv[2], headless: true });
  try { await run(browser); } finally { await browser.close(); }
}
if (require.main === module) main().catch(err => { console.error(err); process.exitCode = 1; });
module.exports = run;
