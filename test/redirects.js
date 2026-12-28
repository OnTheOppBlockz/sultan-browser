// Redirects you asked for arrive, ads that hijack the tab don't: xvfb-run -a node test/redirects.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  let port; const at = (host, p) => `http://${host}:${port}${p}`, asked = [];
  const TEXT = '<p>Some text.</p>'.repeat(20), go = (to, ms = 700) => `<script>setTimeout(()=>{location.href=${JSON.stringify(to)}},${ms})</script>`;
  const PNG = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="110"><rect width="200" height="110" fill="green"/></svg>';
  const page = (host, url) => {
    const other = at('127.0.0.1', '/video'), adult = at('adult.localhost', '/video');
    if (url === '/video') return '<h1>The video</h1>' + TEXT;
    if (url === '/hop') return 'One moment...' + go(other);
    if (url === '/hop-adult') return 'One moment...' + go(adult);
    if (url === '/hop-scam') return 'One moment...' + go(at('scam.localhost', '/video'));
    if (url === '/two') return 'One moment...' + go(at(host, '/hop'), 300);
    if (url === '/hijack') return '<h1>An article</h1>' + TEXT + go(other);
    return `<style>a,div,button{display:block;margin:6px}</style><a id=hop href=/hop>watch</a><a id=two href=/two>watch</a><a id=hijack href=/hijack>read</a><a id=adult href=/hop-adult>watch</a><a id=adult302 href=/302-adult>watch</a><a id=scam href=/hop-scam>watch</a><a id=tab target=_blank href=/hop>watch</a>
      <div id=thumb onclick="window.open('/302')"><img width=200 height=110 src='${PNG}'><span>A film</span></div><button id=pop onclick="window.open('${other}')">x</button><button id=play onclick="location.href='${other}'">Play</button><button id=under onclick="window.open('/video');location.href='${other}'">Play</button><button id=under2 onclick="location.href='${other}';window.open('/video')">Play</button>
      <img id=pic width=200 height=110 src='${PNG}' onclick="location.href='${other}'">
      <iframe id=player width=200 height=60 src="${at('adult.localhost', '/player')}"></iframe>${TEXT}<div id=layer onclick="window.open('/302');this.remove()" style="position:fixed;right:0;bottom:0;width:300px;height:120px;margin:0"></div><button id=ghost onclick="location.href='${other}'" style="position:fixed;left:400px;bottom:0;width:200px;height:80px;margin:0;opacity:0">Play</button>`;
  };
  const server = http.createServer((q, r) => {
    const host = q.headers.host.split(':')[0]; asked.push(host + q.url);
    if (q.url === '/scams') return r.end('# test\nscam.localhost\n'); if (q.url === '/adults') return r.end('adult.localhost\n');
    if (q.url.startsWith('/302')) { r.writeHead(302, { Location: at(q.url === '/302' ? '127.0.0.1' : 'adult.localhost', '/video') }); return r.end(); }
    r.setHeader('Content-Type', 'text/html'); r.end('<!doctype html><title>x</title>' + (host === 'tube.localhost' ? '<meta name="RATING" content="RTA-5042-1996-1400-1577-RTA">' : '') + page(host, q.url));
  });
  await new Promise((r) => server.listen(0, r)); port = server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'redirects-')), env = { SULTAN_SITE_LISTS: JSON.stringify({ scam: [at('localhost', '/scams')], adult: [at('localhost', '/adults')] }) };
  let s = await start(ud, { env }), m = await s.unlock('redirects-1234', true); await sleep(2500);
  const urls = () => m.evaluate(() => tabs.map((t) => { try { return t.view.getURL(); } catch { return ''; } }));
  const open = async (host) => { await m.evaluate((u) => { for (const t of tabs.slice(1)) closeTab(t.id); newTab(u); }, at(host, '/')); await sleep(1600); };
  const guest = async (url) => { for (const t of s.browser.targets()) if (t.url() === url) { const p = await t.page().catch(() => null); if (p) return p; } throw new Error('no ' + url); };
  const click = async (host, id, ms = 2600) => { await (await guest(at(host, '/'))).click('#' + id); await sleep(ms); };
  const where = async () => (await urls()).slice(1).map((u) => { const x = new URL(u); return x.protocol === 'file:' ? 'stopped ' + x.searchParams.get('c') : x.hostname + x.pathname; }).join(' ');
  const is = async (want) => { const got = await where(); return got === want || got; };

  for (const [id, what] of [['hop', 'a link through a page in between arrives'], ['two', 'also through two of them']]) await step(what, async () => { await open('localhost'); await click('localhost', id); return is('127.0.0.1/video'); });
  await step('also in a new tab', async () => { await open('localhost'); await click('localhost', 'tab'); return is('localhost/ 127.0.0.1/video'); });
  await step('an article that sends you away by itself is stopped', async () => { await open('localhost'); await click('localhost', 'hijack'); return is('localhost/hijack'); });
  await step('a page nobody clicked on can\'t pass you on either', async () => { await open('localhost'); await m.evaluate((u) => { newTab(u); }, at('localhost', '/hop')); await sleep(2500); return is('localhost/ localhost/hop'); });
  await step('a click on a video\'s picture may lead to another site', async () => { await open('localhost'); await click('localhost', 'thumb'); return is('localhost/ 127.0.0.1/video'); });
  await step('an invisible layer over the page may not', async () => { await open('localhost'); await click('localhost', 'layer'); return is('localhost/'); });
  for (const [id, what] of [['play', 'a button that leads to another site arrives'], ['pic', 'so does a picture, in the same tab']]) await step(what, async () => { await open('localhost'); await click('localhost', id); return is('127.0.0.1/video'); });
  for (const id of ['under', 'under2']) await step('one click opens the video in a new tab, but does not send this one away as well: ' + id, async () => { await open('localhost'); await click('localhost', id); const got = await where(); return got.split(' ').filter((x) => x === '127.0.0.1/video').length + got.split(' ').filter((x) => x === 'localhost/video').length === 1 || got; });
  await step('a button nobody can see leads nowhere', async () => { await open('localhost'); await click('localhost', 'ghost'); return is('localhost/'); });
  await step('a scam site at the end is still stopped', async () => { await open('localhost'); await click('localhost', 'scam'); return is('stopped 2002'); });
  await step('a site for adults that says so may lead to others and show their players', async () => { asked.length = 0; await open('tube.localhost'); await click('tube.localhost', 'adult'); return (asked.includes('adult.localhost/player') || 'no player') && is('adult.localhost/video'); });
  await step('elsewhere that is stopped, and so are its players', async () => { asked.length = 0; await open('localhost'); await click('localhost', 'adult302'); return (!asked.includes('adult.localhost/player') || 'player') && is('stopped 2003'); });
  await step('"Open anyway" opens it', async () => { const u = (await urls()).slice(1).find((x) => x.includes('error.html')); await (await guest(u)).evaluate(() => [...document.querySelectorAll('button')].find((b) => /anyway/i.test(b.textContent)).click()); await sleep(1500); return is('adult.localhost/video'); });
  await step('and Sultan remembers it for that site, also after a restart', async () => {
    await open('localhost'); await click('localhost', 'adult'); let r = await is('adult.localhost/video'); if (r !== true) return r;
    await s.quit(); s = await start(ud, { env }); m = await s.unlock('redirects-1234'); await sleep(1500); await open('localhost'); await click('localhost', 'adult302'); return is('adult.localhost/video'); });
  await step('a pop-up you open from the notice is let through next time', async () => {
    await open('small.localhost'); await click('small.localhost', 'pop', 900); let r = await is('small.localhost/'); if (r !== true) return r;
    await m.evaluate(() => HOTKEYS['open-blocked']()); await sleep(1500); r = await is('small.localhost/ 127.0.0.1/video'); if (r !== true) return r;
    await open('small.localhost'); await click('small.localhost', 'pop', 1500); return is('small.localhost/ 127.0.0.1/video'); });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
