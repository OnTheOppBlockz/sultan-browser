// node test/appearance-locales.js <Chrome executable> [language codes ...]
// Inspect actual translated appearance controls. Report missing keys separately.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const { installUIStubs } = require('./appearance');
const { CODES, LANGUAGES } = require('../i18n-core');
const source = new Set(fs.readFileSync(path.resolve(__dirname, '../i18n-src/en.txt'), 'utf8').trimEnd().split('\n'));
const dictionary = lang => lang === 'en-US' ? {} : require('../i18n/' + lang + '.json');

async function run(browser, languages = CODES) {
  const clipped = [];
  for (const lang of languages) {
    const page = await browser.newPage();
    try {
      page.on('pageerror', e => clipped.push([lang, e.message]));
      await page.setOfflineMode(true);
      await page.setViewport({ width: 860, height: 520, deviceScaleFactor: 1.5 });
      await page.evaluateOnNewDocument(installUIStubs, lang, dictionary(lang), LANGUAGES);
      await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
      await page.waitForSelector('.tab-select');
      await page.evaluate(() => document.getElementById('btn-settings').click());
      await page.waitForSelector('#look-shellScale');
      const failures = await page.evaluate(async () => {
        await document.fonts.ready;
        const issues = [];
        const scale = document.getElementById('look-shellScale');
        for (const n of ['100','150']) {
          scale.value = n;
          scale.dispatchEvent(new Event('change'));
          const nodes = document.querySelectorAll('.settings-nav button, #settings-look :is(button, .label, .hint, .row), .settings-results');
          for (const node of nodes) {
            if (!node.getClientRects().length || node.scrollWidth <= node.clientWidth + 1) continue;
            issues.push([n, node.id || node.className || node.dataset.category, node.scrollWidth - node.clientWidth]);
          }
        }
        return issues;
      });
      if (failures.length) clipped.push([lang, failures]);
      console.log(lang, failures.length);
    } finally { await page.close(); }
  }
  if (clipped.length) throw Error('Horizontal overflow or page errors: ' + JSON.stringify(clipped));
}
module.exports = run;
if (require.main === module) (async () => {
  const languages = process.argv.length > 3 ? process.argv.slice(3) : CODES;
  for (const lang of languages) {
    if (lang === 'en-US') continue;
    const dict = dictionary(lang);
    const missing = [...source].filter(k => !dict[k]?.trim());
    if (missing.length) console.log(lang, lang === 'en-GB' ? 'English fallback' : 'missing', missing.length, missing.slice(0, 2));
  }
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try { await run(browser, languages); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
