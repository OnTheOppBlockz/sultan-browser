// Sultan smoke test: starts the real app on this machine and checks that the basics still work.
// Used by the automatic engine updates (a new Electron/Chromium is only released if this passes).
// Run:  xvfb-run -a node test/smoke.js        (Linux)   or   node test/smoke.js   (Windows/macOS)
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const PORT = 8790;
const DEBUG = 9340;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + m); if (!c) failures++; };

// A tiny local web site: a page with a video and a link, and a filter list that blocks one address
const PAGES = {
  '/page.html': '<!doctype html><title>Smoke page</title><p id="t">hello</p><video id="v" width="320" height="180"></video>'
    + '<script>window.result = "pending"; fetch("http://ads.smoke-blocked.localhost:' + PORT + '/ad.js", { mode: "no-cors" }).then(() => { result = "loaded"; }).catch(() => { result = "blocked"; });</script>',
  '/list.txt': '! smoke test list\n||smoke-blocked.localhost^\n',
  '/ad.js': 'window.ad = 1;',
  '/file.bin': 'x'.repeat(300000),
};
const server = http.createServer((req, res) => {
  const body = PAGES[req.url.split('?')[0]];
  if (!body) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': req.url.endsWith('.txt') ? 'text/plain' : req.url.endsWith('.js') ? 'text/javascript' : req.url.endsWith('.bin') ? 'application/octet-stream' : 'text/html' });
  res.end(body);
});

(async () => {
  let browser = null;
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-smoke-'));
  fs.writeFileSync(path.join(ud, 'settings.json'), '{"idleMinutes":0}'); // nobody moves the mouse here, and Sultan would lock itself
  const downloads = path.join(ud, 'smoke-downloads');
  fs.mkdirSync(downloads);
  const syncFolder = path.join(ud, 'smoke-sync');
  fs.mkdirSync(syncFolder);
  const electron = require(path.join(ROOT, 'node_modules', 'electron'));
  const app = spawn(electron, [ROOT, '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_DOWNLOAD_DIR: downloads, SULTAN_DIALOG_PATH: syncFolder, SULTAN_FILTER_LISTS: 'http://localhost:' + PORT + '/list.txt' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  app.stdout.on('data', (d) => { log += d; });
  app.stderr.on('data', (d) => { log += d; });
  const finish = async (code) => {
    // close the app, wait for it to let go of its files, then tidy up (a leftover temp folder never fails the test)
    try { if (browser) browser.disconnect(); } catch { /* gone */ }
    const gone = new Promise((r) => app.once('exit', r));
    try { app.kill(); } catch { /* gone */ }
    await Promise.race([gone, sleep(5000)]);
    server.close();
    for (let i = 0; i < 5; i++) { try { fs.rmSync(ud, { recursive: true, force: true }); break; } catch { await sleep(1000); } }
    process.exit(code);
  };
  setTimeout(() => { console.log('FAIL  timed out\n' + log.slice(-3000)); finish(1); }, 180000);

  for (let i = 0; i < 60 && !browser; i++) { await sleep(1000); try { browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + DEBUG, defaultViewport: null }); } catch { /* not up yet */ } }
  ok(!!browser, 'Sultan starts');
  if (!browser) return finish(1);
  const getPage = async (f) => (await browser.pages()).find((p) => p.url().includes(f));
  const unlock = async (first, password = 'smoke-test-1') => {
    let l; for (let i = 0; i < 60 && !l; i++) { await sleep(250); l = await getPage('lock.html'); }
    await sleep(800);
    await l.$eval('#pw', (e, p) => { e.value = p; }, password);
    if (first) await l.$eval('#pw2', (e, p) => { e.value = p; }, password);
    try { await l.evaluate(() => document.getElementById('go').click()); } catch { /* window closes */ }
    let m; for (let i = 0; i < 120 && !m; i++) { await sleep(250); m = await getPage('index.html'); }
    await sleep(2000);
    return m;
  };

  let main = await unlock(true);
  ok(!!main, 'the lock screen sets a password and opens the browser');
  if (!main) return finish(1);
  const errors = [];
  main.on('pageerror', (e) => errors.push(e.message));

  await main.evaluate((u) => tabs[0].view.loadURL(u).catch(() => {}), 'http://localhost:' + PORT + '/page.html');
  await sleep(3000);
  const page = await main.evaluate(() => tabs[0].view.executeJavaScript('({ t: document.getElementById("t").textContent, title: document.title, result: window.result })'));
  ok(page.t === 'hello' && page.title === 'Smoke page', 'a web page loads in a tab');
  ok(page.result === 'blocked', 'the ad blocker blocks an address on the filter list (' + page.result + ')');
  const brands = await main.evaluate(() => tabs[0].view.executeJavaScript('navigator.userAgentData ? navigator.userAgentData.brands.map((b) => b.brand).join("|") : ""'));
  ok(/Google Chrome/.test(brands), 'pages see the plain-Chrome identity (' + brands + ')');
  const paused = () => main.evaluate(() => tabs[0].view.executeJavaScript('document.getElementById("v").paused'));
  const before = await paused(); await main.evaluate(() => HOTKEYS['play-pause']()); await sleep(800);
  ok(await paused() !== before, 'the video tools reach a video');
  await main.evaluate(() => newTab()); await sleep(1500);
  ok(await main.evaluate(() => tabs.length) === 2, 'a new tab opens');
  await main.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Smoke fav', url: 'https://example.com/' }); });

  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  ok(!!(await getPage('lock.html')) && !(await getPage('index.html')), 'locking closes the browser and shows the lock screen');
  // Turn the password record into one from Sultan 2.5.0 with a short password: it must open and be upgraded
  const authFile = path.join(ud, 'auth.json');
  const short = 'old-1';
  const now = JSON.parse(fs.readFileSync(authFile, 'utf8'));
  const cost = (n) => ({ N: n, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
  const seal = (kek, data) => { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', kek, iv); const d = Buffer.concat([c.update(data), c.final()]); return Buffer.concat([iv, c.getAuthTag(), d]).toString('hex'); };
  const open = (hex, kek) => { const b = Buffer.from(hex, 'hex'); const d = crypto.createDecipheriv('aes-256-gcm', kek, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };
  const key = open(now.wrap, crypto.scryptSync('smoke-test-1', Buffer.from(now.vaultSalt, 'hex'), 32, cost(now.n)));
  const salt = crypto.randomBytes(16);
  const old = { salt: salt.toString('hex'), hash: crypto.scryptSync(short, salt, 64).toString('hex'), vaultSalt: salt.toString('hex'), wrap: seal(crypto.scryptSync(short, salt, 32), key) };
  fs.writeFileSync(authFile, JSON.stringify(old));
  main = await unlock(false, short);
  ok(!!main && await main.evaluate(() => favorites.some((f) => f.title === 'Smoke fav')), 'unlocking again works, and the encrypted favorites are still there');
  const upgraded = JSON.parse(fs.readFileSync(authFile, 'utf8'));
  ok(now.n >= 1 << 17 && upgraded.n === now.n && upgraded.hash !== old.hash && upgraded.wrap !== old.wrap, 'a password record from an older Sultan opens and is upgraded');
  main.on('pageerror', (e) => errors.push(e.message));

  await main.evaluate((u) => tabs[0].view.loadURL(u).catch(() => {}), 'http://localhost:' + PORT + '/page.html'); await sleep(2000);
  await main.evaluate((u) => { tabs[0].view.executeJavaScript('location.href = ' + JSON.stringify(u)).catch(() => {}); }, 'http://localhost:' + PORT + '/file.bin');
  const saved = path.join(downloads, 'file.bin');
  for (let i = 0; i < 40 && !(fs.existsSync(saved) && fs.statSync(saved).size === 300000); i++) await sleep(250);
  ok(fs.existsSync(saved) && fs.statSync(saved).size === 300000, 'a file downloads completely');
  const pdf = await main.evaluate(async () => { const b = await tabs[0].view.printToPDF({}); return { size: b.length, head: String.fromCharCode(...b.slice(0, 5)) }; });
  ok(pdf.head === '%PDF-' && pdf.size > 1000, 'a page can be turned into a PDF');
  const dnsChoice = await main.evaluate(async () => { const a = settings.dnsProvider; await saveSetting({ dnsProvider: 'quad9' }); await saveSetting({ dnsProvider: 'nonsense' }); return [a, settings.dnsProvider]; });
  ok(dnsChoice.join() === 'cloudflare,quad9', 'the DNS provider can be chosen, and unknown ones are refused (' + dnsChoice + ')');
  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  main = await unlock(false, 'wrong-pass-1').catch(() => null);
  ok(!main && !!(await getPage('lock.html')), 'a wrong password stays locked');
  // A cost this PC can't pay stands in for full memory. It must not count towards "erase everything after 5 tries"
  const tries = () => { try { return JSON.parse(fs.readFileSync(path.join(ud, 'lockout.json'), 'utf8')).failures; } catch { return 0; } };
  const triesBefore = tries();
  fs.writeFileSync(authFile, JSON.stringify({ ...upgraded, n: 1 << 25, sum: undefined }));
  main = await unlock(false, short).catch(() => null);
  const shown = await (await getPage('lock.html')).evaluate(() => document.body.innerText);
  ok(!main && /free memory/.test(shown) && triesBefore > 0 && tries() === triesBefore, 'too little memory is reported and never counts as a wrong password');
  fs.writeFileSync(authFile, JSON.stringify(upgraded));
  main = await unlock(false, short);
  ok(!!main, 'the right password opens it again');

  // Sync: this test plays the second PC, using the same folder and code
  const sync = require('../sync');
  const started = await main.evaluate(() => window.sultan.syncStart());
  const code = (await main.evaluate(() => window.sultan.syncCode())).replace(/-/g, '');
  const ours = fs.readdirSync(syncFolder).find((n) => n.endsWith('.sultansync'));
  const file = fs.readFileSync(path.join(syncFolder, ours));
  let other = sync.open(code, file);
  ok(started.ok && code.length === 32 && !!other['b:https://example.com/'] && !file.includes('example.com'), 'sync writes an encrypted file that the code opens');
  const later = Date.now() + 1;
  other = { ...other, 'b:https://example.com/': [later, null], 'b:https://second-pc.test/': [later, { url: 'https://second-pc.test/', title: 'Second PC', folderId: '' }], 'l:["https://a.test","jo"]': [later, { origin: 'https://a.test', username: 'jo', password: 'pw', updated: later }] };
  fs.writeFileSync(path.join(syncFolder, 'sultan-other.sultansync'), sync.seal(code, other));
  await main.evaluate(() => window.sultan.vaultAdd({ title: 'This PC', url: 'https://this-pc.test/' }));
  await sleep(6000);
  const names = await main.evaluate(() => favorites.map((f) => f.title).sort().join());
  const back = sync.open(code, fs.readFileSync(path.join(syncFolder, ours)));
  ok(names === 'Second PC,This PC' && !!back['b:https://this-pc.test/'][1] && (await main.evaluate(() => window.sultan.loginsList())).length === 1, 'additions and deletions travel between two PCs (' + names + ')');
  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  main = await unlock(false, short);
  const again = await main.evaluate(async () => ({ on: (await window.sultan.syncStatus()).on, names: favorites.map((f) => f.title).sort().join() }));
  ok(again.on && again.names === names, 'sync and its changes are still there after a lock');
  const wrong = await main.evaluate(async () => { await window.sultan.syncStop(); return [(await window.sultan.syncStart()).ok, (await window.sultan.syncStart('A'.repeat(32))).ok, favorites.length]; });
  ok(wrong.join() === 'false,false,2' && !fs.existsSync(path.join(syncFolder, ours)), 'turning sync off removes this PC\'s file, and a wrong code is refused');
  ok(errors.length === 0, 'no script errors in the browser window' + (errors.length ? ': ' + errors.join(' / ') : ''));

  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
