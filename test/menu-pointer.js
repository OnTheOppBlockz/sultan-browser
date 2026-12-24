// Exercise the real menu without invoking Close. No synthetic CSS or forced pseudo-states.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {installUIStubs} = require('./appearance');
const {LANGUAGES} = require('../i18n-core');
const root = path.resolve(__dirname, '..');
const target = '#gxmenu .gm-item.danger';

async function check(browser, lang, theme) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.setViewport({width:860,height:520});
    await page.setOfflineMode(true);
    await page.evaluateOnNewDocument(installUIStubs, lang,
      lang === 'en-US' ? {} : require('../i18n/'+lang+'.json'), LANGUAGES);
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    await page.click('#btn-settings');
    await page.select('#look-shellTheme',theme);
    await page.keyboard.press('Escape');
    await page.focus('#crest');
    await page.keyboard.press('Enter');
    await page.waitForSelector(target,{visible:true});
    await page.keyboard.press('End');
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(document.querySelector('#gxmenu').getAnimations().map(a=>a.finished));
    });
    const before = await page.$eval(target, el => {
      const r=el.getBoundingClientRect();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return {
        theme:document.documentElement.dataset.shellTheme, focused:el.matches(':focus-visible'),
        hit:el.contains(hit), role:el.getAttribute('role'),
        hover:matchMedia('(hover:hover)').matches, fine:matchMedia('(pointer:fine)').matches
      };
    });
    console.log(lang,theme,JSON.stringify(before));
    assert.equal(before.theme,theme);
    assert.equal(before.role,'menuitem');
    assert(before.focused && before.hit,'End must focus a visible Close item');
    await page.mouse.move(430,250);
    await page.$eval(target, el => el.addEventListener('mousemove',e=>{
      if (e.isTrusted) el.dataset.pointerSeen='yes';
    },{once:true}));
    await page.hover(target);
    const hover = await page.$eval(target, async el => {
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return {trusted:el.dataset.pointerSeen==='yes', hover:el.matches(':hover'),
        color:getComputedStyle(el).color, overlay:getComputedStyle(el).backgroundColor};
    });
    console.log(lang,theme,JSON.stringify(hover));
    await page.keyboard.press('Escape');
    assert(await page.$eval('#crest',el=>el===document.activeElement && el.getAttribute('aria-expanded')==='false'));
    assert.deepEqual(errors,[]);
    assert(hover.trusted && hover.hover,'A trusted pointer move must activate CSS hover');
    assert.notEqual(hover.overlay,'rgba(0, 0, 0, 0)');
  } finally { await page.close(); }
}

async function run(chrome) {
  const browser = await require('puppeteer-core').launch({executablePath:chrome,pipe:true});
  try {
    console.log(await browser.version());
    const failures=[];
    for (const lang of ['en-US','de','ar','he']) for (const theme of ['dark','light']) {
      try { await check(browser,lang,theme); }
      catch(e) { failures.push([lang,theme,e.message]); }
    }
    assert.deepEqual(failures,[]);
    console.log('PASS 8/8 real menu hover and keyboard checks');
  } finally { await browser.close(); }
}
if (require.main===module) run(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
