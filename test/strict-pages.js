// Pages that forbid every change to themselves (as YouTube and Google do): Sultan's tools still work. Run: node test/strict-pages.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const TEXT = ['The harbour was quiet that morning, and the boats lay still, as if they were waiting for someone.', 'Nobody in the town could say when the lighthouse had last been lit, although many had an opinion.'].map((x) => '<p>' + (x + ' ').repeat(9) + '</p>').join('').repeat(3);
const PAGE = '<!doctype html><html lang="en"><title>Strict</title><h1>The harbour</h1><article>' + TEXT + '</article><video id="v" src="/clip.webm" width="640" height="360" loop muted></video>';
(async () => {
  const clip = fs.readFileSync(path.join(__dirname, 'clip.webm'));
  const server = http.createServer((q, r) => {
    if (q.url === '/clip.webm') { r.writeHead(200, { 'Content-Type': 'video/webm', 'Content-Length': clip.length }); return r.end(clip); }
    r.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'none'; media-src 'self'; style-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'" }); r.end(PAGE);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-strict-'))), m = await s.unlock('strict-test-12', true);
  await m.bringToFront(); await m.evaluate((u) => { window.said = []; newTab(u); current().view.addEventListener('console-message', (e) => said.push(e.message)); }, site); await sleep(1800);
  const page = await (await s.browser.targets()).find((t) => t.type() === 'webview' && t.url() === site).page();
  const hot = (k) => m.evaluate((x) => { HOTKEYS[x](); }, k).then(() => sleep(1200)), refused = () => m.evaluate(() => said.filter((x) => /TrustedHTML|innerHTML/.test(x)));
  await page.evaluate(() => document.getElementById('v').play()); await page.evaluate(() => document.getElementById('v').scrollIntoView());
  await step('theater mode fills the window', async () => { await hot('theater'); const r = await page.evaluate(() => [document.getElementById('v').getBoundingClientRect().width, innerWidth]); await hot('theater'); const back = await page.evaluate(() => document.getElementById('v').getBoundingClientRect().width); return (r[0] === r[1] && back === 640) || [r, back]; });
  await step('the pop-out button appears on the video', async () => { const b = await (await page.$('#v')).boundingBox(); await page.mouse.move(b.x + 100, b.y + 100); await page.mouse.move(b.x + 160, b.y + 120); await sleep(500); const x = await refused(); return x.length === 0 || x; });
  await step('reader mode opens the text', async () => { await hot('reader'); const x = await page.evaluate(() => !!document.getElementById('__sultan_reader')); const no = await refused(); if (x) await hot('reader'); return (x && !no.length) || [x, no, await m.evaluate(() => document.getElementById('toast').textContent)]; });
  await step('find works', async () => { await m.evaluate(() => { HOTKEYS.find(); const f = document.getElementById('find-input'); f.value = 'lighthouse'; f.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(1200); const t = await m.evaluate(() => document.getElementById('findbar').innerText); return /\d/.test(t) || t; });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  if (process.env.SHOT) await m.screenshot({ path: process.env.SHOT });
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
