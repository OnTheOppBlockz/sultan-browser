// node test/history-ui.js <Chromium path>
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(6000);
  try {
    await page.emulateTimezone('America/New_York');
    await page.evaluateOnNewDocument(installUIStubs, 'en-US', {}, LANGUAGES);
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');

    // In July, midnight in New York is 04:00 UTC. A UTC date check
    // would incorrectly put the visit at 03:59:59 in today's list.
    const midnight = Date.UTC(2026, 6, 1, 4);
    const day = 86400000;
    assert.deepEqual(await page.evaluate(at => ['yesterday','today','week'].map(range =>
      historyBounds(range, new Date(at + 2000))), midnight),
    [[midnight - day, midnight], [midnight, midnight + day], [midnight - 6 * day, midnight + day]]);

    const main = fs.readFileSync(path.resolve(__dirname, '../main.js'), 'utf8');
    const map = vm.runInNewContext('(' + main.slice(main.indexOf('function hotkeyFor('), main.indexOf('function hotkeyHandler(')) + ')');
    const shortcut = map({ type:'keyDown', key:'H', control:true });
    assert.equal(shortcut, 'history');
    const press = key => page.keyboard.press(key);
    const focus = selector => page.waitForFunction(s => document.activeElement.matches(s), {}, selector);
    const input = '.history-controls input';
    const range = '.history-controls select';
    const remove = '.history-controls button';
    const single = '.history-list .btn';
    const cancel = '.history-question button:first-of-type';
    const confirm = '.history-question button:last-of-type';
    const question = () => page.$eval('#history-question', e => e.textContent);
    const rows = () => page.$$eval('.history-list .hist', list => list.length);
    const search = text => page.$eval(input, (el,value) => {
      el.value = value;
      el.dispatchEvent(new Event('input'));
    }, text);

    await page.evaluate(() => remember('https://recent.test/', 'Seconds ago'));
    await page.click('#btn-history');
    await focus(input);
    await page.select(range,'week');
    assert.equal(await rows(), 1);
    await press('Escape');
    await focus('#btn-history');
    await page.click('#crest');
    const menu = await page.$('::-p-xpath(//*[@id="gxmenu"]//button[kbd="Ctrl+H"])');
    assert(menu);
    await menu.click();
    await focus(input);
    await press('Escape');
    await focus('#btn-history');

    await page.evaluate(name => {
      clearTimeout(historyTimer);
      history.length = 0;
      const at = Date.now();
      for (let i = 0; i < 2000; i++) history.push({
        title: i === 1999 ? 'Cobalt Journal' : 'Notes ' + i,
        url: 'https://entries.test/' + (i === 1998 ? 'path-marker' : i), at:at-i,
      });
      settings.keepHistory = true;
      window.writes = [];
      window.sultan.historyKeep = visits => new Promise(resolve => {
        writes.push(visits.map(v => v.url));
        window.finishWrite = resolve;
      });
      testEvents.onHotkey(name);
    }, shortcut);
    await focus(input);
    assert.equal(await rows(), 2000);
    await page.type(input,'COBaLT');
    assert.equal(await rows(), 1);
    await search('PATH-MARKER');
    assert.equal(await rows(), 1);
    await press('Tab');
    await focus(range);
    await press('Tab');
    await focus(remove);
    await press('Enter');
    await focus(cancel);
    const prompt = await question();
    assert.match(prompt, /All · PATH-MARKER · 1/);
    await press('Tab');
    await focus(confirm);
    await press('Tab');
    await focus(cancel);
    await page.keyboard.down('Shift');
    await press('Tab');
    await page.keyboard.up('Shift');
    await focus(confirm);
    await press('Escape');
    await focus(remove);
    await page.click(single);
    await focus(cancel);
    assert.match(await question(), /https:\/\/entries\.test\/path-marker/);
    await press('Escape');
    await focus(single);
    assert.equal(await page.evaluate(() => writes.length), 0);

    // Emptying the live results must leave the original question and
    // target set intact, even if an input event arrives during confirmation.
    await search('notes 199');
    const count = await rows();
    assert.equal(count, 10);
    await page.click(remove);
    await focus(cancel);
    const bulk = await question();
    await search('no-such-entry');
    assert.equal(await rows(), 0);
    assert.equal(await page.$eval('.history-page [role=status]', n => n.textContent), 'No matches.');
    assert.equal(await question(), bulk);
    await focus(cancel);
    const saved = await page.evaluate(button => {
      document.querySelector(button).click();
      // Same call stack, before even one microtask or a lock.
      return [writes.length, writes[0]?.length, writes[0]?.includes('https://entries.test/199')];
    }, confirm);
    assert.deepEqual(saved, [1, 2000-count, false]);
    await press('Tab');
    await press('Escape');
    await focus('.history-question[aria-busy=true]');
    await page.evaluate(() => {
      remember('https://entries.test/199', 'Visited again');
      remember('https://other.test/', 'Fresh visit');
      finishWrite(true);
    });
    await focus(input);
    // The extra URL evicts the oldest entry at the 2,000-visit cap.
    assert.equal(await page.evaluate(() => history.length), 2000-count+2-1);
    await page.waitForFunction(() => writes.length === 2);
    assert.deepEqual(await page.evaluate(() => writes[1].slice(0,2)), ['https://other.test/', 'https://entries.test/199']);
    assert.equal(await page.evaluate(() => writes[1].includes('https://entries.test/1990')), false);
    await page.evaluate(() => finishWrite(true));
    await search('visited again');
    assert.equal(await rows(), 1);
    await page.click(single);
    await page.click(confirm);
    await page.evaluate(() => finishWrite(true));
    await focus(input);
    assert.equal(await rows(), 0);
    await page.evaluate(() => remember('https://entries.test/199', 'Visited again'));
    await search('visited again');
    assert.equal(await rows(), 1);
    await press('Escape');
    await focus('#btn-history');
    assert.deepEqual(errors, []);
    console.log('PASS  local ranges, recent visit, 2,000-entry search, keyboard, confirmation scopes and immediate saves');
  } finally { await page.close(); }
}

module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
