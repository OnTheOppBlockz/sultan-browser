// What you type in the address bar, and a router at home with its own certificate. Run: node test/address.js
const https = require('https'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { sleep, start, step, done } = require('./app');
const SITES = { 'example.com': 'https://example.com', 'bbc.co.uk/a?q=b': 'https://bbc.co.uk/a?q=b', 'example.com:8443/x': 'https://example.com:8443/x', 'example.com/index.html': 'https://example.com/index.html', 'm\u00fcnchen.de': 'https://m\u00fcnchen.de', '\u0444\u043e\u0442\u043e.\u0440\u0444': 'https://\u0444\u043e\u0442\u043e.\u0440\u0444',
  'localhost:3000': 'http://localhost:3000', '192.168.1.1': 'http://192.168.1.1', 'nas:5000': 'http://nas:5000', 'router/': 'http://router/', '[::1]:3000': 'http://[::1]:3000', 'about:blank': 'about:blank', 'C:\\Users\\me\\a #1.pdf': 'file:///C:/Users/me/a%20%231.pdf', 'view-source:https://example.com': 'view-source:https://example.com' };
const SEARCHES = ['what is 3.5 / 2', '1.5', 'and/or', 'c++', 'node.js', 'report.pdf', 'site:example.com', 'me@example.com', 'javascript:alert(1)', 'e.g. this', 'example.com is it down'];
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-address-')), key = path.join(ud, 'k.pem'), cert = path.join(ud, 'c.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '3', '-subj', '/CN=router'], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, r) => { r.setHeader('Content-Type', 'text/html'); r.end('<title>Router</title><img src="/x">settings'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'https://localhost:' + server.address().port + '/';
  const s = await start(ud), m = await s.unlock('address-test-12', true);
  await step('addresses open', () => m.evaluate((all) => { const bad = Object.entries(all).filter(([t, u]) => toUrl(t) !== u).map(([t]) => t + ' -> ' + toUrl(t)); return bad.length === 0 || bad; }, SITES));
  await step('everything else is searched', () => m.evaluate((all) => { const start = SultanSearch.url(engine(), 'x').slice(0, -1), bad = all.filter((t) => !toUrl(t).startsWith(start)).map((t) => t + ' -> ' + toUrl(t)); return bad.length === 0 || bad; }, SEARCHES));
  const page = () => m.evaluate(() => current().view.executeJavaScript('({ url: location.href, title: document.title, buttons: [...document.querySelectorAll("button")].filter((b) => !b.hidden).map((b) => b.textContent) })'));
  await step('a router with its own certificate is not opened just like that', async () => { await m.evaluate((u) => { newTab(u); }, site); await sleep(2000); const p = await page(); return (p.url.includes('error.html') && p.buttons.join() === 'Go back,Continue to the insecure site') || p; });
  await step('... but you may go on', async () => { await m.evaluate(() => { current().view.executeJavaScript('document.getElementById("retry").click()'); }); await sleep(2000); const p = await page(); return p.title === 'Router' || p; });
  await step('addresses with other letters are readable, and copied exactly', async () => {
    await m.evaluate((u) => { go(current().view, u); }, site + 'wiki/K%C3%B6ln%20Stadt'); await sleep(1500);
    const r = await m.evaluate(async () => { const shown = urlEl.value; urlEl.focus(); urlEl.select(); let copied = ''; const d = new DataTransfer(); urlEl.dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, cancelable: true, bubbles: true })); copied = d.getData('text/plain'); return [shown, copied]; });
    return (r[0] === site + 'wiki/K\u00f6ln%20Stadt' && r[1] === site + 'wiki/K%C3%B6ln%20Stadt') || r;
  });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
