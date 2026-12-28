// The tricks ads use on real sites, on pages that say where they come from and on pages that hide it. xvfb-run -a node test/ad-tricks.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  let port; const at = (h, p) => `http://${h}.localhost:${port}${p}`, asked = new Set();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-tricks-')), res = path.join(dir, 'res.json');
  fs.writeFileSync(res, JSON.stringify({
    scriptlets: [{ name: 'set-constant.js', aliases: ['set.js'], body: 'function setConstant(k, v) { window[k] = v === "true"; Object.defineProperty(window, k, { get: () => v === "true", set() {} }); }', dependencies: [], requiresTrust: false },
      // Real sites get many scripts: two with the same helper, one that crashes, one that can't even be read, and text with every awkward character
      { name: 'one.js', aliases: [], body: 'function one() { window.helpers = (window.helpers || "") + new Helper().name + "1 "; }', dependencies: ['helper.fn'], requiresTrust: false },
      { name: 'crash.js', aliases: [], body: 'function crash() { throw new Error("broken"); }', dependencies: [], requiresTrust: false },
      { name: 'unreadable.js', aliases: [], body: 'function unreadable() { let a; let a; }', dependencies: [], requiresTrust: false },
      { name: 'two.js', aliases: [], body: 'function two(text) { window.helpers += new Helper().name + "2 "; window.passed = text; }', dependencies: ['helper.fn'], requiresTrust: false },
      { name: 'helper.fn', aliases: [], body: 'class Helper { constructor() { this.name = "h"; } }', dependencies: [], requiresTrust: false }],
    redirects: [{ name: 'noop.js', aliases: ['noopjs'], body: '(function() { window.quiet = 1; })();', contentType: 'application/javascript' }, { name: 'google-ima.js', aliases: [], body: 'window.google = { ima: {} };', contentType: 'application/javascript' }] }));
  const list = `||third.localhost^$third-party
||only.localhost^$script,domain=news.localhost
||swap.localhost^$script,redirect=noop.js,domain=news.localhost
||beacon.localhost^$xmlhttprequest,third-party
||ws.localhost^$websocket,third-party
||video.localhost^$media
||good.localhost^$third-party
@@||good.localhost^$script,domain=news.localhost
news.localhost##+js(set-constant, adblock, true)
news.localhost##+js(one)
news.localhost##+js(crash)
news.localhost##+js(unreadable)
news.localhost##+js(two, 100% \`+(window.smuggled=1)+\` $' \${1} \\d)
frame.localhost##.inner
news.localhost##.late
news.localhost##div:has-text(Sponsored now)
news.localhost##.cover:remove()
news.localhost##.locked:style(overflow: auto !important)
##.banner-ad
||imasdk.googleapis.com^
##.new-ad-box
||strict.localhost^$csp=script-src 'none'
`;
  const server = http.createServer((q, r) => {
    const host = q.headers.host.split('.')[0]; asked.add(host + q.url.split('?')[0]);
    if (q.url === '/list.txt') return r.end(list);
    if (q.url.startsWith('/js')) { r.setHeader('Content-Type', 'text/javascript'); return r.end(`window.ran = (window.ran || '') + '${host} ';`); }
    r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Content-Type', 'text/html');
    if (q.url === '/hidden') r.setHeader('Referrer-Policy', 'no-referrer');
    if (host === 'frame') return r.end('<p class=inner>ad in the frame</p><p>player</p>');
    if (host === 'strict') return r.end('<title>quiet</title><script>document.title = "ran"</script>');
    if (host !== 'news') return r.end('ok');
    r.end(`<!doctype html><title>x</title><body class=locked style="overflow:hidden"><script>var wall = window.adblock !== true; adblock = false; wall = wall || window.adblock !== true</script>
      ${['third', 'only', 'swap', 'good'].map((h) => `<script src="${at(h, '/js')}"></script>`).join('')}<p class=banner-ad>ad</p><div class=cover>Turn off your ad blocker</div><div id=words>Sponsored now</div><div id=text>Real words</div>
      <iframe src="${at('frame', '/')}"></iframe><video src="${at('video', '/vast')}"></video>
      <script>fetch('${at('beacon', '/b')}').then(() => { window.beacon = 'sent'; }, () => { window.beacon = 'stopped'; });
        const w = new WebSocket('${at('ws', '/w').replace('http', 'ws')}'); setTimeout(() => { document.body.insertAdjacentHTML('beforeend', '<p class=late>late ad</p><p class=new-ad-box>newer</p><div class=cover>again</div>'); }, 900);</script>`);
  });
  server.on('upgrade', (q, sock) => { asked.add('ws' + q.url); sock.destroy(); });
  await new Promise((r) => server.listen(0, r)); port = server.address().port;
  const s = await start(path.join(dir, 'data'), { env: { SULTAN_FILTER_LISTS: at('lists', '/list.txt'), SULTAN_RESOURCES: res } }), m = await s.unlock('ad-tricks-123', true); await sleep(2000);
  for (const where of ['/', '/hidden']) {
    const on = where === '/' ? '' : ' (page hides where it comes from)'; asked.clear();
    await m.evaluate((u) => { newTab(u); }, at('news', where)); await sleep(3500);
    const look = (js) => m.evaluate((js) => current().view.executeJavaScript(js), js), shown = (q) => look(`[...document.querySelectorAll('${q}')].map((e) => getComputedStyle(e).display).join()`);
    const never = (x) => !asked.has(x) || x + ' was loaded';
    await step('ads from another site' + on, () => never('third/js'));
    await step('ads listed for this site only' + on, () => never('only/js'));
    await step('an ad script is swapped for a quiet one' + on, async () => { const r = never('swap/js'); return r !== true ? r : (await look('window.quiet')) === 1 || 'nothing in its place'; });
    await step('what the lists allow still loads' + on, async () => { const v = await look('window.ran'); return v === 'good ' || v; });
    await step('hidden reports and ad connections' + on, async () => { const v = await look('window.beacon'); return (v === 'stopped' && !asked.has('ws/w')) || [v, ...asked]; });
    await step('video ads' + on, () => never('video/vast'));
    await step('every helper script runs, also beside a broken one, and gets its text exactly' + on, async () => { const v = await look('[window.helpers, window.passed, window.smuggled === undefined, typeof Helper].join("|")'); return v === "h1 h2 |100% `+(window.smuggled=1)+` $' ${1} \\d|true|undefined" || v; });
    await step('the ad blocker check sees nothing' + on, async () => (await look('wall')) === false);
    await step('ad boxes, also by their words and when they come late' + on, async () => { const v = [await shown('.banner-ad'), await shown('#words'), await shown('.late'), await shown('.new-ad-box'), await shown('#text')].join(); return v === 'none,none,none,none,block' || v; });
    await step('"turn off your ad blocker" goes and the page scrolls' + on, async () => { const v = [await look('document.querySelectorAll(".cover").length'), await look('getComputedStyle(document.body).overflowY')].join(); return v === '0,auto' || v; });
    await step('ads inside a frame' + on, async () => { const t = s.browser.targets().filter((x) => x.url().includes('frame.localhost')).at(-1); if (!t) return 'no frame'; const c = await t.createCDPSession(), v = (await c.send('Runtime.evaluate', { expression: 'getComputedStyle(document.querySelector(".inner")).display' })).result.value; return v === 'none' || v; });
  }
  await step('a player that waits for Google\'s ad script gets a quiet one', async () => { const v = await m.evaluate(() => current().view.executeJavaScript('new Promise((r) => { const s = document.createElement("script"); s.src = "https://imasdk.googleapis.com/js/sdkloader/ima3.js"; s.onload = () => r(!!window.google.ima); s.onerror = () => r("stopped"); document.head.append(s); })')); return v === true || v; });
  await step('a site told by the lists to run no scripts', async () => { await m.evaluate((u) => { newTab(u); }, at('strict', '/')); await sleep(1500); const v = await m.evaluate(() => current().title); return v === 'quiet' || v; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.closeAllConnections(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
