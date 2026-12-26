// Pop-up windows are protected like tabs and can't fill the screen; the decoy browser shows nothing of yours; a full disk can't
// stop the lock. Run: node test/pages-apart.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const PW = 'pages-real-12', DECOY = 'pages-decoy-12';
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { const x = await f().catch(() => null); if (x) return x; } return null; };
(async () => {
  const seen = {};
  const print = "(()=>{const c=document.createElement('canvas');c.width=c.height=60;const x=c.getContext('2d');x.fillStyle='#a37';x.font='20px serif';x.fillText('Sultan',2,30);return c.toDataURL()})()";
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/say') { seen[u.searchParams.get('who')] = JSON.parse(u.searchParams.get('v')); return res.end(); }
    if (u.pathname === '/list.txt') return res.end('localhost##.ad-box-here\n');
    res.setHeader('Content-Type', 'text/html');
    const say = (who, extra = '') => `<div class="ad-box-here">ad</div><script>onload=()=>setTimeout(async()=>{let full='yes';${extra}fetch('/say?who=${who}&v='+encodeURIComponent(JSON.stringify({print:${print},ad:getComputedStyle(document.querySelector('.ad-box-here')).display,full})))},1500)</script>`;
    if (u.pathname === '/pop') return res.end('<title>Pop</title>' + say('pop') + '<button id="f" style="position:fixed;inset:0;width:100%" onclick="document.documentElement.requestFullscreen().then(()=>fetch(\'/say?who=full&v=true\'),()=>fetch(\'/say?who=full&v=false\'))">full</button>');
    res.end('<title>Tab</title>' + say('tab') + '<button id="o" style="position:fixed;inset:0;width:100%" onclick="window.open(\'/pop\',\'p\',\'width=420,height=320\')">open</button>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = 'http://localhost:' + server.address().port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-apart-'));
  const s = await start(dir, { env: { SULTAN_FILTER_LISTS: site + '/list.txt' } }); let m = await s.unlock(PW, true);
  await sleep(1500);
  await m.evaluate((u) => { newTab(u); }, site + '/');
  await until(async () => seen.tab);
  const box = await m.evaluate(() => { const b = current().view.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await m.mouse.click(...box);
  await until(async () => seen.pop, 9000);
  await step('a pop-up window opened', async () => !!seen.pop);
  await step('it shows the site the same made-up details as the tab', async () => !!seen.pop && seen.pop.print === seen.tab.print);
  await step('ads are hidden in the tab and in the pop-up', async () => (seen.tab.ad === 'none' && seen.pop?.ad === 'none') || [seen.tab.ad, seen.pop?.ad].join());
  const pop = await s.find('/pop');
await pop.click('#f'); await sleep(1500);
  await step('the pop-up may not fill the screen', () => pop.evaluate(() => !document.fullscreenElement));

  await m.evaluate(async (p) => { await window.sultan.setDuress(p); await saveSetting({ searchEngine: 'duckduckgo', cornerStyle: 'round', restoreTabs: true, compactTabs: true, sidebarHide: ['history'] }); }, DECOY);
  await sleep(700);
  const jam = path.join(dir, 'vault.bin.tmp');
  const undo = fs.existsSync(jam); fs.mkdirSync(path.join(jam, 'x'), { recursive: true });
  m.evaluate(() => { newTab('about:blank'); setTimeout(() => window.sultan.lock(), 900); }).catch(() => {});
  await step('a disk that takes nothing more does not stop the lock', async () => (!undo && !!(await until(async () => s.find('lock.html', 3), 9000)) && !(await s.find('index.html', 3).catch(() => null))) || 'still open');
  fs.rmSync(jam, { recursive: true, force: true });
  m = await s.unlock(DECOY);
  await step('the decoy knows nothing of your settings', async () => { const x = await m.evaluate(() => [settings.searchEngine, settings.cornerStyle, settings.compactTabs, settings.sidebarHide.length, duressSet, recoverySet]); return JSON.stringify(x) === '["google","sharp",false,0,false,false]' || JSON.stringify(x); });
  m.evaluate(() => window.sultan.lock()).catch(() => {}); await sleep(1500);
  m = await s.unlock(PW);
  await step('your own settings are still there', async () => { const x = await m.evaluate(() => [settings.searchEngine, settings.cornerStyle]); return x.join() === 'duckduckgo,round' || x.join(); });
  await s.kill(); server.closeAllConnections(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
