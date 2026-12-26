// Parts of Sultan crash while you browse, and it carries on. Run: node test/faults.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { sleep, start, step, done } = require('./app');
const win = process.platform === 'win32';
(async () => {
  const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<title>' + req.url + '</title><h1>' + req.url + '</h1>'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port, ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-faults-'));
  const s = await start(ud), m = await s.unlock('faults-test-12', true);
  const open = async (p) => { await m.evaluate((u) => { newTab(u); }, site + p); await sleep(1200); return m.evaluate(() => Promise.race([current().view.executeJavaScript('document.title'), new Promise((r) => setTimeout(r, 5000, 'no answer'))])); };
  // Ends every process of one kind that belongs to this test's Sultan
  const kill = (kind) => {
    const list = win ? JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Where-Object { $_.CommandLine } | Select-Object ProcessId, CommandLine | ConvertTo-Json -Compress'], { maxBuffer: 3e7 }).toString()).map((x) => [x.ProcessId, x.CommandLine])
      : execFileSync('ps', ['-eo', 'pid,args'], { maxBuffer: 3e7 }).toString().split('\n').map((l) => [Number(l.trim().split(' ')[0]), l]);
    const hit = list.filter(([, line]) => line.includes('--type=' + kind) && line.includes(path.basename(ud)));
    for (const [pid] of hit) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone already */ } }
    return hit.length;
  };
  await open('/a');
  await step('the graphics process', async () => { const n = kill('gpu-process'); await sleep(2500); const t = await open('/after-graphics'); return n > 0 && t === '/after-graphics' || { n, t }; });
  await step('the network, storage and sound processes', async () => { const n = kill('utility'); await sleep(3000); const t = await open('/after-network'); return n > 0 && t === '/after-network' || { n, t }; });
  await step('every open page at once', async () => {
    const n = await m.evaluate(async () => { const ids = tabs.map((t) => { try { return t.view.getWebContentsId(); } catch { return 0; } }).filter(Boolean); return (await Promise.all(ids.map((id) => window.sultan.endHungTab(id)))).filter(Boolean).length; });
    await sleep(2500); const t = await open('/after-crash'), pages = await m.evaluate(() => tabs.filter((x) => failedPage(safeUrl(x.view))?.code === 1001).length);
    return n > 2 && t === '/after-crash' && pages > 2 || { n, t, pages };
  });
  await step('what stopped is written down, without any address', async () => { const t = fs.readFileSync(path.join(ud, 'why-sultan-stopped.txt'), 'utf8'); return /engine stopped \| GPU/i.test(t) && !/localhost|http|after-/.test(t) || t; });
  await step('a crashed page comes back with Reload', async () => { const t = await m.evaluate(async () => { const x = tabs.find((y) => failedPage(safeUrl(y.view))?.url.endsWith('/a')); activate(x.id); reloadView(x.view); await new Promise((r) => setTimeout(r, 1500)); return x.view.getTitle(); }); return t === '/a' || t; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
