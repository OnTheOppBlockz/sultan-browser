// The rules of aimed-rules.js, whole pages and tracking tags in the real app, with made-up sites. node test/aimed-native.js
'use strict';
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { start, sleep, step, done } = require('./app');
const LIST = ['! test', '/throw/*$script,3p,to=a.localhost', '/top/*$script,top=news.localhost', '/post/*$xhr,method=post', '||fake.localhost^$doc', '$removeparam=tag', '||never.localhost^'].join('\n');
(async () => {
  let port; const seen = [], at = (h) => 'http://' + h + '.localhost:' + port;
  const srv = http.createServer((q, r) => {
    seen.push(q.headers.host.split('.')[0] + ' ' + q.method + ' ' + q.url);
    if (q.url === '/loop') { r.writeHead(302, { Location: '/loop?tag=1' }); return r.end(); }
    const type = q.url === '/list' ? 'text/plain' : /\.js/.test(q.url) ? 'text/javascript' : 'text/html';
    r.writeHead(200, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*' });
    r.end(q.url === '/list' ? LIST : type.endsWith('script') ? 'window.ran = (window.ran || "") + new URL(document.currentScript.src).hostname[0] + ";"' : '<!doctype html><title>' + q.headers.host + '</title><p>page ' + q.url);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); port = srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-aimed-'));
  const s = await start(dir, { env: { SULTAN_FILTER_LISTS: 'http://localhost:' + port + '/list', SULTAN_RESOURCES: path.join(__dirname, 'local-test-resources.json') } }), m = await s.unlock('aimed-rules-1234', true);
  await sleep(2500);
  const open = async (url) => { await m.evaluate((u) => { for (const t of [...tabs]) if (tabs.length > 1) closeTab(t.id); newTab(u); }, url); await sleep(1500); };
  const page = (code) => m.evaluate((c) => current().view.executeJavaScript(c), code);
  const load = (url) => page('new Promise((d) => { const s = document.createElement("script"); s.src = ' + JSON.stringify(url) + '; s.onload = () => d("ran"); s.onerror = () => d("stopped"); document.head.append(s); })');
  const is = (got, want) => JSON.stringify(got) === JSON.stringify(want) || got;

  await open(at('news') + '/');
  await step('a rule for one destination stops only that one', async () => is([await load(at('a') + '/throw/1.js'), await load(at('b') + '/throw/1.js')], ['stopped', 'ran']));
  await step('a rule for one open page works there', async () => is(await load(at('b') + '/top/1.js'), 'stopped'));
  await step('a rule for the way of sending', async () => is(await page('Promise.all(["POST", "GET"].map((method) => fetch(' + JSON.stringify(at('b') + '/post/1') + ', { method }).then(() => "sent", () => "stopped")))'), ['stopped', 'sent']));
  await step('tags are taken off what a page loads', async () => { await load(at('b') + '/x.js?tag=9&v=a%20b'); return is(seen.filter((x) => x.includes('/x.js')), ['b GET /x.js?v=a%20b']); });
  await open(at('other') + '/');
  await step('... and not on another page', async () => is(await load(at('b') + '/top/1.js'), 'ran'));
  await open(at('news') + '/p?tag=1&v=a%2Fb&y#part');
  await step('a link loses its tag and nothing else', async () => is([seen.filter((x) => x.includes('/p?')), await page('location.search + location.hash')], [['news GET /p?v=a%2Fb&y'], '?v=a%2Fb&y#part']));
  await open(at('news') + '/loop');
  await step('a site that puts its tag back still opens', async () => is(await page('document.body.innerText'), 'page /loop?tag=1'));
  await open(at('fake') + '/get');
  await step('a site on the list of fakes is stopped as a page', async () => { const u = await m.evaluate(() => current().view.getURL()); return (u.includes('error.html') && u.includes('2001') && !seen.some((x) => x.startsWith('fake'))) || u; });
  await step('... and you can open it all the same', async () => { await page('document.getElementById("retry").click()'); await sleep(1800); const u = await m.evaluate(() => current().view.getURL()); return (u === at('fake') + '/get' && seen.includes('fake GET /get')) || [u, await page('document.body.innerText')]; });
  await step('blocking paused on a site: nothing of this applies there', async () => {
    await m.evaluate(() => window.sultan.adblockSite('news.localhost', true)); await open(at('news') + '/q?tag=1');
    return is([await load(at('a') + '/throw/1.js'), seen.filter((x) => x.includes('/q?'))], ['ran', ['news GET /q?tag=1']]); });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL ', e); process.exit(1); });
