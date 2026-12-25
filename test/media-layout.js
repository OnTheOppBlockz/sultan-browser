// node test/media-layout.js <Chromium path> [screenshot directory]
// Synthetic media, downloads and simulated Electron APIs only.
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
      await page.emulateMediaFeatures([{ name:'prefers-reduced-motion', value:'reduce' }]);
      const shot = async name => {
        if (output) await page.screenshot({path:path.join(output, lang + '-' + name + '.png')});
      };
      const player = await page.evaluate(async scale => {
        visual.shellScale = String(scale);
        applyShellScale();
        newTab();
        newTab();
        const others = tabs.filter(t => t.id !== activeId);
        others.forEach((t,i) => {
          t.title = 'Track ' + i + ' · موسيقى音楽'.repeat(48);
          t.view.isCurrentlyAudible = () => true; t.heard = true; // the engine announced sound
          t.view.isAudioMuted = () => false;
        });
        scanMini();
        miniNext.focus();
        miniNext.click();
        const next = document.activeElement === miniNext && miniSrc.view === others[1].view;
        const span = document.querySelector('#mp-title span');
        const title = span.clientWidth > 0 && span.scrollWidth > span.clientWidth &&
          getComputedStyle(span).textOverflow === 'ellipsis' && miniPlay.ariaLabel.includes(others[1].title);
        const box = urlEl.getBoundingClientRect();
        const fit = [miniNext, miniPlay, span].every(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= innerWidth &&
            (r.top >= box.bottom || r.bottom <= box.top || r.left >= box.right || r.right <= box.left);
        });
        toast('Private videos can’t be shown right now. Try again.'.repeat(2) + ' ×');
        const r = toastEl.getBoundingClientRect();
        const toastFits = toastEl.textContent.includes('×') && r.left >= 0 && r.right <= innerWidth &&
          r.bottom <= innerHeight && toastEl.scrollWidth <= toastEl.clientWidth + 1;
        return { next, title, fit, toastFits };
      }, scale);
      await shot('mini');
      const focus = await page.evaluate(() => {
        const tab = tabs.find(t => t.view === miniSrc.view);
        miniPaused.set(tab.view, {url:miniSrc.url, at:Date.now()});
        scanMini();
        const paused = miniEl.classList.contains('paused') && miniPlay.title === T('Play');
        miniNext.focus();
        tab.tabMuted = true;
        scanMini();
        const muted = miniNext.hidden && !miniEl.classList.contains('paused') && miniPlay.title === T('Pause');
        const fallback = document.activeElement === miniPlay;
        urlEl.focus();
        tab.tabMuted = false;
        scanMini();
        tab.tabMuted = true;
        scanMini();
        return { paused, muted, fallback, keepFocus:document.activeElement === urlEl };
      });
      await shot('single');
      // The toolbar may place Play outside the player and omit the title.
      await page.evaluate(() => {
        toolbarEditor.apply(['mp-play']);
        scanMini();
        miniSrc.view.executeJavaScript = () => new Promise(resolve => { window.finishPause = resolve; });
      });
      // A second source leaves Next usable while Play is waiting for the guest.
      await page.evaluate(() => {
        tabs.find(t => t.tabMuted).tabMuted = false;
        scanMini();
      });
      await page.focus('#mp-play');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => miniPlay.disabled && !miniNext.hidden);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'mp-next', lang);
      const beforeNext = await page.evaluate(() => miniSrc.id);
      await page.keyboard.press('Enter');
      assert.notEqual(await page.evaluate(() => miniSrc.id), beforeNext, lang);
      const nextHiddenFocus = await page.evaluate(() => {
        tabs.find(t => t.view === miniSrc.view).tabMuted = true;
        scanMini();
        // Capture synchronously, before a native blur recovery microtask.
        return document.activeElement.id;
      });
      assert.equal(nextHiddenFocus, 'url', lang);
      await page.waitForFunction(() => miniNext.hidden && document.activeElement === urlEl,
        { timeout: 2500 });
      await page.evaluate(() => finishPause('playing'));
      await page.waitForFunction(() => !miniPlay.disabled);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'url', lang);

      await page.focus('#mp-play');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => miniPlay.disabled && typeof finishPause === 'function');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'url', lang);
      await page.focus('#btn-settings');
      await page.evaluate(() => finishPause('paused'));
      await page.waitForFunction(() => !miniPlay.disabled);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-settings', lang);
      await page.evaluate(() => {
        toolbarEditor.apply();
        scanMini();
        document.getElementById('mp-title').focus();
      });
      assert.equal(await page.evaluate(() => document.activeElement.id), 'mp-title', lang);
      const playerHiddenFocus = await page.evaluate(() => {
        tabs.find(t => t.view === miniSrc.view).tabMuted = true;
        scanMini();
        // Capture synchronously, before a native blur recovery microtask.
        return document.activeElement.id;
      });
      assert.equal(playerHiddenFocus, 'url', lang);
      await page.waitForFunction(() => miniEl.hidden && document.activeElement === urlEl,
        { timeout: 2500 });
      await page.evaluate(() => {
        for (const [id,state] of [[1,'progressing'],[2,'cancelled'],[3,'completed']]) {
          testEvents.onDownload({id, state, retryable:id === 2, started:Date.now(),
            name:'تقرير-' + 'abc'.repeat(50) + '-2026.pdf', total:0, received:15});
        }
        testEvents.onHotkey('downloads');
      });
      await page.waitForSelector('.dl .prog');
      const download = await page.evaluate(async () => {
        const row = n => document.querySelector('[data-download="' + n + '"]');
        const name = row(1).querySelector('.name');
        const bidi = ['plaintext','isolate'].includes(getComputedStyle(name).unicodeBidi);
        const unknown = !row(1).querySelector('.prog').hasAttribute('aria-valuenow');
        const pause = row(1).querySelector('[data-action=pause]');
        pause.focus();
        testEvents.onDownload({id:1,state:'progressing',name:name.textContent,received:30,total:60});
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const preserved = document.activeElement === pause && row(1).querySelector('.prog').ariaValueNow === '50';
        const retry = row(2).querySelector('[data-action=retry]');
        retry.focus();
        retry.scrollIntoView({block:'center',behavior:'instant'});
        const wrap = [row(2), row(3)].every(el => el.scrollWidth <= el.clientWidth + 1 &&
          [...el.querySelectorAll('button')].every(b => b.scrollWidth <= b.clientWidth + 1));
        function luminance(rgb) {
          const linear = rgb.match(/[\d.]+/g).slice(0,3).map(n => n / 255)
            .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
          return linear[0]*.2126 + linear[1]*.7152 + linear[2]*.0722;
        }
        const ratios = [];
        for (const theme of ['light','dark']) {
          document.documentElement.dataset.shellTheme = theme;
          const bg = luminance(getComputedStyle(document.querySelector('#drawer')).backgroundColor);
          for (const n of [2,3]) {
            const fg = luminance(getComputedStyle(row(n).querySelector('.meta')).color);
            ratios.push((Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05));
          }
        }
        return {bidi,unknown,preserved,wrap,contrast:Math.min(...ratios) >= 4.5};
      });
      await shot('downloads');
      const checks = {...player,...focus,...download};
      for (const [key, ok] of Object.entries(checks)) if (!ok) failures.push(lang + ' ' + key);
      console.log(lang, width, checks);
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
