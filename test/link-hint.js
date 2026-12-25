// Resting the mouse on a link shows where it leads. Run: node test/link-hint.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const server = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>Links</title><style>a{display:block;height:40px}</style><a id="a" href="/where?it=leads">a link</a><a id="b" href="javascript:void 0">a button</a><p id="c">text</p>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-hint-'))), m = await s.unlock('hint-test-1234', true);
  await m.bringToFront(); await m.evaluate((u) => { newTab(u); }, site + '/'); await sleep(1800);
  const page = await (await s.browser.targets()).find((t) => t.type() === 'webview' && t.url() === site + '/').page();
  const hint = () => m.evaluate(() => { const h = document.getElementById('link-hint'); return getComputedStyle(h).visibility === 'visible' ? h.textContent : ''; });
  await step('a link shows its address', async () => { await page.hover('#a'); await sleep(500); const t = await hint(); return t === site + '/where?it=leads' || t; });
  if (process.env.SHOT) await m.screenshot({ path: process.env.SHOT });
  await step('it goes away again', async () => { await page.hover('#c'); await sleep(700); const t = await hint(); return t === '' || t; });
  await step('a button made from a link shows nothing', async () => { await page.hover('#b'); await sleep(500); const t = await hint(); return t === '' || t; });
  await step('it is gone in another tab', async () => { await page.hover('#a'); await sleep(400); await m.evaluate(() => newTab()); await sleep(600); const t = await hint(); return t === '' || t; });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
