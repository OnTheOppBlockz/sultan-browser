// A site on the internet can't reach your router or the programs on this PC; you can. xvfb-run -a node test/home-network.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  let hits = [];
  const router = http.createServer((q, r) => { hits.push(q.url); r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Content-Type', 'text/html'); r.end(q.url === '/home' ? '<title>router</title><img src="/logo"><script>fetch("/status")</script>' : 'router'); });
  router.on('upgrade', (q, sock) => { hits.push(q.url); sock.destroy(); });
  await new Promise((r) => router.listen(0, r)); const port = router.address().port, near = 'http://127.0.0.1:' + port;
  // the engine is told that www.site.test lives here, so the page counts as one on the internet
  const page = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); if (q.url === '/hop') { r.writeHead(302, { Location: near + '/hop' }); return r.end(); }
    r.end(`<title>site</title><a id=go href="${near}/home" style="display:block;width:300px;height:100px">my router</a><iframe name=h></iframe><img src="${near}/img"><img src="/hop"><img src="http://0.0.0.0:${port}/zero"><img src="http://2130706433:${port}/number"><iframe src="${near}/frame"></iframe><form method=post target=h action="${near}/form"></form>
      <script>fetch('${near}/fetch').catch(() => {}); fetch('${near}/quiet', { mode: 'no-cors' }).catch(() => {}); new WebSocket('ws://127.0.0.1:${port}/ws'); navigator.sendBeacon('${near}/beacon', 'x'); document.forms[0].submit();</script>`); });
  await new Promise((r) => page.listen(0, '127.0.0.1', r)); const site = 'http://www.site.test:' + page.address().port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'near-')), { args: ['--host-resolver-rules=MAP *.site.test 127.0.0.1', '--proxy-server=direct://'], env: { SULTAN_TEST_PUBLIC: 'public.site.test' } }), m = await s.unlock('home-network-1', true);
  await m.evaluate(async (u) => { await saveSetting({ httpsOnly: false }); newTab(u); }, site); await sleep(3500);
  await step('the page is there', async () => { const t = await m.evaluate(() => current().title); return t === 'site' || t; });
  await step('it reaches nothing at your home', async () => !hits.length || hits.join(' '));
  await step('a link you click opens your router, and its page works', async () => { hits = []; const p = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.x + 60, r.y + 40]; }); await m.mouse.click(...p); await sleep(1800); const got = hits.filter((x) => x !== '/favicon.ico').sort().join(' '); return got === '/home /logo /status' || got || await m.evaluate(() => current().view.getURL()); });
  await step('so does its address, typed', async () => { hits = []; await m.evaluate((u) => { newTab(u); }, near + '/home'); await sleep(1500); return hits.includes('/status') || hits; });
  await step("a page can't open Sultan's own addresses", async () => { await m.evaluate((u) => { newTab(u); }, site); await sleep(1500); await m.evaluate(() => current().view.executeJavaScript('location.href = "sultan-video://v/x/play"', true).catch(() => {})); await sleep(700); const u = await m.evaluate(() => current().view.getURL()); return u === site || u; });
  await step("a name on the internet that leads into your network doesn't help either; within your network it does", async () => {
    const other = http.createServer((q, r) => { r.setHeader('Content-Type', 'text/html'); r.end(`<title>two</title><body><script>const b='http://near.site.test:${port}/named-';fetch(b+'fetch',{mode:'no-cors'}).catch(()=>{});new Image().src=b+'img';const f=document.createElement('iframe');f.src=b+'frame';document.body.append(f);new WebSocket(b.replace('http','ws')+'ws')</script>`); });
    await new Promise((r) => other.listen(0, '127.0.0.1', r)); const at = (n) => 'http://' + n + '.site.test:' + other.address().port + '/', got = [];
    for (const n of ['public', 'office']) { hits = []; await m.evaluate((u) => { newTab(u); }, at(n)); await sleep(2500); got.push(hits.filter((h) => h.startsWith('/named-')).length); }
    other.closeAllConnections(); other.close(); return (got[0] === 0 && got[1] === 4) || got;
  });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); router.closeAllConnections(); router.close(); page.closeAllConnections(); page.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
