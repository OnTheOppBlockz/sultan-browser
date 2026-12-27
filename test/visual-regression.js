// node test/visual-regression.js <Chromium path> <new directory> [baseline directory]
// Compare on the same OS with the same fonts and Chromium build. Keep PNGs outside the repo.
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const views = require('./feature-views');
const { capturePrintViews } = require('./print-accessibility');

async function setup(page) {
  await page.setOfflineMode(true);
  await page.emulateTimezone('UTC');
  await page.evaluateOnNewDocument(() => {
    for (const key of ['shellTheme', 'shellScale', 'tileSize', 'clockLayout']) localStorage.removeItem('sultan-' + key);
    const OriginalDate = Date;
    const instant = OriginalDate.UTC(2026, 5, 15, 12);
    window.Date = new Proxy(OriginalDate, {
      apply: () => new OriginalDate(instant).toString(),
      construct: (target, args, ctor) => Reflect.construct(target, args.length ? args : [instant], ctor),
      get: (target, key) => key === 'now' ? () => instant : target[key],
    });
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}';
      document.head.append(style);
    });
  });
}

async function settle(page) {
  return page.evaluate(async () => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    await frame();
    // Force layout before asking FontFaceSet which faces this view needs.
    document.body.getBoundingClientRect();
    await document.fonts.ready;
    await frame();
    await frame();
    const failures = [...document.fonts].filter(font => font.status === 'error');
    if (failures.length || document.fonts.status !== 'loaded') {
      throw Error('Fixture fonts unavailable: ' + failures.map(font => font.family).join(', '));
    }
    const moving = document.getAnimations().filter(a => a.timeline === document.timeline && (a.playState === 'running' || a.pending));
    if (moving.length) throw Error('Animations still running after fixture setup: ' + moving.length);
    return [...document.fonts].filter(font => font.status === 'loaded')
      .map(font => [font.family, font.style, font.weight].join(' ')).sort();
  });
}

async function captureViews(browser, lang, viewport, inspect) {
  await views(browser, lang, viewport, async (page, name) => {
    const capture = async view => inspect(page, view, await settle(page));
    await capture(name);
    if (name === 'settings') {
      await page.select('#look-shellTheme', 'light');
      await page.select('#look-shellScale', '125');
      await page.focus('#look-clockLayout');
      await capture('settings-light');
      await page.keyboard.press('Escape');
      const address = await page.evaluate(() => {
        const url = 'https://example.org/' + 'long-path/'.repeat(20) + 'العربية/עברית';
        showUrl(url);
        current().view.getURL = () => url;
        current().view.getZoomFactor = () => 1.5;
        return url;
      });
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') {
          await page.click('#btn-settings');
          await page.select('#look-shellTheme', theme);
          await page.keyboard.press('Escape');
        }
        await page.focus('#url-lock');
        await page.keyboard.press('Enter');
        await page.waitForSelector('#site-info:popover-open .site-zoom');
        if (!await page.evaluate(url => {
          const input = document.getElementById('url');
          const panel = document.getElementById('site-info');
          return input.value === url && getComputedStyle(input).direction === 'ltr' &&
            panel.scrollWidth <= panel.clientWidth && panel.getBoundingClientRect().right <= innerWidth;
        }, address)) throw Error(lang + ' URL or site panel overflow in ' + theme);
        const contrasts = await page.evaluate(() => {
          const panel = document.querySelector('#site-info');
          const luminance = color => {
            const [r, g, b] = color.match(/\d+/g).slice(0, 3).map(Number)
              .map(n => n / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
            return .2126 * r + .7152 * g + .0722 * b;
          };
          const bg = luminance(getComputedStyle(panel).backgroundColor);
          return ['https', 'http'].map(kind => {
            const sample = document.createElement('span');
            sample.className = 'site-state ' + kind;
            panel.append(sample);
            const fg = luminance(getComputedStyle(sample).color);
            sample.remove();
            return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
          });
        });
        if (Math.min(...contrasts) < 4.5) throw Error(theme + ' connection label contrast: ' + contrasts);
        await capture('site-' + theme);
        await page.keyboard.press('Escape');
      }
      await page.click('#btn-quick');
      await capture('quick-scaled');
      await page.keyboard.press('Escape');
      await page.click('#btn-settings');
      await page.select('#look-shellScale', '100');
    }
  }, setup);
  await capturePrintViews(browser, lang, viewport, async (page, name) => {
    await inspect(page, name, await settle(page));
  }, setup);
}

async function run(executablePath, output, baseline) {
  if (!executablePath || !output) throw Error('Provide Chromium and a new output directory');
  const expected = baseline && new Set(fs.readdirSync(baseline).filter(file => file.endsWith('.png')));
  fs.mkdirSync(output);
  const browser = await puppeteer.launch({ executablePath, pipe:true });
  const changed = [];
  let total = 0;
  try {
    for (const lang of ['en-US','de','ar','he']) {
      await captureViews(browser, lang, { width:1100, height:760 }, async (page, name) => {
        const file = lang + '-' + name + '.png';
        const bytes = await page.screenshot({ path:path.join(output,file) });
        total++;
        if (expected && (!expected.delete(file) || !fs.readFileSync(path.join(baseline,file)).equals(bytes))) {
          changed.push(file);
        }
      });
    }
  } finally { await browser.close(); }
  console.log(total, 'screenshots in', output);
  if (expected) changed.push(...expected);
  if (changed.length) throw Error('Review changed, added or missing views: ' + changed.join(', '));
}
module.exports = { captureViews, setup, settle };
if (require.main === module) run(...process.argv.slice(2)).catch(err => { console.error(err); process.exitCode = 1; });
