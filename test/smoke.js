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
const server = http.createServer((req, res) => {
  const body = PAGES[req.url.split('?')[0]];
  if (!body) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': req.url.endsWith('.txt') ? 'text/plain' : req.url.endsWith('.js') ? 'text/javascript' : 'text/html' });
  res.end(body);
});

// Disposable #134 replay. The existing Windows workflow uploads evidence/
// on success OR failure; execute every strict command once and preserve all
// raw PNG, report, and stdout files, including red/incomplete diagnostics.
function replayRaster() {
  const { spawnSync } = require('child_process');
  const root = path.join(ROOT,'evidence','raster-replay');
  fs.mkdirSync(root); // refuse to overwrite a previous evidence directory
  const baseDirs=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean);
  const candidates=[
    ...baseDirs.map(p=>path.join(p,'Google','Chrome','Application','chrome.exe')),
    ...baseDirs.map(p=>path.join(p,'Chromium','Application','chrome.exe')),
    ...baseDirs.map(p=>path.join(p,'Microsoft','Edge','Application','msedge.exe'))
  ];
  const chrome=candidates.find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
  const metadata={
    candidate:'94703652c93f6522e47c5f00aff2d94545343dcc',
    diagnosticHead:'1aa1dfaddcbfd67c505ccae10620b829b0d9630f',
    diagnosticBlobs:{
      'test/site-raster-diagnostics.js':'4918db7dfe9563baff5735e11fa15a59c3aeaf65',
      'test/site-raster-diagnostics-check.js':'a7a493310ea00f39c36cc0f16b9243dc74e33acb',
      'test/visual-regression.js':'a44f1719b58ff42af4510fe0532e23d70985294a',
      'test/visual-matrix.js':'772c3ed5dc8cc06bd78d3d6df2bad71fc2e51f2b',
      'test/print-accessibility.js':'3c02b9128ec776d7d11449f140b19f52e0859ef7'
    },
    host:{platform:process.platform,arch:process.arch,release:os.release(),version:os.version(),node:process.version},
    chrome:chrome||null, browserSearchPaths:candidates,
    fonts:process.env.WINDIR&&fs.existsSync(path.join(process.env.WINDIR,'Fonts'))?fs.readdirSync(path.join(process.env.WINDIR,'Fonts')).sort():[],
    configs:[], results:[]
  };
  const save=()=>fs.writeFileSync(path.join(root,'summary.json'),JSON.stringify(metadata,null,2));
  save();
  if(!chrome)throw Error('No installed Chrome/Chromium/Edge executable on the runner; diagnostics blocked');
  // Do not change any diagnostic flags, thresholds, or view code.
  const commands=[
    ['mock-contract',['--test','test/site-raster-diagnostics-check.js']],
    ['site-default',['test/site-raster-diagnostics.js',chrome,path.join(root,'site-default')]],
    ['site-partial-off',['test/site-raster-diagnostics.js',chrome,path.join(root,'site-partial-off'),'--disable-partial-raster']],
    ['he-print-default',['test/site-raster-diagnostics.js',chrome,path.join(root,'he-print-default'),'--target=he-print-web-dark']],
    ['he-print-partial-off',['test/site-raster-diagnostics.js',chrome,path.join(root,'he-print-partial-off'),'--target=he-print-web-dark','--disable-partial-raster']],
    ['de-print-default',['test/site-raster-diagnostics.js',chrome,path.join(root,'de-print-default'),'--target=de-print-web-dark']],
    ['de-print-partial-off',['test/site-raster-diagnostics.js',chrome,path.join(root,'de-print-partial-off'),'--target=de-print-web-dark','--disable-partial-raster']]
  ];
  metadata.configs=commands.map(([name,args])=>({name,args})); save();
  for(const [name,args] of commands){
    const started=Date.now();
    const run=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout:150000,maxBuffer:16*1024*1024});
    fs.writeFileSync(path.join(root,name+'.log'),(run.stdout||'')+'\n'+(run.stderr||'')+'\n'+(run.error?.message||''));
    const record={name,status:run.status,signal:run.signal,error:run.error?.message||null,durationMs:Date.now()-started};
    if(name!=='mock-contract'){
      const report=path.join(root,name,'diagnostics.json');
      if(fs.existsSync(report)){
        const d=JSON.parse(fs.readFileSync(report,'utf8'));
        Object.assign(record,{browser:d.browser,target:d.target,chromiumArgs:d.chromiumArgs,ok:d.ok,captures:d.captures.length,comparisons:d.comparisons.length,errors:d.errors,
          differences:d.comparisons.filter(c=>c.status!=='match')});
        // Validate recorded state without reclassifying original pixels.
        record.complete=d.captures.length===12&&d.comparisons.length===17&&d.errors.length===0;
      }else record.complete=false;
    }
    metadata.results.push(record);save();
    console.log('RASTER REPLAY '+JSON.stringify(record));
  }
  const pass=metadata.results.every(r=>r.status===0&&(r.name==='mock-contract'||r.ok===true&&r.complete===true));
  console.log('RASTER REPLAY strict result: '+(pass?'PASS':'RED or BLOCKED')+'; all original capture evidence retained in '+root);
  return pass;
}
if(!process.env.SULTAN_SMOKE_EXE && !replayRaster())process.exit(1);

(async () => {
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

