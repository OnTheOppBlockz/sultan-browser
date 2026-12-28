// A page touches its own frame before it has loaded, or Sultan does (the volume limit): clicks in the frame still count.
// Run: node test/touched-frame.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const server = http.createServer((q, r) => {
    if (q.url === '/list.txt') return r.end('! test\n##.frame-ad-box\n');
    if (q.url === '/res.json') return r.end('{}');
    r.setHeader('Content-Type', 'text/html');
    if (q.url.startsWith('/inner')) return setTimeout(() => r.end('<title>inner</title><body style="margin:0"><button id="b" style="width:180px;height:50px" onclick="window.open(\'/opened\')">Open</button><div class="frame-ad-box">AD</div>'), 250);
    if (q.url.startsWith('/page')) return r.end('<title>page</title><body style="margin:0"><iframe id="f" src="/inner" width="200" height="90"></iframe><script>if (location.search === "?touch") document.getElementById("f").contentWindow.mine = 1</script>');
    r.end('<title>opened</title>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://frames.test:' + server.address().port, local = 'http://localhost:' + server.address().port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-frame-')), res = path.join(ud, 'res.json'); fs.writeFileSync(res, JSON.stringify({ scriptlets: [], redirects: [] }));
  const s = await start(ud, { env: { SULTAN_FILTER_LISTS: local + '/list.txt', SULTAN_RESOURCES: res, SULTAN_SITE_LISTS: '{}' }, args: ['--no-proxy-server', '--host-resolver-rules=MAP frames.test 127.0.0.1'] });
  const m = await s.unlock('touched-frame-1', true); await m.evaluate(() => saveSetting({ httpsOnly: false })); await sleep(2500);
  for (const how of ['plain', 'touch']) await step(how + ': a click in the frame opens its page', async () => {
    await m.evaluate((u) => { newTab(u); while (tabs.length > 1) closeTab(tabs[0].id); }, site + '/page?' + how); await sleep(2500);
    const hidden = await m.evaluate(() => current().view.executeJavaScript('getComputedStyle(document.getElementById("f").contentDocument.querySelector(".frame-ad-box")).display'));
    const at = await m.evaluate(() => { const r = current().view.getBoundingClientRect(); return [r.x, r.y]; });
    await m.mouse.click(at[0] + 40, at[1] + 20); await sleep(1800);
    const open = await m.evaluate(() => tabs.map((t) => { try { return new URL(t.view.getURL()).pathname; } catch { return ''; } }));
    return ((how === 'touch' || hidden === 'none') && open.includes('/opened')) || [hidden, open]; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); fs.rmSync(ud, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
