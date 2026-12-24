// node test/start-dial-focus-browser.js <Chrome path> [--all-languages | --baseline]
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { CODES } = require('../i18n-core');
const row = (n, title = 'Site ' + n) => ({ url: 'https://focus-' + n + '.example/', title });
const key = n => row(n).url;
async function run(browser, languages) {
  const failed = [];
  for (const lang of languages) {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.setViewport({ width: 480, height: 320 });
      await page.emulateMediaFeatures([{ name:'prefers-reduced-motion', value:'reduce' }]);
      const dict = lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');
      await page.evaluateOnNewDocument((lang, dict) => {
        window.sultanPage = { i18n: () => ({ lang, dict }) };
      }, lang, dict);
      const url = pathToFileURL(path.resolve(process.env.START_FIXTURE_ROOT || path.join(__dirname,'..'), 'start.html'));
      url.hash = encodeURIComponent(JSON.stringify({ w:'none', motion:'off', d:[row(0),row(1),row(2)] }));
      await page.goto(url.href);
      await page.waitForSelector('#dials a');
      assert.equal(await page.evaluate(() => document.documentElement.lang), lang);
      const redraw = dials => page.evaluate(dials => window.dispatchEvent(new CustomEvent('sultan-start-list',{detail:{dials}})), dials);
      const focus = expected => page.evaluate(expected => {
        const node = expected === 'add' ? document.querySelector('#dials button.add') :
          expected === 'search' ? document.querySelector('form input') :
          [...document.querySelectorAll('#dials a')].find(a => a.dataset.key === expected);
        if (!node) throw Error('Missing focus target ' + expected);
        node.focus();
      }, expected);
      const active = () => page.evaluate(() => {
        const el = document.activeElement;
        return el?.dataset.key || (el?.matches('#dials button.add') ? 'add' : el?.matches('form input') ? 'search' : el?.tagName);
      });
      const entries = Array.from({length:12}, (_,n) => row(n));
      const cases = [
        ['retain', async () => {
          await redraw(entries.slice(0,3)); await focus(key(1));
          await page.evaluate(() => { window.priorDial = document.activeElement; });
          await redraw([row(0,'Retitled'),row(2),row(1,'Moved')]);
          assert.equal(await active(), key(1), 'retain same URL');
          assert.equal(await page.evaluate(() => window.priorDial !== document.activeElement), true);
        }],
        ['remove-neighbor', async () => {
          await redraw(entries.slice(0,3)); await focus(key(1));
          await redraw([row(0),row(2)]);
          assert.equal(await active(), key(2), 'nearest surviving tile');
          await redraw([]); assert.equal(await active(), 'add', 'empty grid Add button');
        }],
        ['add-capacity', async () => {
          await redraw(entries.slice(0,11)); await focus('add');
          await redraw(entries.slice(0,11).map(d => ({...d,title:'Renamed '+d.title})));
          assert.equal(await active(), 'add', 'Add survives a real redraw');
          await redraw(entries); assert.equal(await active(), key(11), 'full grid fallback');
        }],
        ['unchanged-external', async () => {
          await redraw(entries.slice(0,2)); await focus(key(0));
          await page.evaluate(() => { window.priorDial = document.activeElement; });
          await redraw(entries.slice(0,2));
          assert.equal(await page.evaluate(() => window.priorDial === document.activeElement), true, 'unchanged update keeps exact node');
          await focus('search'); await redraw([row(1,'Updated')]);
          assert.equal(await active(), 'search', 'never steal external keyboard focus');
        }],
        ['scroll-neighbor', async () => {
          await redraw(entries); await focus(key(11)); await redraw(entries.slice(0,11));
          assert.equal(await active(), key(10), 'last surviving tile focused');
          assert.equal(await page.evaluate(() => {
            const r = document.activeElement.getBoundingClientRect();
            return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
          }), true, 'focused tile remains visible in narrow viewport');
        }],
      ];
      for (const [name, check] of cases) {
        try {
          await check();
          console.log('PASS dial focus ' + lang + ' ' + name);
        } catch (error) {
          failed.push(lang+' '+name+': '+error.message);
          console.error('FAIL dial focus '+lang+' '+name+': '+error.message);
        }
      }
      assert.deepEqual(errors, [], lang+' renderer exceptions');
    } finally { await page.close(); }
  }
  assert.deepEqual(failed, []);
}
(async () => {
  const languages = process.argv.includes('--all-languages') ? CODES :
    process.argv.includes('--baseline') ? ['en-US'] : ['en-US','de','ar'];
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser, languages); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
