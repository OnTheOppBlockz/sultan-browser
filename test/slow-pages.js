// A page whose last picture never arrives is still a page: ad boxes go, Reader opens, the volume limit holds.
// Run: node test/slow-pages.js
const https = require('https'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { sleep, start, step, done } = require('./app');
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-slow-')), key = path.join(ud, 'k.pem'), cert = path.join(ud, 'c.pem'), res = path.join(ud, 'resources.json');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  fs.writeFileSync(res, JSON.stringify({ scriptlets: [], redirects: [] }));
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, r) => {
    if (q.url === '/list.txt') return r.end('! list\nlocalhost##.promo\n##.generic-ad-box\n');
    if (q.url === '/never.png') return; // no answer, ever
    r.setHeader('Content-Type', 'text/html');
    if (q.url.startsWith('/half')) return r.write('<title>half</title><p>the rest never comes');
    r.end('<title>News</title><p class="promo">promo</p><p class="generic-ad-box">ad</p><article><h1>Story</h1>' + ('<p>' + 'A long enough sentence about something, with commas, and more. '.repeat(8) + '</p>').repeat(12) + '</article><video></video><img src="/never.png">');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'https://localhost:' + server.address().port;
  const s = await start(ud, { args: ['--ignore-certificate-errors'], env: { SULTAN_FILTER_LISTS: site + '/list.txt', SULTAN_RESOURCES: res } }), m = await s.unlock('slow-pages-12', true);
  await m.evaluate(() => saveSetting({ volumeCap: 40 })); await sleep(1500);
  const soon = (p) => Promise.race([p, sleep(4000).then(() => 'no answer')]);
  await m.evaluate((u) => { newTab(u); }, site + '/'); await sleep(3000);
  await step('the page is still loading', () => m.evaluate(() => current().view.isLoadingMainFrame()));
  const look = (js) => soon(m.evaluate((js) => current().view.executeJavaScript(js), js));
  await step('its ad boxes are gone already', async () => { const v = await look('[...document.querySelectorAll(".promo, .generic-ad-box")].map((e) => getComputedStyle(e).display).join()'); return v === 'none,none' || v; });
  await step('the volume limit holds already', async () => { const v = await look('document.querySelector("video").volume'); return v === 0.4 || v; });
  await step('Reader opens', async () => { const r = await soon(m.evaluate(() => window.sultan.readerToggle(current().view.getWebContentsId()))); return r?.opened || r; });
  await step('Reader asked for on a page that is closed first gives up quietly', async () => {
    await m.evaluate((u) => { newTab(u); }, site + '/half'); await sleep(1500);
    const r = await soon(m.evaluate(() => { const t = current(), p = window.sultan.readerToggle(t.view.getWebContentsId()); setTimeout(() => closeTab(t.id), 50); return p; })); return r?.none === false || r; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.closeAllConnections(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
