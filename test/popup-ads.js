// The pop-up rules of the filter lists, alone and in the real app. node test/popup-ads.js
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { parse, matcher } = require('../popup-ads'), filterLists = require('../filter-lists');
const assert = require('node:assert/strict');
const site = (u) => { try { return new URL(u).hostname.split('.').slice(-2).join('.'); } catch { return ''; } };
const LIST = ['||ads.example^$popup', '||net.example^$all', '||track.example^$popup,third-party', '@@||good.net.example^$popup', '/apop/zone/*$doc,popup', '/?z=*&synced=true$popup',
  '$popup,third-party,domain=films.example', '||pay.example/r?$popup,domain=~shop.example', '$popup', '||late.example^$popup,header=x', '||half.example^$popup,to=com', 'x.example##.popup$popup'];
const kind = matcher(parse([LIST.join('\n')]), (a, b) => site(a) === site(b));
for (const [url, from, want] of [
  ['https://a.ads.example/', 'https://x.example/', 'listed'], ['https://net.example/x', 'https://x.example/', 'listed'], ['https://good.net.example/', 'https://x.example/', ''],
  ['https://track.example/', 'https://x.example/', 'listed'], ['https://track.example/2', 'https://www.track.example/', ''],
  ['https://q7w8.example/apop/zone/12?x', 'https://x.example/', 'listed'], ['https://q9.example/?z=12&synced=true', 'https://x.example/', 'listed'],
  ['https://any.example/', 'https://films.example/v', 'site'], ['https://films.example/v2', 'https://films.example/v', ''], ['https://any.example/', 'https://x.example/', ''],
  ['https://pay.example/r?1', 'https://x.example/', 'listed'], ['https://pay.example/r?1', 'https://shop.example/', ''],
  ['https://late.example/', 'https://x.example/', ''], ['https://half.example/', 'https://x.example/', ''], ['about:blank', 'https://films.example/', ''],
]) assert.equal(kind(url, from), want, url + ' from ' + from);
assert.equal(filterLists.clean('a.test#?#.x:has-text(Ad)\na.test#@?#.y:has(b)\n! a#?#b\n||a.test/#?#x^'), 'a.test##.x:has-text(Ad)\na.test#@#.y:has(b)\n! a#?#b\n||a.test/#?#x^', 'extended hiding syntax');

const DESTINATIONS = [
  '*$popup,3p,from=films.example,to=~com|~net|~pay.example',
  '/offer/*$popup,to=com|net',
  '/special/*$popup,to=good.example|~safe.good.example',
  '*$popup,denyallow=pay.example|auth.example,domain=shop.example',
  '*$popup,to=target.example',
  '@@||allowed.example^$popup,to=allowed.example,domain=films.example',
  '@@||auth.net^$popup,domain=shop.example',
  '||always.example^$popup',
  '@@||always.example^$popup,to=always.example,from=films.example',
  '/mixed/*$popup,to=~com|net|org',
  '/bad/*$popup,to=bad.example|', '/bad/*$popup,to=bad.*',
  '/bad/*$popup,to=/bad/', '/bad/*$popup,to=bad.example,to=other.example',
  '/bad/*$popup,denyallow=~safe.example,domain=shop.example',
  '/bad/*$popup,denyallow=safe.example',
  '*$popup,to=~safe.example', '*$popup,to=com',
];
const parsed = parse([DESTINATIONS.join('\n')]);
assert.equal((parsed.destinations || []).length, 8);
const destKind = matcher(JSON.parse(JSON.stringify(parsed)), (a,b) => site(a) === site(b));
for (const [url, from, want] of [
  ['https://outside.org/', 'https://films.example/', 'site'],
  ['https://www.outside.COM./', 'https://films.example/', ''],
  ['https://cdn.foo.net/', 'https://films.example/', ''],
  ['https://auth.pay.example/', 'https://films.example/', ''],
  ['https://notpay.example/', 'https://films.example/', 'site'],
  ['https://pay.example.evil.org/', 'https://films.example/', 'site'],
  ['https://films.example/next', 'https://films.example/', ''],
  ['https://unrelated.org/', 'https://unrelated.example/', ''],
  ['https://example.com/offer/1', 'https://unrelated.example/', 'listed'],
  ['https://example.net/offer/1', 'https://unrelated.example/', 'listed'],
  ['https://example.org/offer/1', 'https://unrelated.example/', ''],
  ['https://example.org/offer/?goto=example.com', 'https://unrelated.example/', ''],
  ['https://good.example/special/x', 'https://unrelated.example/', 'listed'],
  ['https://sub.good.example/special/x', 'https://unrelated.example/', 'listed'],
  ['https://safe.good.example/special/x', 'https://unrelated.example/', ''],
  ['https://good.example.evil.org/special/x', 'https://unrelated.example/', ''],
  ['https://new.example/', 'https://shop.example/', 'site'],
  ['https://sub.pay.example/', 'https://shop.example/', ''],
  ['https://auth.example/', 'https://shop.example/', ''],
  ['https://auth.net/', 'https://shop.example/', ''],
  ['https://target.example/', 'https://unrelated.example/', 'listed'],
  ['https://sub.allowed.example/', 'https://films.example/', ''],
  ['https://always.example/', 'https://films.example/', ''],
  ['https://always.example/', 'https://unrelated.example/', 'listed'],
  ['https://test.net/mixed/x', 'https://unrelated.example/', 'listed'],
  ['https://test.org/mixed/x', 'https://unrelated.example/', 'listed'],
  ['https://test.com/mixed/x', 'https://unrelated.example/', ''],
  ['https://bad.example/bad/x', 'https://unrelated.example/', ''],
  ['https://bad.example/bad/x', 'https://shop.example/', 'site'],
  ['https://target.example/', '', ''],
  ['https://target.example/', 'about:blank', ''],
  ['https://127.0.0.1/', 'https://films.example/', ''],
  ['about:blank', 'https://films.example/', ''],
]) assert.equal(destKind(url, from), want, url + ' from ' + from);
const legacy = parse([LIST.join('\n')]);
delete legacy.destinations;
assert.equal(matcher(legacy, (a,b) => site(a) === site(b))('https://ads.example/', 'https://x.example/'), 'listed');
console.log('PASS popup baseline and 33 destination/exception/open controls; legacy cache');
if (process.argv.includes('--model-only')) process.exit(0);
const { start, sleep, step, done } = require('./app');

const PAGE = (other) => `<!doctype html><title>Film</title><style>a{position:absolute;left:0;top:0;width:300px;height:200px}</style><div style="width:300px;height:200px;background:#456">player</div>
  <a id="cover" href="${other}/landing" target="_blank" rel="noopener"></a><p style="margin-top:20px"><a id="zone" style="top:230px;height:20px" href="${other}/apop/zone/1" target="_blank">x</a><a id="own" style="top:260px;height:20px" href="/next" target="_blank">next part</a></p>
  <div class="promo">Sponsored</div><div class="promo">A review</div>`;
(async () => {
  let port;
  const srv = http.createServer((q, r) => { r.setHeader('Content-Type', q.url === '/list' ? 'text/plain' : 'text/html');
    r.end(q.url === '/list' ? '! test\n$popup,third-party,domain=localhost\n/apop/zone/*$doc,popup\nlocalhost,127.0.0.1#?#.promo:has-text(Sponsored)\n' : q.url === '/film' ? PAGE('http://' + (q.headers.host.startsWith('localhost') ? '127.0.0.1:' : 'localhost:') + port) : '<title>Other</title>other'); });
  await new Promise((r) => srv.listen(0, '0.0.0.0', r)); port = srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-popads-'));
  const env = { SULTAN_FILTER_LISTS: 'http://localhost:' + port + '/list', SULTAN_RESOURCES: path.join(__dirname, 'local-test-resources.json') };
  let s = await start(dir, { env }), m = await s.unlock('popup-ads-1234', true);
  await sleep(2500);
  const open = async (host) => { await m.evaluate((u) => { for (const t of [...tabs]) if (tabs.length > 1) closeTab(t.id); newTab(u); }, 'http://' + host + ':' + port + '/film'); await sleep(1800); return m.evaluate(() => tabs.length); };
  const click = async (x, y) => { const b = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.x, r.y]; }); await sleep(300); await m.mouse.click(b[0] + x, b[1] + y); await sleep(1500); return m.evaluate(() => tabs.map((t) => tabUrl(t)).join(' ')); };
  await open('localhost');
  await step('a "#?#" rule hides the ad and nothing else', async () => { const r = await m.evaluate(() => current().view.executeJavaScript('[...document.querySelectorAll(".promo")].map((e) => getComputedStyle(e).display).join()')); return r === 'none,block' || r; });
  await step('an invisible link over the player opens nothing', async () => { const r = await click(120, 100); return !r.includes('/landing') || r; });
  await step('... Sultan says so, and you can open it all the same', async () => {
    const said = await m.evaluate(() => document.getElementById('toast').textContent); await m.click('#toast .popup-notice-actions .btn'); // "Open anyway"; Alt+O does the same (main.js) await sleep(1500);
    const r = await m.evaluate(() => tabs.map((t) => tabUrl(t)).join(' ')); return (r.includes('/landing') && said.length > 5) || [said, r]; });
  await open('localhost');
  await step('... and from then on the site may', async () => { const r = await click(120, 100); return r.includes('/landing') || r; });
  await step('the site itself may always open its own pages', async () => { await open('localhost'); const r = await click(20, 270); return r.includes('/next') || r; });
  await step('an ad address that changes its site every day stays shut', async () => { await open('127.0.0.1'); const r = await click(5, 240); return !r.includes('/apop/') || r; });
  await step('other sites open links as usual', async () => { const r = await click(120, 100); return r.includes('/landing') || r; });
  await step('Fresh start takes the note about a stopped page along', async () => {
    await m.evaluate(() => { lastBlockedPopup = 'https://x.example/'; stoppedNotice(lastBlockedPopup, 'x.example', 'Blocked a popup to '); }); await m.evaluate(() => freshStart()); await sleep(800);
    const r = await m.evaluate(() => [lastBlockedPopup, !!document.querySelector('.popup-notice-actions')].join()); return r === ',false' || r; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  // What an older Sultan left behind: the same lists, read without the newer rules, an hour ago
  await s.quit();
  const file = (n) => path.join(dir, n), popups = JSON.parse(fs.readFileSync(file('adblock-popups-2.json'), 'utf8')); delete popups.more; delete popups.any; delete popups.destinations;
  fs.writeFileSync(file('adblock-popups-2.json'), JSON.stringify(popups)); fs.writeFileSync(file('adblock-lists.json'), JSON.stringify([env.SULTAN_FILTER_LISTS]));
  let asked = 0; srv.on('request', (q) => { if (q.url === '/list') asked++; });
  s = await start(dir, { env }); m = await s.unlock('popup-ads-1234'); await sleep(2500);
  await step('after an update the new rules are there at once, fetched one time', async () => { await open('127.0.0.1'); const r = await click(5, 240); return (!r.includes('/apop/') && asked === 1) || [r, asked]; });
  await s.quit(); s = await start(dir, { env }); m = await s.unlock('popup-ads-1234'); await sleep(1500);
  await step('... and not again at the next start', async () => { await open('127.0.0.1'); const r = await click(5, 240); return (!r.includes('/apop/') && asked === 1) || [r, asked]; });
  await s.kill(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL ', e); process.exit(1); });
