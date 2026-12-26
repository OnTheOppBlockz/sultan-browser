// The ad-block lists are busy on the first start: Sultan tries again by itself and never takes an error page for a list. Run: node test/list-retry.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  let asked = 0, ads = 0, counted = 0;
  const server = http.createServer((q, r) => {
    if (q.url === '/list.txt') { if (++asked < 6) { r.writeHead(503); return r.end('||localhost^\n<html>busy</html>'); } return r.end('! test\n/ad.js?$script\n||127.0.0.1/count?u=$doc,urlskip=?u\n'); }
    if (q.url === '/resources.json') return r.end('{}');
    if (q.url.startsWith('/ad.js')) { ads++; return r.end(''); }
    if (q.url.startsWith('/count')) counted++;
    r.setHeader('Content-Type', 'text/html'); r.end('<title>News</title><script src="http://127.0.0.1:' + server.address().port + '/ad.js?' + Date.now() + '"></script>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-lists-')), res = path.join(ud, 'resources.json'); fs.writeFileSync(res, JSON.stringify({ scriptlets: [], redirects: [] }));
  const s = await start(ud, { env: { SULTAN_FILTER_LISTS: site + '/list.txt', SULTAN_RESOURCES: res, SULTAN_LIST_RETRY: '4000' } }), m = await s.unlock('lists-test-123', true);
  const visit = async () => { ads = 0; await m.evaluate((u) => { newTab(u); }, site + '/'); await sleep(1500); return [await m.evaluate(() => current().title), ads]; };
  await step('it asks again until the list arrives', async () => { for (let i = 0; i < 60 && asked < 6; i++) await sleep(500); await sleep(2500); return asked === 6 || asked; });
  await step('... and then blocks', async () => { const x = await visit(); return (x[0] === 'News' && x[1] === 0) || [x, s.log.split('\n').filter((l) => /list/i.test(l))]; });
  await step('a link past a click counter goes straight to its page', async () => {
    await m.evaluate((u) => { newTab(u); }, site.replace('localhost', '127.0.0.1') + '/count?u=' + encodeURIComponent(site.replace('localhost', '127.0.0.1') + '/real')); await sleep(1500);
    const at = await m.evaluate(() => current().view.getURL()); return (at.endsWith('/real') && !counted) || [at, counted]; });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
