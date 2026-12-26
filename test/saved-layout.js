// node test/saved-layout.js <Chromium path> [screenshot directory]
// Synthetic bookmarks, local history and simulated Electron APIs only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, output) {
  const failures = [];
  if (output) fs.mkdirSync(output, { recursive:true });
  for (const [lang, width, height, scale] of [['en-US',860,520,150], ['ar',860,520,150], ['de',1280,800,100]]) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.setOfflineMode(true);
      await page.setViewport({ width, height, deviceScaleFactor:1.5 });
      await page.evaluateOnNewDocument(installUIStubs, lang, lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
      await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
      await page.waitForSelector('.tab-select');
      await page.evaluate(async scale => {
        favorites = Array.from({length:18}, (_, i) => ({
          title: 'Saved ' + i + ' مثال '.repeat(24), url: 'https://example.test/' + i,
        }));
        for (let n = 0; n < 16; n++) favorites.push({ type:'folder', id:'d' + n,
          folderId: n ? 'd' + (n-1) : '', title: 'Level ' + n + ' フォルダー '.repeat(8) });
        favorites.push({ title:'Needle', folderId:'d15', url:'https://nested.test/article' });
        await saveSetting({ bookmarksBar:true, animations:'off' });
        visual.shellScale = String(scale);
        applyShellScale();
        document.getElementById('btn-favs').click();
      }, scale);
      await page.waitForSelector('.bm-items .fav');
      const fav = await page.evaluate(() => {
        const $ = sel => document.querySelector(sel);
        const fits = node => node.scrollWidth <= node.clientWidth + 1;
        const strip = $('.bm-strip');
        strip.lastElementChild.focus();
        const bar = strip.scrollWidth > strip.clientWidth && strip.scrollLeft > 0 && fits($('#bookmark-bar'));
        const picker = $('.bm-location select');
        const deep = picker.options[picker.options.length - 1].text.includes('Level 15') &&
          picker.options[picker.options.length - 1].text.includes('Level 0') && fits($('.bm-location'));
        const field = $('.bm-manager input[type=search]');
        field.value = 'Needle';
        field.dispatchEvent(new Event('input'));
        const detail = $('.bm-items .txt small');
        const path = detail.textContent.includes('Level 15') && fits($('.bm-items .fav')) &&
          !$('.bm-items .fav').draggable;
        field.value = '';
        field.dispatchEvent(new Event('input'));
        const edit = $('.bm-items .nav-btn');
        edit.click();
        $('.bm-editor input[dir=ltr]').value = 'https://example.test/1';
        $('.bm-editor .bm-actions button:last-child').click();
        const duplicate = !!$('.bm-editor [role=alert]').textContent && document.activeElement.matches('input[dir=ltr]');
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape', bubbles:true}));
        const cancel = $('.bm-editor').hidden && document.activeElement === edit && favorites[0].url.endsWith('/0');
        const [first, second] = document.querySelectorAll('.bm-items .fav');
        const dataTransfer = new DataTransfer();
        const drag = (target, type, clientY) => target.dispatchEvent(new DragEvent(type, { dataTransfer, clientY, bubbles:true, cancelable:true }));
        drag(first, 'dragstart', 1);
        drag(second, 'dragover', second.getBoundingClientRect().bottom - 1);
        first.scrollIntoView({block:'center', behavior:'instant'});
        const style = getComputedStyle(first);
        const insertion = first.previousElementSibling === second && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
        return { bar, deep, path, duplicate, cancel, insertion };
      });
      if (output) await page.screenshot({path:path.join(output, lang + '-drag.png')});
      await page.evaluate(() => {
        closePanel();
        history.length = 0;
        window.sultan.historyKeep = async () => true;
        testEvents.onHotkey('history');
      });
      await page.waitForSelector('.history-controls input');
      const hist = await page.evaluate(async () => {
        const $ = sel => document.querySelector(sel);
        const field = $('.history-controls input');
        const empty = !$('.history-list .hist');
        const change = () => field.dispatchEvent(new Event('input'));
        for (const i of [0,2]) history.push({ title:'Synthetic ' + i,
          url:'https://example.test/' + 'a'.repeat(270) + i, at:Date.now()-i*86400000 });
        change();
        const headings = document.querySelectorAll('.history-list h3').length === 2;
        field.value = 'Synthetic 2';
        change();
        $('.history-list .hist .btn').click();
        const prompt = $('.history-question');
        const wraps = prompt.scrollWidth <= prompt.clientWidth + 1 &&
          [...prompt.querySelectorAll('button')].every(b => b.getBoundingClientRect().right <= innerWidth);
        prompt.querySelector('button:last-child').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        const recovery = document.activeElement === field && !$('.history-list .hist') && history.length === 1;
        field.value = '';
        change();
        return { empty, headings, wraps, recovery, populated:!!$('.history-list .hist') };
      });
      for (const [key, ok] of Object.entries({...fav, ...hist})) if (!ok) failures.push(lang + ' ' + key);
      console.log(lang, width, fav, hist);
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
