// node test/capture-search.js <Chromium path> [screenshot directory]
// Synthetic tiles, page search and simulated Electron APIs only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, output) {
  const failures = [];
  if (output) fs.mkdirSync(output, { recursive:true });
  for (const [lang, width, height, scale] of [['en-US',860,640,125], ['ar',860,640,150], ['de',1280,800,100]]) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.setOfflineMode(true);
      await page.setViewport({ width, height, deviceScaleFactor:1.25 });
      await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
      await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
      await page.waitForSelector('.tab-select');
      await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
      const shot = async name => {
        if (output) await page.screenshot({path:path.join(output, lang + '-' + name + '.png')});
      };
      await page.evaluate(scale => {
        visual.shellScale = String(scale);
        applyShellScale();
        const view = current().view;
        view.getURL = () => 'https://example.test/article';
        view.findInPage = () => 101;
        view.stopFindInPage = () => {};
        const tile = el('canvas', { width:1000, height:800 });
        const ctx = tile.getContext('2d');
        ctx.fillStyle = '#456';
        ctx.fillRect(0,0,tile.width,tile.height);
        ctx.fillStyle = '#89a';
        ctx.fillRect(50,60,650,160);
        const png = tile.toDataURL();
        window.sultan.snapshot = async (_,op,y) => {
          if (op === 'measure') return {width:1200, height:800, total:3200, y:window.shotAt||0};
          if (op === 'scroll') return window.shotAt = y;
          if (op === 'tile') return png;
          throw Error('Unexpected export');
        };
        Object.defineProperty(navigator,'clipboard',{value:{
          write:async () => { throw new DOMException('Denied','NotAllowedError'); }
        }});
        testEvents.onHotkey('snapshot');
      },scale);
      const area = '.shot-stage canvas';
      const action = n => page.click('.shot-actions button:nth-child(' + n + ')');
      const drag = async (x,y,dx,dy) => {
        await page.mouse.move(x,y);
        await page.mouse.down();
        await page.mouse.move(x+dx,y+dy,{steps:3});
        await page.mouse.up();
      };
      await page.waitForSelector(area);
      const r = await (await page.$(area)).boundingBox();
      const x = Math.ceil(r.x)+90, y = Math.ceil(r.y)+70;
      await drag(x,y,0,0);
      const tiny = await page.$eval(area,c => c.width === 1000 && c.height === 800);
      await drag(x,y,-65,-46);
      await page.waitForSelector('.snapshot:not(.sending) .shot-actions button:nth-child(5)',{timeout:5000});
      const [w,h] = await page.$eval(area,c => [c.width,c.height]);
      const crop = Math.abs(w - 65000/r.width) <= 1 && Math.abs(h - 36800/r.height) <= 1;
      const toolFocus = await page.evaluate(() => document.activeElement.matches('.shot-actions [aria-pressed=true]'));
      const unavailable = () => page.$eval('.shot-actions button:nth-child(3)', b => b.disabled || b.ariaDisabled === 'true');
      const empty = await unavailable();
      await action(2);
      const canvas = await (await page.$(area)).boundingBox();
      await drag(canvas.x+3,canvas.y+3,24,16);
      const enabled = !await unavailable();
      await page.focus('.shot-actions button:nth-child(3)');
      await page.keyboard.press('Enter');
      const restored = await page.evaluate(() => document.activeElement.matches('.shot-actions [aria-pressed=true]'));
      const undone = await unavailable();
      await action(4);
      await page.waitForFunction(() => document.querySelector('.snapshot [role=status]').textContent === T('Snapshot failed'),{timeout:5000});
      await shot('undo');
      await page.keyboard.press('Escape');
      await page.evaluate(() => testEvents.onHotkey('snapshot'));
      await page.waitForSelector(area);
      await action(2);
      await page.waitForFunction(() => document.querySelector('.shot-stage canvas')?.height === 3200 && document.querySelector('dialog').className === 'snapshot');
      const scroll = await page.$eval('.shot-stage', s => {
        s.scrollTop = s.scrollHeight;
        return s.scrollTop > 0 && s.querySelector('canvas').height === 3200;
      });
      await page.keyboard.press('Escape');
      await page.evaluate(() => testEvents.onHotkey('find'));
      await page.type('#find-input','absent');
      const find = await page.evaluate(() => {
        pageFind.result(current(),{requestId:101,finalUpdate:true,matches:0});
        const bar = document.getElementById('findbar');
        const status = document.getElementById('find-count');
        return status.role === 'status' && status.textContent === T('No matches') &&
          bar.scrollWidth <= bar.clientWidth+1 && document.getElementById('find-input').clientWidth > 50;
      });
      await shot('find');
      await page.keyboard.press('Escape');
      await page.evaluate(() => testEvents.onHotkey('palette'));
      await page.waitForSelector('.palette input');
      await page.keyboard.press('ArrowDown');
      const palette = await page.evaluate(() => {
        const input = document.querySelector('.palette input');
        const list = document.getElementById('command-results');
        // Stress the hint column at a narrow dialog width without shrinking the host window.
        input.closest('.palette').style.maxWidth = '340px';
        const keys = [...list.querySelectorAll('kbd')].filter(k => k.textContent.includes('+'));
        const longest = keys.sort((a,b) => b.textContent.length - a.textContent.length)[0];
        const shortcut = longest.textContent;
        const filter = value => {
          input.value = value;
          input.dispatchEvent(new Event('input'));
        };
        filter('absent-9191919');
        const cleared = !input.getAttribute('aria-activedescendant') && !list.querySelector('[aria-selected=true]');
        filter(shortcut);
        const selected = list.querySelector('[aria-selected=true]');
        const active = selected && selected.id === input.getAttribute('aria-activedescendant') &&
          selected === list.firstElementChild && list.querySelectorAll('[aria-selected=true]').length === 1;
        const hints = [...list.querySelectorAll('kbd')];
        return {cleared,active,wrapped:hints.length > 0 && hints.every(k => k.scrollWidth <= k.clientWidth + 1)};
      });
      await shot('palette');
      const checks = {tiny,crop,toolFocus,empty,enabled,undone,restored,scroll,find,...palette};
      for (const [key, ok] of Object.entries(checks)) if (!ok) failures.push(lang + ' ' + key);
      console.log(lang,width,checks);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  assert.deepEqual(failures, []);
}
module.exports = run;
if (require.main === module) (async () => {
  const browser = await require('puppeteer-core').launch({ executablePath:process.argv[2], pipe:true });
  try { await run(browser,process.argv[3]); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
