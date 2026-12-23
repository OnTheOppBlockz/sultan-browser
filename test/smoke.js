// Sultan smoke test: starts the real app on this machine and checks that the basics still work.
// Used by the automatic engine updates (a new Electron/Chromium is only released if this passes).
// Run:  xvfb-run -a node test/smoke.js        (Linux)   or   node test/smoke.js   (Windows/macOS)
const { spawn, execFileSync } = require('child_process');
const snapshotNativeSmoke = require('./snapshot-native-smoke');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const PORT = 8790;
const DEBUG = 9340;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, m) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + m); if (!c) failures++; };

// A tiny local web site: a page with a video and a link, and a filter list that blocks one address
const PAGES = {
  '/snapshot.html': '<!doctype html><title>Snapshot fixture</title><style>body{margin:0;height:4200px;background:linear-gradient(#294c6f,#86b969)}</style><p>Local native capture fixture</p>',
  '/page.html': '<!doctype html><title>Smoke page</title><p id="t">hello</p><video id="v" width="320" height="180"></video>'
    + '<script>window.result = "pending"; fetch("http://ads.smoke-blocked.localhost:' + PORT + '/ad.js", { mode: "no-cors" }).then(() => { result = "loaded"; }).catch(() => { result = "blocked"; });</script>',
  '/list.txt': '! smoke test list\n||smoke-blocked.localhost^\n',
  '/ad.js': 'window.ad = 1;',
};
const server = http.createServer((req, res) => {
  const body = PAGES[req.url.split('?')[0]];
  if (!body) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': req.url.endsWith('.txt') ? 'text/plain' : req.url.endsWith('.js') ? 'text/javascript' : 'text/html' });
  res.end(body);
});

(async () => {
  // Verification branch only: build translations and run the exact model regressions before launching the app.
  const localeScratch = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-locale-check-'));
  try {
    fs.mkdirSync(path.join(localeScratch, 'tools'));
    fs.mkdirSync(path.join(localeScratch, 'i18n-src'));
    fs.copyFileSync(path.join(ROOT, 'tools', 'i18n-build.js'), path.join(localeScratch, 'tools', 'i18n-build.js'));
    fs.copyFileSync(path.join(ROOT, 'i18n-core.js'), path.join(localeScratch, 'i18n-core.js'));
    // Windows checkout can give text files CRLF; the existing builder requires LF.
    // Normalize only the disposable copies, never the tracked locale sources.
    for (const file of fs.readdirSync(path.join(ROOT, 'i18n-src')).filter(name => name.endsWith('.txt'))) {
      const text = fs.readFileSync(path.join(ROOT, 'i18n-src', file), 'utf8');
      fs.writeFileSync(path.join(localeScratch, 'i18n-src', file), text.replace(/\r\n/g, '\n'));
    }
    execFileSync(process.execPath, ['tools/i18n-build.js'], { cwd: localeScratch, stdio: 'inherit' });
    const codes = require(path.join(ROOT, 'i18n-core.js')).CODES.filter(code => code !== 'en-US');
    for (const code of codes) {
      const file = code + '.json';
      const actual = JSON.parse(fs.readFileSync(path.join(localeScratch, 'i18n', file), 'utf8'));
      const expected = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', file), 'utf8'));
      require('assert').deepStrictEqual(actual, expected, code + ' generated dictionary differs');
    }
    console.log('PASS  all ' + codes.length + ' generated dictionaries match checked-in translations (plus en-US source)');
  } finally { fs.rmSync(localeScratch, { recursive: true, force: true }); }
  execFileSync(process.execPath, ['--test', 'test/capture-geometry-contract.js', 'test/snapshot-pointer-ownership.js', 'test/snapshot-capture-order.js', 'test/snapshot-save-contract.js', 'test/snapshot-export-guard.js', 'test/snapshot-capture-retry.js', 'test/snapshot-keyboard-crop.js'], { cwd: ROOT, stdio: 'inherit' });
  const backendProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-save-backend-profile-'));
  try { execFileSync(require(path.join(ROOT, 'node_modules', 'electron')), [path.join(ROOT, 'test/snapshot-save-electron.js'), '--user-data-dir=' + backendProfile, '--disable-gpu'], { cwd: ROOT, stdio: 'inherit', timeout: 30000 }); }
  finally { fs.rmSync(backendProfile, { recursive:true, force:true }); }
  let browser = null;
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-smoke-'));
  // Default release smoke is unchanged. The verification lane can also
  // launch the unpacked Windows build instead of Electron with a source path.
  const packaged = process.env.SULTAN_SMOKE_EXE;
  const electron = packaged ? path.resolve(packaged) : require(path.join(ROOT, 'node_modules', 'electron'));
  if (packaged && !fs.statSync(electron).isFile()) throw new Error('Packaged smoke executable must be a file');
  const app = spawn(electron, [...(packaged ? [] : [ROOT]), '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FILTER_LISTS: 'http://localhost:' + PORT + '/list.txt' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  console.log('Smoke target: ' + (packaged ? 'packaged app' : 'source app') + ' on ' + process.platform);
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
  const unlock = async (first) => {
    let l; for (let i = 0; i < 60 && !l; i++) { await sleep(250); l = await getPage('lock.html'); }
    await sleep(800);
    await l.$eval('#pw', (e) => { e.value = 'smoke-test-1'; });
    if (first) await l.$eval('#pw2', (e) => { e.value = 'smoke-test-1'; });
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
  await main.evaluate(() => HOTKEYS.faster()); await sleep(800);
  ok(await main.evaluate(() => tabs[0].view.executeJavaScript('document.getElementById("v").playbackRate')) > 1, 'the video tools reach a video');
  try { await snapshotNativeSmoke(main, 'http://localhost:' + PORT + '/snapshot.html'); }
  catch (error) { console.error('FAIL  snapshot native smoke', error.stack || error); return finish(1); }
  await main.evaluate(() => newTab()); await sleep(1500);
  ok(await main.evaluate(() => tabs.length) === 2, 'a new tab opens');
  await main.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Smoke fav', url: 'https://example.com/' }); });

  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  ok(!!(await getPage('lock.html')) && !(await getPage('index.html')), 'locking closes the browser and shows the lock screen');
  main = await unlock(false);
  ok(!!main && await main.evaluate(() => favorites.some((f) => f.title === 'Smoke fav')), 'unlocking again works, and the encrypted favorites are still there');
  ok(errors.length === 0, 'no script errors in the browser window' + (errors.length ? ': ' + errors.join(' / ') : ''));

  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });

