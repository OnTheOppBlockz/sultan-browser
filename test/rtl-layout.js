// node test/rtl-layout.js <Chromium path>
const puppeteer = require('puppeteer-core');
const views = require('./feature-views');
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  let checks = 0;
  const failed = new Set();
  const url = 'https://example.org/' + 'long-path/'.repeat(24) + 'العربية/עברית?q=123';
  try {
    for (const lang of ['ar','he']) for (const theme of ['trace','dark','light']) {
      await views(browser, lang, { width:860, height:520, deviceScaleFactor:1.5 }, async (page,name) => {
        await page.evaluate((expected, url) => {
          if (document.documentElement.dataset.shellTheme !== expected) throw Error('Expected ' + expected);
          showUrl(url);
        }, theme, url);
        for (const side of ['left','right']) for (const density of ['compact','normal','roomy']) {
          const bad = await page.evaluate(async (sidebarPosition, uiDensity, url) => {
            SultanTheme.appearance({ ...settings, sidebarPosition, uiDensity, animations:'off' });
            await new Promise(resolve => requestAnimationFrame(resolve));
            const problems = [];
            const address = document.getElementById('url');
            if (address.value !== url || getComputedStyle(address).direction !== 'ltr')
              problems.push('mixed URL');

            for (const field of document.querySelectorAll('input[type=search],#find-input,.palette input')) {
              if (!field.getClientRects().length) continue;
              const old = field.value;
              field.value = document.documentElement.lang === 'ar' ? 'مثال 123' : 'דוגמה 123';
              if (getComputedStyle(field).direction !== 'rtl') problems.push('rtl input');
              field.value = address.value;
              if (getComputedStyle(field).direction !== 'ltr') problems.push('url input');
              field.value = old;
            }
            if (devicePixelRatio !== 1.5) problems.push('scale');
            for (const node of document.querySelectorAll('body,.toolbar,#drawer-body,.card,.palette,.snapshot,.history-controls,.bm-manager,.toolbar-actions,.shot-actions,#findbar,#command-results')) {
              if (!node.getClientRects().length) continue;
              const bounds = node.getBoundingClientRect();
              if (node.scrollWidth > node.clientWidth + 1 || bounds.left < -1 || bounds.right > innerWidth + 1)
                problems.push(node.id || node.className || node.tagName);
            }
            const sidebar = document.querySelector('.sidebar').getBoundingClientRect();
            if ((sidebar.left < 1) !== (sidebarPosition === 'left')) problems.push('sidebar');
            return problems;
          },side,density,url);
          checks++;
          for (const error of bad) failed.add([lang,theme,name,side,density,error].join(' '));
        }
      }, async page => {
        await page.setOfflineMode(true);
        await page.evaluateOnNewDocument(value => { localStorage.setItem('sultan-trace', 'done'); localStorage.setItem('sultan-shellTheme', value); }, theme);
      });
    }
  } finally { await browser.close(); }
  console.log({ checks, failures:failed.size }, [...failed].slice(0,12));
  if (failed.size) process.exitCode = 1;
})().catch(err => { console.error(err); process.exitCode = 1; });
