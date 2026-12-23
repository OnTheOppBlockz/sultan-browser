// Test-only Windows verification. Run the existing smoke unchanged after isolated checks.
if (!process.env.SULTAN_SMOKE_EXE) {
  const fs8 = require('node:fs');
  const path8 = require('node:path');
  const {execFileSync, spawnSync} = require('node:child_process');
  const home8 = path8.resolve(__dirname, '..');
  const evidence8 = path8.join(home8, 'evidence', 'astra8');
  fs8.mkdirSync(evidence8, {recursive:true});
  const tmp8 = fs8.mkdtempSync(path8.join(home8, '.a8-'));
  const stage8 = path8.join(tmp8, 'app');
  const main8 = '3d84eea7148c0494f55b08f701900c363b3e81f4';
  const pins8 = {
  "87": [
    "a7c9751fdc87b56aa4e8e6aa8acaa6f3917ff113",
    [
      "renderer.js",
      "styles.css",
      "test/print-accessibility.js",
      "test/visual-regression.js"
    ]
  ],
  "115": [
    "86e6727d985301998a181ef7486a4e4493137583",
    [
      "styles.css",
      "test/tab-preview-scale.js"
    ]
  ],
  "215": [
    "db1fb5a3f1026f2ff65528723c9b06be3926966c",
    [
      "start.js",
      "test/dial-actions.js"
    ]
  ],
  "217": [
    "459e6f413854c92123b3016a130ded5718177100",
    [
      "start.js",
      "test/dial-names.js"
    ]
  ],
  "221": [
    "6260a03f6da8867f640978bd9bc30f6bd0bddcb2",
    [
      "start.html",
      "test/watch-later-layout.js"
    ]
  ],
  "226": [
    "3a1d928db7a9fde42ae8b45251b9d48ffa85f264",
    [
      "renderer.js",
      "test/tab-audio-focus.js"
    ]
  ],
  "227": [
    "5500bb76eff1f98cbd7d8f5f6a7aa09b887130e6",
    [
      "styles.css",
      "test/palette-forced-colors.js"
    ]
  ],
  "228": [
    "5aa9e83c3009b393bed08bda31830b26e17f90d9",
    [
      "test/history-keyboard.js"
    ]
  ],
  "229": [
    "5a54e355194bd454a167b9717fefd3f5d08286c3",
    [
      "start.html",
      "test/start-tile-zoom.js"
    ]
  ],
  "230": [
    "4d7679723d24e90d05e672d5edb5978e29fe0957",
    [
      "styles.css",
      "test/download-progress-contrast.js"
    ]
  ]
};
  const chrome8 = [process.env.CHROME_PATH, ...['ProgramFiles','ProgramFiles(x86)','LOCALAPPDATA'].map(k =>
    path8.join(process.env[k] || '', 'Google','Chrome','Application','chrome.exe'))].find(f => f && fs8.existsSync(f));
  const git8 = (...args) => execFileSync('git', args, {cwd:home8,timeout:120000,maxBuffer:64000000});
  const results8 = [];
  function run8(name, args, expected) {
    const r = spawnSync(process.execPath,args,{cwd:stage8,encoding:'utf8',timeout:360000,maxBuffer:10000000,
      env:{...process.env,ASTRA8_EVIDENCE:evidence8}});
    const log = r.stdout + '\n' + r.stderr + '\n' + (r.error || '');
    fs8.writeFileSync(path8.join(evidence8,name+'.log'),log);
    const ok = r.status === 0 && (!expected || expected.test(log));
    results8.push({name,ok,status:r.status});
    fs8.writeFileSync(path8.join(evidence8,'runs.json'),JSON.stringify({main8,pins8,results8},null,2));
    console.log('ASTRA8',name,ok?'PASS':'FAIL',log.trim().slice(ok?-150:-1100));
  }
  try {
    if (!chrome8) throw Error('Installed Windows Chrome unavailable');
    fs8.mkdirSync(stage8);
    const commits = [main8,...Object.values(pins8).map(([sha])=>sha)];
    git8('fetch','--no-tags','--depth=1','origin',...commits);
    for(const sha of commits) if(git8('rev-parse',sha+'^{commit}').toString().trim()!==sha) throw Error('Wrong pin');
    const archive = path8.join(tmp8,'main.tar');
    git8('-c','core.autocrlf=false','archive','--format=tar','-o',archive,main8);
    execFileSync('tar',['-xf',archive,'-C',stage8]);
    run8('version',['-e', "const p=require('puppeteer-core');(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});console.log(await b.version());await b.close()})()",chrome8],/Chrome\/159\./);
    run8('main-print',['test/print-options.js',chrome8,'--all-languages']);
    const blob = (sha,file) => git8('cat-file','blob',sha+':'+file);
    // git archive can convert line endings on Windows. Use raw Git bytes
    // for the first version of each product file, as for both merge inputs.
    const expected = {
      'renderer.js':'5fa65ef18e115e6ebc5f78bf0d0d8a98623259ec',
      'styles.css':'3a1afc8dc3bf7c6e835e6e363c58b57978de1fe7',
      'start.js':'a54269322eac6e55f86996ad95d3cf4df28bca97',
      'start.html':'47cb32c29f8f055e1b39f7fec9a94a2d322866de'
    };
    for(const file of Object.keys(expected)) fs8.writeFileSync(path8.join(stage8,file),blob(main8,file));
    for(const [number,[sha,files]] of Object.entries(pins8)) {
      for(const file of files) {
        const dest = path8.join(stage8,file);
        const data = blob(sha,file);
        if(file.startsWith('test/')) { fs8.writeFileSync(dest,data); continue; }
        const original = path8.join(tmp8,'base.txt'), change = path8.join(tmp8,'change.txt');
        fs8.writeFileSync(original,blob(main8,file));
        fs8.writeFileSync(change,data);
        git8('merge-file',dest,original,change);
        console.log('ASTRA8 staged',number,file,git8('hash-object',dest).toString().trim());
      }
    }
    for(const [file,pin] of Object.entries(expected)) {
      const actual = git8('hash-object','--no-filters',path8.join(stage8,file)).toString().trim();
      if(actual!==pin) throw Error(file+' differs from reviewed combination: '+actual);
    }
    // Keep the catalogue compiler's original LF-delimited inputs on Windows.
    for(const file of git8('ls-tree','-r','--name-only','-z',main8,'i18n-src').toString().split('\0').filter(Boolean)) {
      if(/^i18n-src\/[A-Za-z0-9-]+\.txt$/.test(file)) fs8.writeFileSync(path8.join(stage8,file),blob(main8,file));
    }
    run8('translations',['tools/i18n-build.js']);
    if(!results8.at(-1).ok) throw Error('Cannot verify languages with failed catalogue build');
    for(const test of ['tab-preview-scale','print-accessibility','dial-actions','dial-names','watch-later-layout','start-tile-zoom','palette-forced-colors','download-progress-contrast','history-keyboard','settings-layout','find','bookmarks-ui']) {
      run8(test,['test/'+test+'.js',chrome8,'--all-languages']);
    }
    run8('print-pixels',['-e', "const p=require('puppeteer-core'),fs=require('fs'),path=require('path');\nconst {capturePrintViews}=require('./test/print-accessibility'),{setup,settle}=require('./test/visual-regression');\n(async()=>{const browser=await p.launch({executablePath:process.argv[1],pipe:true,args:['--disable-partial-raster']});let pairs=0;const mismatches=[];\ntry{for(const lang of ['en-US','de','ar'])for(const width of [860,1280])for(const pass of [1,2]){\nawait capturePrintViews(browser,lang,{width,height:width===860?520:800},async(page,label)=>{\nawait settle(page);const name=lang+'-'+width+'-'+label;\nconst target=n=>path.join(process.env.ASTRA8_EVIDENCE,name+'-'+n+'.png');\nconst image=Buffer.from(await page.screenshot());fs.writeFileSync(target(pass),image);\nif(pass===2){pairs++;if(!image.equals(fs.readFileSync(target(1))))mismatches.push(name);}\n},setup);\n}}finally{await browser.close()}\nconsole.log({pairs,mismatches});if(pairs!==36||mismatches.length)process.exitCode=1;})();", chrome8]);
    if(results8.some(x=>!x.ok)) throw Error('One or more Astra 8 checks failed. See evidence/astra8.');
  } finally { fs8.rmSync(tmp8,{recursive:true,force:true}); }
}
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

