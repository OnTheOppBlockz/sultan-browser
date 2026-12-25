// node test/accessibility.js <Chromium path> <path to axe.min.js>
const puppeteer = require('puppeteer-core');
const views = require('./feature-views');
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.argv[2], pipe:true });
  let failures = 0, checks = 0;
  try {
    for (const theme of ['trace','dark','light']) for (const lang of ['en-US','de','ar','he']) {
      await views(browser, lang, { width:860, height:520 }, async (page,name) => {
        if (await page.evaluate(() => document.documentElement.dataset.shellTheme) !== theme) throw Error('Expected ' + theme + ' theme');
        await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.timeline === document.timeline && a.effect.getTiming().iterations === 1).map(a => a.finished.catch(() => {}))));
        const issues = await page.evaluate(async () => {
          const result = await axe.run(document, { runOnly: { type:'tag', values:['wcag2a','wcag2aa','wcag21a','wcag21aa'] } });
          return result.violations.map(v => [v.id,v.nodes.map(n => n.target.join(' ')),v.nodes[0].failureSummary]);
        });
        checks++;
        for (const issue of issues) { failures++; console.log(theme, lang, name, JSON.stringify(issue)); }
      }, async page => {
        await page.evaluateOnNewDocument(value => { localStorage.setItem('sultan-trace', 'done'); localStorage.setItem('sultan-shellTheme', value); }, theme);
        await page.evaluateOnNewDocument(require('node:fs').readFileSync(process.argv[3], 'utf8'));
      });
    }
  } finally { await browser.close(); }
  console.log({ checks, failures });
  if (failures) process.exitCode = 1;
})().catch(err => { console.error(err); process.exitCode = 1; });
