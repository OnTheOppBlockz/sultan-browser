// A long download outlives the lock, and closing Sultan in the middle of one asks first. Run: node test/lock-download.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const PART = 1e6, PARTS = 24;
(async () => {
  let ended = 0, broken = 0;
  const server = http.createServer((q, r) => {
    if (!q.url.endsWith('.bin')) { r.setHeader('Content-Type', 'text/html'); return r.end('<title>Files</title><a id="a" href="/big.bin">big</a>'); }
    r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': PART * PARTS }); let n = 0;
    const t = setInterval(() => { r.write(Buffer.alloc(PART, 7)); if (++n === PARTS) { clearInterval(t); r.end(); ended++; } }, 500);
    r.on('close', () => { clearInterval(t); if (n < PARTS) broken++; });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port + '/';
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-ld-')), dl = path.join(ud, 'dl'); fs.mkdirSync(dl);
  const s = await start(ud, { env: { SULTAN_DOWNLOAD_DIR: dl } }); let m = await s.unlock('download-test-1', true);
  const begin = async () => { await m.evaluate((u) => { newTab(u); }, site); await sleep(1500); await m.evaluate(() => current().view.executeJavaScript('document.getElementById("a").click()')); await sleep(2000); };
  await step('locking does not break a running download', async () => {
    await begin(); m.evaluate(() => window.sultan.lock()).catch(() => {}); await sleep(PARTS * 500 + 1500);
    const f = path.join(dl, 'big.bin'), size = fs.existsSync(f) ? fs.statSync(f).size : 0; return (size === PART * PARTS && !broken) || { size, broken, ended };
  });
  await step('closing in the middle of one asks first', async () => {
    m = await s.unlock('download-test-1'); await begin(); m.evaluate(() => { window.sultan.quit(); }).catch(() => {}); await sleep(900);
    const asked = await m.evaluate(() => !!document.querySelector('.close-anyway')); if (!asked) return 'not asked';
    await m.evaluate(() => [...document.querySelectorAll('.ask-buttons button')].find((b) => b.textContent === 'Cancel').click()); await sleep(600);
    return m.evaluate(() => tabs.length > 0);
  });
  await step('... and closes when you say so', async () => { m.evaluate(() => { window.sultan.quit(); }).catch(() => {}); await sleep(900); m.evaluate(() => document.querySelector('.close-anyway').click()).catch(() => {}); return Promise.race([s.gone.then(() => true), sleep(12000).then(() => 'still open')]); });
  if (process.env.LOG) console.log(s.log.slice(-800));
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
