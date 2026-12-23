// node test/download-states.js <Chromium path>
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

  await page.evaluate(() => {
    window.sultan.downloadLocation = async command => {
      if (command === 'choose') return { folder:'/fixture', ask:true };
      if (command === 'automatic') return { folder:'/fixture', ask:false };
      return { folder:'', ask:true };
    };
    for (const id of [1,2,3]) downloadsList.set(id, {
      id, name:'item ' + id, state:'completed', total:42, started:Date.now()
    });
    window.sultan.downloadAction = async id => {
      if (id === 1) return true;
      if (id === 2) throw Error();
      return new Promise(resolve => { window.finish = resolve; });
    };
  });
  await page.click('#btn-downloads');
  const clear = '.download-list .row.end button';
  await page.waitForSelector(clear);
  const option = '.download-location input';
  assert(await page.$eval(option, b => b.disabled && b.checked));
  await page.click('.download-location button');
  assert(await page.$eval(option, b => !b.disabled && b.checked));
  await page.click(option);
  assert(await page.$eval(option, b => !b.checked));
  await page.click('.download-location button:last-child');
  assert(await page.$eval(option, b => b.disabled && b.checked));
  await page.focus(clear);
  await page.keyboard.press('Enter');
  assert(await page.$eval('#drawer input[type=search]', b => document.activeElement === b));
  assert.deepEqual(await page.$eval(clear, b => [b.disabled,b.textContent]), [true,'Loading…']);
  await page.evaluate(() => finish(false));
  await page.waitForFunction(() => document.querySelectorAll('.download-list .dl').length === 2);
  assert.deepEqual(await page.evaluate(() => [...downloadsList.keys()]), [2,3]);
  assert.equal(await page.$eval('#toast', e => e.textContent), 'Not available.');
  const remove = '.download-list [data-action="forget"]';
  await page.evaluate(() => { window.sultan.downloadAction = async () => { throw Error(); }; });
  await page.focus(remove);
  await page.keyboard.press('Enter');
  assert(await page.$eval(remove, b => document.activeElement === b.closest('.dl')));
  assert.equal(await page.$eval(remove, b => b.disabled), false);
  await page.evaluate(() => { window.sultan.downloadAction = async () => true; });
  await page.focus(clear);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.download-list .empty');
  assert(await page.$eval('#drawer input[type=search]', b => document.activeElement === b));
  await page.evaluate(() => {
    window.actions = [];
    window.sultan.downloadAction = async (id, action) => { actions.push([id,action]); return true; };
    testEvents.onDownload({ id:5, name:'photo.png', state:'progressing', canOpenAfter:true, received:1, total:40 });
  });
  const after = '[data-action="open-after"]';
  await page.waitForSelector(after);
  assert.equal(await page.$eval(after, b => b.checked),false);
  await page.click(after);
  assert(await page.$eval(after, b => b.checked));
  await page.click(after);
  assert.deepEqual(await page.evaluate(() => actions),[[5,'open-after'],[5,'cancel-open']]);
  // Pause rebuilds the row. The pending choice must follow the transfer
  // even when a progress event still contains the previous value.
  await page.evaluate(() => {
    window.sultan.downloadAction = (id, action) => new Promise(resolve => {
      actions.push([id,action]);
      window.settleChoice = resolve;
    });
    window.photo = data => testEvents.onDownload({ id:5, name:'photo.png', state:'progressing',
      canOpenAfter:true, received:2, total:40, ...data });
  });
  const choice = () => page.$eval(after, b => [b.checked,b.disabled]);
  const rowFocused = () => page.$eval(after, b => document.activeElement === b.closest('.dl'));
  await page.focus(after);
  await page.keyboard.press('Space');
  assert(await rowFocused());
  await page.evaluate(() => { photo({ paused:true, openAfter:false }); panelRedraw(); });
  assert.deepEqual(await choice(),[true,true]);
  assert(await rowFocused());
  await page.$eval(after, b => b.click());
  assert.equal(await page.evaluate(() => actions.length),3);
  await page.evaluate(() => settleChoice(true));
  assert(await rowFocused());
  assert.deepEqual(await choice(),[true,false]);
  await page.click(after);
  await page.evaluate(() => { photo({ openAfter:true }); panelRedraw(); });
  assert.deepEqual(await choice(),[false,true]);
  const search = '#drawer input[type=search]';
  await page.focus(search);
  await page.evaluate(() => settleChoice(false));
  assert(await page.$eval(search, input => document.activeElement === input));
  assert.deepEqual(await choice(),[true,false]);
  await page.click(after);
  await page.evaluate(() => {
    photo({ state:'completed', canOpenAfter:false, openAfter:false });
    panelRedraw();
    settleChoice(true);
  });
  assert.equal(await page.$(after),null);
  assert.equal(await page.evaluate(() => downloadsList.get(5).openAfter),false);
  // A native-disabled Cancel retains the row across a state-changing redraw.
  await page.evaluate(() => {
    window.sultan.downloadAction = () => new Promise(resolve => { window.settleCancel = resolve; });
    window.pending = data => testEvents.onDownload({ id:6, name:'pending.bin', state:'progressing', received:1, total:40, ...data });
    pending({});
  });
  const cancel = '[data-action="cancel"]';
  await page.waitForSelector(cancel);
  await page.focus(cancel);
  await page.keyboard.press('Enter');
  assert(await page.$eval(cancel, b => b.disabled && document.activeElement === b.closest('.dl')));
  await page.evaluate(() => { pending({ state:'cancelled', retryable:true }); panelRedraw(); });
  assert(await page.$eval('.dl[data-download="6"]', row => document.activeElement === row));
  await page.focus(search);
  await page.evaluate(() => settleCancel(true));
  assert(await page.$eval(search, input => document.activeElement === input));
  assert.deepEqual(errors,[]);
  console.log('PASS pending, partial failure, rejection, retry and empty downloads');
}
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
