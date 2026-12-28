// The very first start, and uBlock's script library does not arrive (the lists do): ads are blocked all the same, and the
// scripts come as soon as the library does. Run: node test/library-late.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  let ads = 0;
  const server = http.createServer((q, r) => {
    if (q.url === '/list.txt') return r.end('! test\n/ad.js?$script\nlocalhost##.promo\nlocalhost##+js(mark)\n');
    if (q.url.startsWith('/ad.js')) { ads++; return r.end(''); }
    r.setHeader('Content-Type', 'text/html'); r.end('<title>News</title><p class=promo>ad</p><p id=text>news</p><script src="/ad.js?1"></script>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-library-')), library = path.join(ud, 'library.json');
  const s = await start(ud, { env: { SULTAN_FILTER_LISTS: site + '/list.txt', SULTAN_RESOURCES: library, SULTAN_LIST_RETRY: '6000' } }), m = await s.unlock('library-test-12', true);
  const visit = async () => { ads = 0; await m.evaluate((u) => { newTab(u); }, site + '/'); await sleep(1600); return m.evaluate(() => current().view.executeJavaScript('[getComputedStyle(document.querySelector(".promo")).display, getComputedStyle(document.querySelector("#text")).display, window.marked === true].join()')); };
  const until = async (want, ms) => { let v; for (const end = Date.now() + ms; Date.now() < end;) { v = [await visit(), ads].join(); if (v === want) return true; await sleep(700); } return v; };
  await step('without the library ads are blocked and their boxes hidden', () => until('none,block,false,0', 9000));
  await step('nothing half finished is kept for the next start', () => !fs.existsSync(path.join(ud, 'adblock-lists.json')) || 'noted as complete');
  fs.writeFileSync(library, JSON.stringify({ scriptlets: [{ name: 'mark.js', aliases: [], body: 'function mark() { window.marked = true; }', dependencies: [], requiresTrust: false }], redirects: [] }));
  await step('the library arrives: its scripts run', () => until('none,block,true,0', 20000));
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
