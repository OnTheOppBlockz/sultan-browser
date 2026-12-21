// node test/visual-regression.js <Chromium path> <new directory> [baseline directory]
// Compare on the same OS with the same fonts and Chromium build. Keep PNGs outside the repo.
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const views = require('./feature-views');

async function setup(page) {
  await page.emulateTimezone('UTC');
  await page.evaluateOnNewDocument(() => {
    const OriginalDate = Date;
    const instant = OriginalDate.UTC(2026, 5, 15, 12);
    window.Date = class extends OriginalDate {
      constructor(...args) { super(...(args.length ? args : [instant])); }
      static now() { return instant; }
    };
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}';
      document.head.append(style);
    });
  });
}

async function run(executablePath, output, baseline) {
  if (!executablePath || !output) throw Error('Provide Chromium and a new output directory');
  const expected = baseline && new Set(fs.readdirSync(baseline).filter(file => file.endsWith('.png')));
  fs.mkdirSync(output);
  const browser = await puppeteer.launch({ executablePath, pipe:true });
  const changed = [];
  let total = 0;
  try {
    for (const lang of ['en-US','de','ar']) {
      await views(browser, lang, { width:1100, height:760 }, async (page, name) => {
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        const file = lang + '-' + name + '.png';
        const bytes = await page.screenshot({ path:path.join(output,file) });
        total++;
        if (expected && (!expected.delete(file) || !fs.readFileSync(path.join(baseline,file)).equals(bytes))) {
          changed.push(file);
        }
      }, setup);
    }
  } finally { await browser.close(); }
  console.log(total, 'screenshots in', output);
  if (expected) changed.push(...expected);
  if (changed.length) throw Error('Review changed, added or missing views: ' + changed.join(', '));
}
run(...process.argv.slice(2)).catch(err => { console.error(err); process.exitCode = 1; });
