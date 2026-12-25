// A long day in Sultan: many tabs stay open while pages are opened, switched, reloaded, closed and reopened.
// Watches for anything that piles up or gets slower. Run: node test/long-session.js [minutes] [tabs]
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const MINUTES = Number(process.argv[2]) || 3, TABS = Number(process.argv[3]) || 60;
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const server = http.createServer((q, r) => {
  if (q.url.startsWith('/frame')) { r.setHeader('Content-Type', 'text/html'); return r.end('<p>embedded'); }
  r.setHeader('Content-Type', 'text/html');
  r.end(`<!doctype html><title>${q.url}</title><iframe src="/frame"></iframe>${'<p>some ordinary text to lay out</p>'.repeat(150)}<script>let old; setInterval(() => { old = Array.from({ length: 3000 }, (_, i) => ({ i })); document.title = ${JSON.stringify(q.url)}; }, 1000)</script>`);
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port;
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-long-')), { args: ['--js-flags=--expose-gc'] }), m = await s.unlock('long-session-12', true);
  const cdp = await m.createCDPSession(); let n = 0;
  const open = () => m.evaluate((u) => { newTab(u); }, site + '/' + n++);
  for (let i = 0; i < TABS; i++) { await open(); await sleep(150); }
  await sleep(3000);
  const round = async () => { // about 10 s; returns how long a switch and a new page take
    const switches = [], loads = [];
    for (let i = 0; i < 12; i++) {
      switches.push(await m.evaluate(async (x) => { const t = tabs[1 + Math.floor(x * (tabs.length - 1))], a = performance.now(); activate(t.id); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); return performance.now() - a; }, Math.random()));
      await sleep(250);
    }
    for (let i = 0; i < 5; i++) {
      const u = '/' + n, a = Date.now(); await open(); await m.waitForFunction((t) => current().title === t, { timeout: 30000 }, u); loads.push(Date.now() - a);
      if (i % 2) await m.evaluate(() => { current().view.reload(); }); await sleep(300);
      await m.evaluate((x) => { closeTab(tabs[1 + Math.floor(x * (tabs.length - 1))].id); }, Math.random()); await sleep(150);
      if (i === 3) { await m.evaluate(() => { HOTKEYS['reopen-tab'](); }); await sleep(500); await m.evaluate(() => { closeTab(tabs[tabs.length - 1].id); }); }
    }
    return { sw: median(switches), load: median(loads) };
  };
  const look = async () => { await cdp.send('HeapProfiler.collectGarbage'); const c = await cdp.send('Memory.getDOMCounters'), h = await cdp.send('Runtime.getHeapUsage'); return { nodes: c.nodes, listeners: c.jsEventListeners, heap: +(h.usedSize / 1048576).toFixed(1), tabs: await m.evaluate(() => tabs.length) }; };
  const first = { ...(await round()), ...(await look()) }; console.log('start', JSON.stringify(first));
  let last = first, all = []; const end = Date.now() + MINUTES * 60000;
  while (Date.now() < end) { last = { ...(await round()), ...(await look()) }; all.push(last); if (all.length % 5 === 0) console.log(Math.round((Date.now() - end) / 60000 + MINUTES) + ' min', JSON.stringify(last)); }
  const late = all.slice(-3), mid = (k) => median(late.map((x) => x[k])); console.log('end', JSON.stringify(last), n + ' pages opened');
  await step('no page crashed, every tab still answers', async () => { const dead = await m.evaluate(async () => (await Promise.all(tabs.slice(1).map((t) => Promise.race([t.view.executeJavaScript('1'), new Promise((r) => setTimeout(() => r(0), 8000))]).catch(() => 0)))).filter((x) => x !== 1).length); return dead === 0 || dead + ' tabs'; });
  await step('switching tabs is as quick as at the start', () => mid('sw') < Math.max(80, first.sw * 2) || mid('sw') + ' ms');
  await step('pages open as quickly as at the start', () => mid('load') < Math.max(600, first.load * 2) || mid('load') + ' ms');
  await step('nothing piles up in the window', () => (mid('nodes') < first.nodes * 1.3 + 500 && mid('listeners') < first.listeners * 1.3 + 100 && mid('heap') < first.heap * 1.5 + 5) || JSON.stringify(late));
  await step('no errors in the window', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
