// Sultan smoke test: starts the real app on this machine and checks that the basics still work.
// Used by the automatic engine updates (a new Electron/Chromium is only released if this passes).
// Run:  xvfb-run -a node test/smoke.js        (Linux)   or   node test/smoke.js   (Windows/macOS)
const { spawn } = require('child_process');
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
  '/page.html': '<!doctype html><title>Smoke page</title><p id="t">hello</p><video id="v" width="320" height="180"></video>'
    + '<script>window.result = "pending"; fetch("http://ads.smoke-blocked.localhost:' + PORT + '/ad.js", { mode: "no-cors" }).then(() => { result = "loaded"; }).catch(() => { result = "blocked"; });</script>',
  '/list.txt': '! smoke test list\n||smoke-blocked.localhost^\n',
  '/ad.js': 'window.ad = 1;',
};
// Native DownloadItem fixture. All bytes are inert and stay in the temporary profile.
const downloadPayload = Buffer.alloc(2 * 1024 * 1024, 0x61);
const smallPayload = Buffer.from('Sultan local download fixture\n');
const downloadHits = new Map();
let releaseSlow = false;
let recoverBroken = false;
let brokenConnections = 0;
const server = http.createServer((req, res) => {
  const name = req.url.split('?')[0];
  if (['/finished.txt', '/held.txt', '/broken.txt', '/guard.exe'].includes(name)) {
    downloadHits.set(name, (downloadHits.get(name) || 0) + 1);
    const slow = name === '/held.txt' && !releaseSlow;
    const broken = name === '/broken.txt' && !recoverBroken;
    const body = slow || broken || name === '/held.txt' || name === '/broken.txt' ? downloadPayload : smallPayload;
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="' + name.slice(1) + '"',
      'Content-Length': body.length,
      'Cache-Control': 'no-store'
    });
    if (broken) {
      res.write(body.subarray(0, 256 * 1024));
      const timer = setTimeout(() => { brokenConnections++; res.destroy(); }, 1000);
      res.on('close', () => clearTimeout(timer));
    } else if (slow) {
      let sent = 0;
      const timer = setInterval(() => {
        if (releaseSlow) {
          res.end(body.subarray(sent)); clearInterval(timer);
        } else if (sent < 512 * 1024) {
          res.write(body.subarray(sent, sent + 64 * 1024)); sent += 64 * 1024;
        }
      }, 100);
      res.on('close', () => clearInterval(timer));
    } else res.end(body);
    return;
  }
  const body = PAGES[req.url.split('?')[0]];
  if (!body) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': req.url.endsWith('.txt') ? 'text/plain' : req.url.endsWith('.js') ? 'text/javascript' : 'text/html' });
  res.end(body);
});

(async () => {
  let browser = null;
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-smoke-'));
  const saveDir = path.join(ud, 'native-downloads');
  fs.mkdirSync(saveDir);
  // Default release smoke is unchanged. The verification lane can also
  // launch the unpacked Windows build instead of Electron with a source path.
  const packaged = process.env.SULTAN_SMOKE_EXE;
  const electron = packaged ? path.resolve(packaged) : require(path.join(ROOT, 'node_modules', 'electron'));
  if (packaged && !fs.statSync(electron).isFile()) throw new Error('Packaged smoke executable must be a file');
  const app = spawn(electron, [...(packaged ? [] : [ROOT]), '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_DOWNLOAD_DIR: saveDir, SULTAN_FILTER_LISTS: 'http://localhost:' + PORT + '/list.txt' },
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
  // Exercise actual guest -> will-download -> native DownloadItem -> shell IPC and drawer.
  const wait = async (label, fn, ms = 20000) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      const result = await fn();
      if (result) return result;
      await sleep(100);
    }
    throw new Error('Timed out waiting for ' + label);
  };
  const entry = async (name, state, exclude = -1) => main.evaluate(
    ({ name, state, exclude }) => [...downloadsList.values()].find(d =>
      d.filename === name && (!state || d.state === state) && d.id !== exclude),
    { name, state, exclude });
  const start = name => main.evaluate(url => tabs[0].view.executeJavaScript(
    '(() => { const a = document.createElement("a"); a.href = ' + JSON.stringify(url) +
    '; document.body.append(a); a.click(); a.remove(); })()', true),
    'http://localhost:' + PORT + '/' + name);
  const action = (id, name) => main.evaluate(([id, name]) => window.sultan.downloadAction(id, name), [id, name]);
  await start('finished.txt');
  const complete = await wait('real finished download', () => entry('finished.txt', 'completed'));
  ok(fs.readFileSync(path.join(saveDir, 'finished.txt')).equals(smallPayload) && complete.total === smallPayload.length,
    'native download completes with exact bytes in isolated directory');
  await start('held.txt');
  const held = await wait('real active download', async () => {
    const d = await entry('held.txt', 'progressing');
    return d?.received > 0 && d;
  });
  ok(held.total === downloadPayload.length && held.received < held.total &&
    !held.canOpenAfter && !(await action(held.id, 'open-after')),
    'native HTTP text transfer is ineligible for automatic opening');
  await main.evaluate(() => document.getElementById('btn-downloads').click());
  await main.waitForSelector('.download-list [data-operation="clear"]', { timeout: 10000 });
  await main.evaluate(() => document.querySelector('.download-list [data-operation="clear"]').click());
  await wait('finished row removed', async () => !(await entry('finished.txt')));
  const retained = await entry('held.txt', 'progressing');
  ok(retained?.id === held.id && !(await action(complete.id, 'forget')) &&
    !(await action(held.id, 'forget')) && fs.existsSync(path.join(saveDir, 'finished.txt')),
    'Clear finished removes completed record, preserves active native item and existing file');
  const clicked = await action(held.id, 'pause');
  await wait('native pause', async () => (await entry('held.txt', 'progressing'))?.paused);
  const resumed = await action(held.id, 'resume');
  await wait('native resume', async () => (await entry('held.txt', 'progressing'))?.paused === false);
  ok(clicked && resumed, 'actual native pause and resume confirmed by progress IPC');
  const canceled = await action(held.id, 'cancel');
  const ended = await wait('native cancellation', () => entry('held.txt', 'cancelled'));
  ok(canceled && ended.id === held.id && ended.retryable && !ended.openAfter,
    'native cancellation keeps replayable record, without automatic-open consent');
  releaseSlow = true;
  const retried = await action(ended.id, 'retry');
  const newEntry = await wait('native retry completion', () => entry('held.txt', 'completed', ended.id));
  ok(retried && newEntry.id !== ended.id && downloadHits.get('/held.txt') >= 2 &&
    fs.readFileSync(path.join(saveDir, 'held.txt')).equals(downloadPayload) && !newEntry.openAfter,
    'retry re-enters native listener as a fresh transfer with exact bytes and no inherited consent');
  await start('broken.txt');
  await wait('fixture disconnects an actual HTTP transfer', () => brokenConnections > 0);
  await sleep(2500); // Electron may keep a resumable item live instead of firing done.
  const broken = await wait('interrupted or retained live transfer', () => entry('broken.txt'));
  console.log('Disconnected fixture: ' + JSON.stringify({
    state: broken.state, paused: broken.paused, received: broken.received,
    total: broken.total, retryable: broken.retryable, requests: downloadHits.get('/broken.txt'),
    closedConnections: brokenConnections
  }));
  let terminal = broken;
  if (broken.state === 'progressing') {
    ok(!(await action(broken.id, 'forget')) && !broken.openAfter && !broken.canOpenAfter,
      'disconnected but still-live native transfer cannot be forgotten or automatically opened');
    const canceledBroken = await action(broken.id, 'cancel');
    terminal = await wait('terminal result after cancel of interrupted transfer', async () => {
      const current = await entry('broken.txt');
      return current && ['cancelled','interrupted'].includes(current.state) && current;
    });
    ok(canceledBroken && terminal.retryable,
      'disconnected live item accepts cancel and retains replay URL');
  } else {
    ok(broken.state === 'interrupted' && broken.retryable && !broken.openAfter && !broken.canOpenAfter,
      'terminal native network interruption retains replay URL without auto-open');
  }
  recoverBroken = true;
  const recovered = await action(terminal.id, 'retry');
  const recoveredEntry = await wait('network-failure retry completion', () => entry('broken.txt', 'completed', terminal.id));
  ok(recovered && recoveredEntry.id !== terminal.id && fs.readFileSync(path.join(saveDir, 'broken.txt')).equals(downloadPayload),
    'native retry recovers disconnected download with exact bytes');
  await start('guard.exe');
  await wait('guard attachment reached server', () => downloadHits.get('/guard.exe'));
  await sleep(1000);
  ok(!(await entry('guard.exe')) && !fs.existsSync(path.join(saveDir, 'guard.exe')),
    'native risky extension guard blocks inert .exe-named fixture before tracking or saving');
  const location = await main.evaluate(async () => ({
    read: await window.sultan.downloadLocation('read'),
    automatic: await window.sultan.downloadLocation('automatic'),
    reset: await window.sultan.downloadLocation('reset')
  }));
  ok(location.read?.ask === true && !location.read.folder && location.automatic === null &&
    location.reset?.ask === true && !location.reset.folder,
    'native location IPC keeps Ask each time default; no automatic folder without explicit selection');
  await main.evaluate(() => document.getElementById('btn-downloads').click());

  await main.evaluate(() => newTab()); await sleep(1500);
  ok(await main.evaluate(() => tabs.length) === 2, 'a new tab opens');
  await main.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Smoke fav', url: 'https://example.com/' }); });

  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  ok(!!(await getPage('lock.html')) && !(await getPage('index.html')), 'locking closes the browser and shows the lock screen');
  main = await unlock(false);
  ok(!!main && await main.evaluate(() => favorites.some((f) => f.title === 'Smoke fav')), 'unlocking again works, and the encrypted favorites are still there');
  ok(await main.evaluate(() => downloadsList.size) === 0 &&
    ['finished.txt','held.txt','broken.txt'].every(name => fs.existsSync(path.join(saveDir, name))),
    'lock/unlock forgets the session download list without deleting saved files');
  ok(errors.length === 0, 'no script errors in the browser window' + (errors.length ? ': ' + errors.join(' / ') : ''));

  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });

