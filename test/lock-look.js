// node test/lock-look.js --source <original-folder>
// node test/lock-look.js <Chromium path>  (real DOM, simulated Electron APIs)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
const read = (dir, file) => fs.readFileSync(path.join(dir, file), 'utf8');
const strip = html => html.replace(/<style>[\s\S]*?<\/style>/, '<style></style>');
function sourceCheck(oldDir) {
  for (const file of ['lock.html', 'sleep.html']) {
    const before = read(oldDir, file), after = read(root, file);
    assert.equal(strip(after), strip(before), file + ': all non-style bytes unchanged');
    const css = after.match(/<style>([\s\S]*?)<\/style>/)[1];
    assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
    if (file === 'lock.html') {
      const swordAndGlow = before.match(/\/\* The swords at startup:[\s\S]*?(?=<\/style>)/)[0];
      assert(after.includes(swordAndGlow), 'sword and violet animation CSS unchanged');
    }
  }
  console.log('PASS CSS-only lock/sleep, unchanged security markup/scripts and animation CSS');
}
async function native(chrome) {
  const { LANGUAGES } = require('../i18n-core');
  const { installUIStubs } = require('./appearance');
  const browser = await require('puppeteer-core').launch({ executablePath: chrome, pipe: true });
  const url = file => pathToFileURL(path.join(root, file)).href;
  try {
    for (const lang of ['en-US', 'ar', 'he']) for (const look of ['trace', 'dark', 'light']) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      try {
        await page.setViewport({ width: 320, height: 340 });
        await page.emulateMediaFeatures([{ name:'prefers-color-scheme', value: look === 'light' ? 'light' : 'dark' }]);
        await page.evaluateOnNewDocument(installUIStubs, lang,
          lang === 'en-US' ? {} : require('../i18n/' + lang + '.json'), LANGUAGES);
        await page.evaluateOnNewDocument(value => {
          localStorage.setItem('sultan-trace', 'done');
          localStorage.setItem('sultan-shellTheme', value);
          localStorage.setItem('sultan-motion', 'off');
          window.sultan.authState = async () => ({ hasPassword: true, recovery: true });
        }, look);
        await page.goto(url('lock.html'));
        await page.waitForSelector('#forgot', { visible: true });
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '150%';
          const error = document.getElementById('error');
          const warn = document.getElementById('warn');
          const text = document.documentElement.lang === 'ar' ? 'نص اختبار طويل ' :
            document.documentElement.lang === 'he' ? 'טקסט בדיקה ארוך ' : 'Long fixture text ';
          error.textContent = text.repeat(30) + 'x'.repeat(160);
          warn.hidden = false;
          warn.textContent = text.repeat(20);
        });
        const layout = () => page.evaluate(() => {
          const root = document.documentElement, card = document.querySelector('.card');
          const foot = document.querySelector('.foot');
          return root.scrollWidth <= root.clientWidth + 1 &&
            card.scrollWidth <= card.clientWidth + 1 &&
            foot.getBoundingClientRect().top >= card.getBoundingClientRect().bottom - 1;
        });
        assert(await layout(), lang + ' ' + look + ' unlock long text');
        await page.focus('#pw');
        await page.keyboard.press('Tab');
        assert(await page.evaluate(() => document.activeElement.matches('button.eye') &&
          getComputedStyle(document.activeElement).outlineStyle !== 'none'));
        const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
        assert.equal(scheme, look === 'light' ? 'light' : 'dark');
        await page.click('#forgot');
        await page.waitForSelector('#rkey', { visible: true });
        assert(await layout(), lang + ' ' + look + ' recovery');
        assert.equal(await page.$eval('#rkey', e => getComputedStyle(e).direction), 'ltr');
        await page.goto(url('sleep.html'));
        await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; });
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
        assert.deepEqual(errors, [], lang + ' ' + look);
        console.log('PASS native DOM lock/sleep',lang,look);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
}
if (process.argv[2] === '--source') sourceCheck(process.argv[3]);
else native(process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
