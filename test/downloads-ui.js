// node test/downloads-ui.js <Chromium path>
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');
const { finished } = require('../download-actions');

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(6000);
  try {
    await page.emulateTimezone('Europe/Berlin');
    await page.setViewport({ width: 860, height: 520 });
    await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    const blob = finished({ getURLChain: () => ['blob:https://files.test/id'] }, 'cancelled');
    await page.evaluate(retryBlob => {
      // The first pair straddles local midnight but shares one UTC date.
      // The second pair straddles the Berlin clock jump on the same local day.
      const times = ['2026-03-28T22:59:59Z','2026-03-28T23:00:00Z',
        '2026-03-29T00:59:59Z','2026-03-29T01:00:00Z','2026-03-29T21:59:59Z','2026-03-29T22:00:00Z'];
      const kinds = ['completed','cancelled','interrupted','failed','cancelled','interrupted'];
      times.forEach((time,i) => testEvents.onDownload({
        id:i+1, started:Date.parse(time), state:kinds[i], received:kinds[i] === 'completed' ? 40 : 20, total:40,
        name:'file-' + i, pageTitle:i === 1 ? 'Cedar Notes' : undefined,
        retryable:i === 3 ? retryBlob : true, stream:i === 4, private:i === 5,
      }));
      window.sultan.downloadAction = async () => true;
      testEvents.onHotkey('downloads');
    }, !!blob.retry);
    await page.waitForSelector('.download-list .dl');
    const layout = () => page.evaluate(() => {
      const result = [];
      for (const n of document.querySelectorAll('.download-list h3,.dl')) {
        if (n.matches('h3')) result.push([n.textContent]);
        else result.at(-1).push(Number(n.dataset.download));
      }
      return result;
    });
    const dates = [['Monday, March 30, 2026',6],['Sunday, March 29, 2026',5,4,3,2],['Saturday, March 28, 2026',1]];
    assert.deepEqual(await layout(), dates);
    assert.deepEqual(await page.$$eval('[data-action=retry]', rows => rows.map(e => Number(e.closest('.dl').dataset.download))), [3,2]);
    // A terminal report may refine its byte totals without changing layout.
    // The existing row and its focused control must survive that update.
    const completed = '.dl[data-download="1"]';
    await page.focus(completed + ' [data-action=forget]');
    await page.evaluate(() => { window.completeControl = document.activeElement; });
    assert(await page.evaluate(()=>completeControl.matches('.dl[data-download="1"] [data-action=forget]')));
    // Preserve the initial retryable layout flag; only byte totals are corrected.
    await page.evaluate(async () => {
      testEvents.onDownload({id:1,state:'completed',name:'file-0',retryable:true,received:80,total:80});
      await new Promise(requestAnimationFrame);
    });
    assert.equal(await page.$eval(completed+' .meta',n=>n.textContent),
      await page.evaluate(()=>T('Done · ')+downloadSize(80)));
    assert(await page.evaluate(()=>document.activeElement===completeControl && completeControl.isConnected));
    // Structural redraws also reuse the unchanged completed row.
    await page.evaluate(() => {
      testEvents.onDownload({id:1,state:'completed',name:'file-0',retryable:true,received:90,total:90});
      testEvents.onDownload({id:7,state:'cancelled',name:'temporary.bin',received:0,total:1});
      panelRedraw();
    });
    assert.equal(await page.$eval(completed+' .meta',n=>n.textContent),
      await page.evaluate(()=>T('Done · ')+downloadSize(90)));
    assert(await page.evaluate(()=>document.activeElement===completeControl && completeControl.isConnected));
    await page.evaluate(()=>{downloadsList.delete(7);panelRedraw();});
    assert.deepEqual(await layout(),dates);
    const search = async text => page.$eval('.download-page input', (input, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }, text);
    const top = await page.evaluate(() => drawerBody.scrollTop = Math.min(140, drawerBody.scrollHeight - drawerBody.clientHeight));
    assert(top > 0);
    await search('ceDAR');
    assert.deepEqual(await layout(), [[dates[1][0],2]]);
    await search('FILE-0');
    assert.deepEqual(await layout(), [[dates[2][0],1]]);
    await search('');
    assert.deepEqual(await layout(), dates);
    assert.equal(await page.evaluate(() => drawerBody.scrollTop), top);

    const progress = async patch => page.evaluate(async data => {
      testEvents.onDownload({ id: 8, state:'progressing', name:'new.bin', total:0, speed:10, received:100, ...data });
      await new Promise(requestAnimationFrame);
    }, patch);
    await progress({});
    const row = '.dl[data-download="8"]';
    const meta = () => page.$eval(row + ' .meta', el => el.textContent);
    assert.equal(await page.$eval(row + ' .prog', e => e.getAttribute('aria-valuenow')), null);
    assert.equal(await meta(), await page.evaluate(() => downloadSize(100) + ' · ' + downloadSize(10,true)));
    const pause = row + ' [data-action=pause]';
    await page.evaluate(() => {
      window.calls = [];
      window.sultan.downloadAction = (id, name) => {
        calls.push([id,name]);
        return name === 'pause' ? new Promise(resolve => { window.completePause = resolve; }) : Promise.resolve(true);
      };
    });
    await page.focus(pause);
    await page.keyboard.press('Enter');
    await page.evaluate(() => { window.pressed = document.activeElement; });
    await progress({ received:120, total:300 });
    assert(await page.evaluate(() => document.activeElement === window.pressed));
    await page.evaluate(() => document.querySelector('[data-action=forget]').click());
    await page.waitForFunction(() => downloadsList.size === 6);
    assert(await page.evaluate(() => window.pressed === document.activeElement &&
      window.pressed.isConnected && window.pressed.getAttribute('aria-busy') === 'true'));
    await progress({ received:150, total:300, paused:true });
    assert.equal(await page.evaluate(() => downloadsList.get(8).speed), 0);
    assert((await meta()).includes(await page.evaluate(() => downloadSize(0,true))));
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => calls.filter(([id]) => id === 8).length), 1);
    await page.evaluate(() => completePause(true));
    await page.waitForFunction(() => document.activeElement.textContent === 'Resume');
    await page.keyboard.press('Enter');
    await progress({ received:180, total:300, speed:20, paused:false });
    assert((await meta()).endsWith(await page.evaluate(() => downloadETA.format(6, 'second'))));
    assert.equal(await page.evaluate(() => calls.at(-1)[1]), 'resume');
    await page.evaluate(async () => {
      const cleaner = cleanerSection();
      for (const box of cleaner.querySelectorAll('input')) box.checked = box.dataset.clean === 'downloads';
      cleaner.querySelector('button').click();
    });
    await page.waitForFunction(() => downloadsList.size === 1 && document.querySelectorAll('.dl').length === 1);
    assert(await page.evaluate(() => downloadsList.has(8) && drawer.contains(document.activeElement)));

    // Streams can omit a native rate. Do not average in the paused time.
    // Simulate one second of sending bytes after a long pause.
    await progress({ received:180, total:300, speed:null, paused:true, title:'Road Map', path:'renamed.bin' });
    await progress({ received:180, total:300, speed:null, paused:false, path:'renamed.bin' });
    assert.equal(await page.evaluate(() => downloadsList.get(8).speed), 0);
    await page.evaluate(async () => {
      const now = Date.now;
      const resumed = downloadsList.get(8).sampleTime;
      try {
        Date.now = () => resumed + 1000;
        testEvents.onDownload({ id:8, name:'new.bin', path:'renamed.bin', state:'progressing', received:200, total:300 });
      } finally { Date.now = now; }
      await new Promise(requestAnimationFrame);
    });
    assert((await meta()).endsWith(await page.evaluate(() => downloadETA.format(5,'second'))));
    for (const q of ['ROAD map', 'NEW.BIN', 'renamed.BIN']) {
      await search(q);
      assert(await page.$(row));
    }
    await search('');
    // Both instances of 02:30 belong to the same 25-hour October day.
    await page.evaluate(async () => {
      const times = ['2026-10-24T21:59:59Z','2026-10-24T22:00:00Z','2026-10-25T00:30:00Z',
        '2026-10-25T01:30:00Z','2026-10-25T22:59:59Z','2026-10-25T23:00:00Z'];
      times.forEach((time,i) => testEvents.onDownload({
        id:10+i, name:'autumn-' + i, state:'completed', started:Date.parse(time), received:1, total:1,
      }));
      await new Promise(requestAnimationFrame);
    });
    await search('AUTUMN-');
    assert.deepEqual(await layout(), [['Monday, October 26, 2026',15],['Sunday, October 25, 2026',14,13,12,11],
      ['Saturday, October 24, 2026',10]]);

    // Close the drawer before the bulk forget replies. The badge must
    // reflect the hidden, still-active transfer even without a new report.
    await page.evaluate(() => {
      dlBadge.hidden = true;
      window.replies = [];
      window.sultan.downloadAction = () => new Promise(resolve => replies.push(resolve));
      document.querySelector('.download-list .row.end button').click();
      closePanel();
      replies.forEach(resolve => resolve(true));
    });
    await page.waitForFunction(() => downloadsList.size === 1);
    assert(await page.evaluate(() => drawer.hidden && downloadsList.has(8) && !dlBadge.hidden));

    // One finished row remains after cancellation. A late per-row
    // response must clear a stale dot and stay removed after reopening.
    await page.evaluate(() => {
      testEvents.onDownload({ id:8, name:'new.bin', state:'cancelled', received:200, total:300 });
      testEvents.onHotkey('downloads');
    });
    await page.waitForSelector(row + ' [data-action=forget]');
    await page.evaluate(() => {
      dlBadge.hidden = false;
      document.querySelector('.dl [data-action=forget]').click();
      closePanel();
      replies.at(-1)(true);
    });
    await page.waitForFunction(() => downloadsList.size === 0);
    assert(await page.evaluate(() => drawer.hidden && dlBadge.hidden));
    await page.click('#btn-downloads');
    await page.waitForSelector('.download-list .empty');
    assert.deepEqual(errors, []);
    console.log('PASS  local midnight, DST, retry visibility, search, scroll, ETA, controls, Cleaner and closed-panel badges');
  } finally { await page.close(); }
}

module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
