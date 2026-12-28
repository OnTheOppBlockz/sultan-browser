// Workspaces with their own sign-ins: two accounts on one site, never mixed up, with every protection of an ordinary tab.
// Run: node test/spaces.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const PASS = 'two-accounts-1';
(async () => {
  const seen = {}; let ads = 0;
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), who = (/who=(\w+)/.exec(q.headers.cookie || '') || [])[1] || 'nobody';
    seen[u.pathname] = who;
    if (u.pathname === '/list.txt') return r.end('! test\n/ad.js$script\n##.adbox\n');
    if (u.pathname === '/ad.js') { ads++; return r.end(''); }
    if (u.pathname === '/tool.exe') { r.setHeader('Content-Disposition', 'attachment; filename="tool.exe"'); return r.end('MZ'); }
    if (u.pathname === '/file.bin') { r.setHeader('Content-Disposition', 'attachment; filename="file.bin"'); return r.end(who); }
    r.setHeader('Content-Type', 'text/html');
    if (u.pathname === '/login') r.setHeader('Set-Cookie', ['who=' + u.searchParams.get('u') + '; Path=/; Max-Age=86400', 'visit=1; Path=/']);
    r.end('<title>' + (u.pathname === '/login' ? 'in' : who) + '</title><body style="margin:0"><a id="a" href="/page" target="_blank" style="display:block;height:40px">link</a><button id="w" style="height:40px" onclick="window.open(\'/window\',\'x\',\'width=400,height=300\')">window</button><div class="adbox">AD</div><script src="/ad.js"></script><p>' + who);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const port = server.address().port, site = 'http://accounts.test:' + port, local = 'http://localhost:' + port;
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-spaces-')), res = path.join(ud, 'res.json'), dl = path.join(ud, 'dl'); fs.mkdirSync(dl); fs.writeFileSync(res, JSON.stringify({ scriptlets: [], redirects: [] }));
  const opts = { env: { SULTAN_FILTER_LISTS: local + '/list.txt', SULTAN_RESOURCES: res, SULTAN_SITE_LISTS: '{}', SULTAN_DOWNLOAD_DIR: dl }, args: ['--no-proxy-server', '--host-resolver-rules=MAP accounts.test 127.0.0.1'] };
  let s = await start(ud, opts), m = await s.unlock(PASS, true);
  await m.evaluate(async () => { await saveSetting({ httpsOnly: false, restoreTabs: true }); }); await sleep(2500);
  const go = async (p) => { await m.evaluate((u) => { newTab(u); }, site + p); await sleep(1300); };
  const title = () => m.evaluate(() => current().view.executeJavaScript('document.title'));
  const at = () => m.evaluate(() => ({ ws: currentWs, space: current().space || 0, n: tabs.length }));
  const click = async (sel) => { const p = await m.evaluate(async (x) => { const r = current().view.getBoundingClientRect(), b = JSON.parse(await current().view.executeJavaScript('JSON.stringify(document.querySelector("' + x + '").getBoundingClientRect())')); return [r.x + b.x + 15, r.y + b.y + 15]; }, sel); await m.mouse.click(p[0], p[1]); await sleep(1500); };

  await go('/login?u=anna'); await go('/page');
  await step('signed in as Anna in Main', async () => (await title()) === 'anna' || title());
  await m.evaluate(() => { addWorkspace('Second'); document.getElementById('btn-sidesetup').click(); }); await sleep(500);
  await step('the switch in the sidebar menu gives a workspace its own sign-ins', async () => {
    await m.evaluate(() => document.querySelector('[data-setup-key="workspace-own:1"]').click()); await sleep(500);
    const x = await m.evaluate(() => [workspaces[0].own, document.querySelectorAll('.ws-btn.own').length]); return (x[0] === true && x[1] === 1) || x; });
  await m.evaluate(() => { if (!sideSetup.hidden) document.getElementById('btn-sidesetup').click(); switchWorkspace(1); }); await sleep(700);
  await go('/page');
  await step('there Anna is unknown', async () => { const x = [await title(), await at()]; return (x[0] === 'nobody' && x[1].space === 1) || x; });
  await go('/login?u=ben'); await go('/page');
  await step('and Ben signs in', async () => (await title()) === 'ben' || title());
  await step('every protection is the same as in an ordinary tab', async () => {
    const probe = async () => { const n = ads; await go('/page?fbclid=x'); const page = await m.evaluate(() => current().view.executeJavaScript(`Promise.all(['geolocation', 'camera', 'notifications', 'midi'].map((name) => navigator.permissions.query({ name }).then((p) => name + ':' + p.state, () => name + ':-'))).then((asks) => JSON.stringify({ asks, address: location.search, ad: getComputedStyle(document.querySelector('.adbox')).display,
      agent: navigator.userAgent, memory: navigator.deviceMemory, cores: navigator.hardwareConcurrency, chrome: typeof chrome, node: typeof require + typeof process + typeof window.sultan }))`)); return { ...JSON.parse(page), ads: ads - n }; };
    const there = await probe(); await m.evaluate(() => switchWorkspace(0)); const here = await probe(); await m.evaluate(() => switchWorkspace(1)); await sleep(900);
    return (JSON.stringify(there) === JSON.stringify(here) && there.ads === 0 && there.ad === 'none' && there.address === '' && !/granted/.test(there.asks.join())) || [there, here]; });
  await step('a link opens with the same sign-ins', async () => { delete seen['/page']; const n = (await at()).n, from = await m.evaluate(() => [currentWs, current().ws, current().space, tabUrl(current()), activeId]); await click('#a'); const x = [seen['/page'], (await at()).n - n, await m.evaluate(() => tabs.every((t) => (t.space || 0) === (t.ws === 1 ? 1 : 0)))]; return (x[0] === 'ben' && x[1] === 1 && x[2]) || [x, from, await m.evaluate(() => tabs.map((t) => [t.id, t.ws, t.space, t.openedBy, tabUrl(t).slice(-12)].join(':')))]; });
  await step('so does a window the page opens', async () => { await click('#w'); return seen['/window'] === 'ben' || String(seen['/window']); });
  await step('a download is fetched with them', async () => { await m.evaluate((u) => { current().view.executeJavaScript('location.href = ' + JSON.stringify(u)); }, site + '/file.bin'); for (let i = 0; i < 20 && !fs.existsSync(path.join(dl, 'file.bin')); i++) await sleep(200); await sleep(300); const x = fs.readFileSync(path.join(dl, 'file.bin'), 'utf8'); return x === 'ben' || x; });
  await step('a program is stopped there too', async () => { await go('/page'); await m.evaluate((u) => { current().view.executeJavaScript('location.href = ' + JSON.stringify(u)); }, site + '/tool.exe'); await sleep(1200); return !fs.existsSync(path.join(dl, 'tool.exe')); });
  await step('a space that does not exist gets no page at all', async () => { const x = await m.evaluate(async (u) => { const v = document.createElement('webview'); v.setAttribute('partition', 'space:9'); v.src = u; v.style.cssText = 'width:10px;height:10px;position:fixed'; document.body.append(v); await new Promise((r) => setTimeout(r, 1200)); let id = 0; try { id = v.getWebContentsId(); } catch { id = 0; } v.remove(); return id; }, site + '/ghost'); return (!seen['/ghost']) || [x, seen['/ghost']]; });

  await step('Main still knows only Anna', async () => { await m.evaluate(() => switchWorkspace(0)); await go('/page'); const x = [await title(), (await at()).space]; return (x[0] === 'anna' && x[1] === 0) || x; });
  await step('a tab moved to the workspace is opened again with its sign-ins', async () => { const n = (await at()).n; await m.evaluate(() => { moveToWs([current()], 1); applyWsVisibility(); drawWorkspaces(); }); await sleep(1500); const x = [await title(), await at()]; return (x[0] === 'ben' && x[1].ws === 1 && x[1].n === n) || [x, n]; });
  await step('a pinned tab stays with its own', async () => { await m.evaluate(() => { setPinned(current(), true); switchWorkspace(0); }); await sleep(600); const x = await m.evaluate(() => { const p = tabs.find((t) => t.pinned); return [p.space, p.tab.classList.contains('ws-hidden')]; }); return (x[0] === 1 && x[1]) || x; });

  await m.evaluate(() => switchWorkspace(1)); await sleep(5500); await m.evaluate(() => { window.sultan.lock(); }); await sleep(2500);
  m = await s.unlock(PASS); await sleep(2500);
  await step('after locking both are still signed in, each in its place', async () => { await m.evaluate(() => { currentWs = 0; applyWsVisibility(); }); await go('/page'); const a = await title(); await m.evaluate(() => switchWorkspace(1)); await go('/page'); const x = [a, await title(), await m.evaluate(() => tabs.filter((t) => t.pinned).map((t) => t.space).join())]; return (x[0] === 'anna' && x[1] === 'ben' && x[2] === '1') || x; });
  if (!(await s.quit())) console.log('FAIL  Sultan did not close'); s = await start(ud, opts); m = await s.unlock(PASS); await sleep(2500);
  await step('and after a restart', async () => { await m.evaluate(() => { currentWs = 0; applyWsVisibility(); }); await go('/page'); const a = await title(); await m.evaluate(() => switchWorkspace(1)); await go('/page'); const x = [a, await title()]; return x.join() === 'anna,ben' || x; });
  await step('switching it off asks first', async () => { const press = (sel) => m.evaluate((x) => { const e = document.querySelector(x); e.click(); }, sel); await m.evaluate(() => { if (sideSetup.hidden) document.getElementById('btn-sidesetup').click(); }); await sleep(500); await press('[data-setup-key="workspace-own:1"]'); await sleep(200); const x = await m.evaluate(() => [workspaces[0].own, !document.querySelector('.ws-ask').hidden]); return (x[0] && x[1]) || x; });
  await step('switched off: its tabs go on in Main\u2019s sign-ins', async () => { const n = (await at()).n; await m.evaluate(() => document.querySelector('.ws-ask .btn:not(.ghost)').click()); await sleep(1500); await go('/page'); const x = [await title(), await at(), await m.evaluate(() => tabs.some((t) => t.space))]; return (x[0] === 'anna' && x[1].n === n + 1 && !x[2]) || [x, n]; });
  await step('and Ben is forgotten, also when it is switched on again', async () => { await sleep(2500); await m.evaluate(() => setOwnSignIns(1, true)); await sleep(1000); await go('/page'); const x = await title(); return x === 'nobody' || x; });
  await step('removing the workspace closes nothing', async () => { const n = (await at()).n; await m.evaluate(() => removeWorkspace(1)); await sleep(1500); const x = [await at(), await m.evaluate(() => tabs.every((t) => !t.ws && !t.space))]; return (x[0].n === n && x[0].ws === 0 && x[1]) || [x, n]; });
  await step('a fresh start signs out everywhere', async () => { await m.evaluate(async () => { addWorkspace('Third'); await setOwnSignIns(1, true); switchWorkspace(1); }); await go('/login?u=carl'); await go('/page'); const a = await title(); await m.evaluate(() => freshStart()); await sleep(2500); await go('/page'); const b = await title(); await m.evaluate(() => switchWorkspace(1)); await go('/page'); const x = [a, b, await title()]; return x.join() === 'carl,nobody,nobody' || x; });
  await step('no errors', () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); fs.rmSync(ud, { recursive: true, force: true }); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
