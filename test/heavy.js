// 100 open tabs with big downloads running: everything must stay correct and quick.
// Run:  xvfb-run -a node test/heavy.js        (Linux)   or   node test/heavy.js   (Windows)
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { sleep, start, ok, step, done } = require('./app');

const PORT = 8801, SITE = 'http://localhost:' + PORT, PW = 'heavy-test-12', TABS = Number(process.env.TABS) || 100, MB = Number(process.env.MB) || 400;
const chunk = crypto.randomBytes(1024 * 1024);
const want = (() => { const h = crypto.createHash('sha256'); for (let i = 0; i < MB; i++) h.update(chunk); return h.digest('hex'); })();
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/big')) {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': MB * chunk.length, 'Content-Disposition': 'attachment; filename="' + req.url.slice(1) + '.bin"' });
    let i = 0; const next = () => { while (i < MB) { i++; if (!res.write(chunk)) return res.once('drain', () => setTimeout(next, 5)); } res.end(); };
    return next();
  }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<title>Page ' + req.url.slice(1) + '</title>' + '<p style="background:linear-gradient(#123,#456)">some ordinary text to lay out</p>'.repeat(300) + '<script>let n=0;setInterval(()=>{document.title.length;n++},500)</script>');
});
const sha = (f) => new Promise((r, j) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', (d) => h.update(d)).on('end', () => r(h.digest('hex'))).on('error', j); });

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-heavy-')), dl = path.join(ud, 'dl'); fs.mkdirSync(dl);
  let s = await start(ud, { env: { SULTAN_DOWNLOAD_DIR: dl } }), m = await s.unlock(PW, true);
  await m.evaluate(async () => { await saveSetting({ restoreTabs: true, downloadGuard: false }); });
  // the longest time Sultan's own window was stuck, in ms
  await m.evaluate(() => { window.stuck = 0; let last = performance.now(); setInterval(() => { const now = performance.now(); window.stuck = Math.max(window.stuck, now - last - 50); last = now; }, 50); });
  await step(TABS + ' tabs open while three ' + MB + ' MB downloads run', async () => {
    await m.evaluate((u) => { newTab(u + '/first'); }, SITE); await sleep(1500);
    await m.evaluate((u) => { for (const n of ['big1', 'big2', 'big3']) tabs.at(-1).view.executeJavaScript(`{const a=document.createElement('a');a.href='${u}/${n}';a.download='';a.click()}`, true); }, SITE);
    for (let i = 0; i < TABS; i++) { await m.evaluate((u) => { newTab(u); }, SITE + '/' + i); await sleep(150); }
    for (let i = 0; i < 120; i++) { await sleep(1000); if (await m.evaluate(() => tabs.every((t) => t.sleeping || !t.view || !t.view.isLoading()))) break; }
    const n = await m.evaluate(() => ({ all: tabs.length, right: tabs.filter((t) => /^Page \d+$/.test(t.title)).length, asleep: tabs.filter((t) => t.sleeping).length }));
    console.log('      ' + JSON.stringify(n));
    return (n.all >= TABS + 1 && n.right >= TABS) || n;
  }, 400000);
  await step('switching between them is quick and each shows its own page', async () => {
    await m.evaluate(() => { window.stuck = 0; });
    const times = await m.evaluate(async () => { const out = []; for (let i = 5; i < tabs.length; i += 7) { const t = tabs[i], a = performance.now(); activate(t.id); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); out.push(performance.now() - a); } return out; });
    times.sort((a, b) => a - b); const middle = Math.round(times[times.length >> 1]), worst = Math.round(times.at(-1)), stuck = Math.round(await m.evaluate(() => window.stuck));
    console.log('      typical switch ' + middle + ' ms, slowest ' + worst + ' ms, window stuck at most ' + stuck + ' ms');
    return (middle < 250 && worst < 1500) || { middle, worst };
  });
  await step('the downloads arrive complete', async () => {
    for (let i = 0; i < 240; i++) { const f = fs.readdirSync(dl); if (['big1', 'big2', 'big3'].every((n) => f.includes(n + '.bin') && fs.statSync(path.join(dl, n + '.bin')).size === MB * chunk.length)) break; await sleep(1000); }
    await sleep(1500);
    for (const n of ['big1', 'big2', 'big3']) if (await sha(path.join(dl, n + '.bin')) !== want) return n + ' is damaged';
    return true;
  }, 300000);
  await step('locking is quick, and afterwards your tabs come back', async () => {
    await sleep(1500);
    const a = Date.now(); m.evaluate(() => window.sultan.lock()).catch(() => {}); await s.find('lock.html'); const locked = Date.now() - a;
    m = await s.unlock(PW); const back = await m.evaluate(() => ({ n: tabs.length, asleep: tabs.filter((t) => t.sleeping).length })), open = Date.now() - a - locked;
    console.log('      locked in ' + locked + ' ms, open again after ' + open + ' ms, ' + JSON.stringify(back));
    return (locked < 5000 && back.n >= TABS) || { locked, back };
  });
  ok(!s.errors.length, 'no script errors in Sultan ' + s.errors.slice(0, 3).join(' / '));
  await s.kill(); server.close(); try { fs.rmSync(ud, { recursive: true, force: true }); } catch { /* left behind */ }
  done();
})().catch((e) => { console.error('FAIL ', e && e.stack); process.exit(1); });
