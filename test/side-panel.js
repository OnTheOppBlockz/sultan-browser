// Sites in the sidebar really show, keep running and say so when they can't load. Run: node test/side-panel.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>(3) Chat</title><body style="background:#0a7d32;margin:0"><button id="b" style="width:200px;height:80px" onclick="document.title=\'pressed\'">b</button><script>let n=0;setInterval(()=>{window.n=++n},100)</script>'); });
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port + '/chat';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-panel-')));
  const m = await s.unlock('side-panel-12', true);
  const see = () => m.evaluate(async () => { const v = openPanelView(), r = v.getBoundingClientRect(); return [getComputedStyle(v).display !== 'none' && getComputedStyle(v).visibility === 'visible', r.width > 200 && r.height > 200, await v.executeJavaScript('innerWidth > 200 && document.visibilityState')]; });
  const good = JSON.stringify([true, true, 'visible']);
  await m.evaluate((u) => { addPanelSite(u); openWebPanel(u); }, site); await sleep(1500);
  await step('the site shows in the panel', async () => { const x = await see(); return JSON.stringify(x) === good || x; });
  await step('it can be clicked', async () => { const at = await m.evaluate(() => { const r = openPanelView().getBoundingClientRect(); return [r.x + 60, r.y + 40]; }); await m.mouse.click(...at); await sleep(500); const t = await m.evaluate(() => openPanelView().getTitle()); return t === 'pressed' || t; });
  await step('unread messages show on its button', () => m.evaluate(() => panelUnread.get(panelSites[0].url) !== undefined));
  await step('it keeps running while closed and shows again', async () => { const n = () => m.evaluate(() => [...panelViews.values()][0].executeJavaScript('n')); await m.evaluate(() => closeWebPanel()); const a = await n(); await sleep(2600); const b = await n(); await m.evaluate((u) => openWebPanel(u), site); await sleep(500); const x = await see(); return (b > a && JSON.stringify(x) === good) || [a, b, x]; });
  await step('a site that is down says so', async () => { await m.evaluate(() => { addPanelSite('http://localhost:8/down'); openWebPanel('http://localhost:8/down'); }); await sleep(1500); const x = await m.evaluate(() => failedPage(safeUrl(openPanelView()))?.url); return x === 'http://localhost:8/down' || x; });
  await step('two sites: only the chosen one shows', () => m.evaluate(() => [...panelViews.values()].filter((v) => getComputedStyle(v).visibility === 'visible').length === 1));
  await step('no errors in the window', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
