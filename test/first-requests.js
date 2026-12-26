// The very first requests of a page are judged by that page, not by the one before it: blocking paused for one site, cookies of
// the site itself and of others. Run: node test/first-requests.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const ROUNDS = 20;
(async () => {
  let asked = []; // { host, url, cookie }
  const server = http.createServer((req, res) => {
    const host = req.headers.host.split(':')[0], port = server.address().port;
    if (req.url === '/list') return res.end('||ads.localhost^\n');
    asked.push({ host, url: req.url, cookie: req.headers.cookie || '' });
    if (/^\/(ad|own|other)/.test(req.url)) { res.setHeader('Content-Type', 'text/javascript'); return res.end('0'); }
    res.setHeader('Content-Type', 'text/html'); res.setHeader('Set-Cookie', 'me=' + host + '; Path=/; Max-Age=9999');
    res.end(['ad', 'own', 'other'].map((k) => `<script src="http://${{ ad: 'ads.localhost', own: host, other: 'third.test' }[k]}:${port}/${k}-${host}"></script>`).join('') + `<title>${host}</title>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port, site = (h) => 'http://' + h + ':' + port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-first-')), { args: ['--host-resolver-rules=MAP *.test 127.0.0.1', '--proxy-server=direct://'], env: { SULTAN_FILTER_LISTS: site('localhost') + 'list' } });
  const m = await s.unlock('first-test-123', true); await sleep(1500);
  await m.evaluate(() => saveSetting({ httpsOnly: false }));
  await m.evaluate((u) => { newTab(u); }, site('third.test')); await sleep(1200); // it has a cookie of its own from here on
  const go = async (h) => { asked = []; await m.evaluate((u) => current().view.loadURL(u).catch(() => {}), site(h)); await sleep(220); return asked; };
  for (const h of ['paused.test', 'normal.test']) await go(h);
  await m.evaluate(() => window.sultan.adblockSite('paused.test', true));
  const wrong = { 'an ad on a page where blocking is on': 0, 'nothing is blocked where it is paused': 0, 'the site gets its own cookie': 0, 'another site gets none': 0 };
  let seen = 0;
  for (let i = 0; i < ROUNDS; i++) for (const h of ['normal.test', 'paused.test']) {
    const got = await go(h), of = (k) => got.find((x) => x.url === '/' + k + '-' + h);
    if (h === 'normal.test' && of('ad')) wrong['an ad on a page where blocking is on']++;
    if (h === 'paused.test' && !of('ad')) wrong['nothing is blocked where it is paused']++;
    if (of('own')) { seen++; if (!of('own').cookie.includes('me=' + h)) wrong['the site gets its own cookie']++; }
    if (of('other') && of('other').cookie) wrong['another site gets none']++;
  }
  await step('the pages were really loaded', async () => seen > ROUNDS * 1.8 || seen);
  for (const [name, n] of Object.entries(wrong)) await step(name + ', ' + ROUNDS + ' times', async () => n === 0 || n + ' times wrong');
  await s.kill(); server.closeAllConnections(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
