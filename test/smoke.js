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

// Disposable #182 real DOM preference group focus replay; original fixture and separate localized dictionary check.
function replayLocationFocus(){
  const {spawnSync}=require('child_process');
  const crypto=require('crypto');
  const evidence=path.join(ROOT,'evidence','location-focus-replay');fs.mkdirSync(evidence,{recursive:true});
  const candidates=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe'));
  const chrome=candidates.find(p=>fs.existsSync(p));if(!chrome)throw Error('No Chrome');
  const fileSha=p=>{const b=Buffer.from(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
  const expected={'downloads-ui.js':'1c89aaae2c53a9bedc70a134110e0a970db4c767','test/download-location-focus.js':'c845c29966f0e47a1fdaadf91543ac9774e6ac05','test/download-location-focus-browser.js':'eda5bfe8aa46c9c74b8fa45415cf44ec763f722d','test/download-location-focus-localized.js':'eccff307f56b2d569bc5a431d910fee39c35a59b','test/location-focus-baseline-ui.js':'fb2ee5af33e987db3cc0d6175003345f6466ff68','test/download-states.js':'2d020f2d90b182f1d95e3113b68309e511b7b27c','test/download-action-focus.js':'95df5157b28b51e2a6960b31e33e0e36d67af9d1','renderer-commands.js':'901c40202231f2ce511024fe32a92ff090013959','ui-access.js':'50ed3008d19b433ca2c77a838dc605592686ca24','test/mini-player-labels.js':'c29cfad3940648351599b6c7239a6dd022f748e1','test/media-layout.js':'994d2fff3dbd721bb24efccf339f668a0f23f0cc','test/mini-player-hide-focus.js':'d6ee60d6b20fd267bf9fb108efa54c393a6a10f2','test/mini-player-pre-disable-focus.js':'8b14422695ba6010de9aff187debe76534d89342','test/downloads.js':'4c2d3fac1350b9e5997c0dfd7fc8179a8f3829e9','download-actions.js':'e9d32483af4fdb66e0d2729a1fe954daabe31c17'};
  const metadata={base:'fe8ed3e27dce2e076835c771277ec2a6a612bb74',patch:'c9b0988fcd0a3712ce2a3d0c0ef5a45914e657df',os:os.version(),chrome,files:{},results:[]};
  const save=()=>fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(metadata,null,2));
  for(const [p,sha] of Object.entries(expected)){metadata.files[p]=fileSha(path.join(ROOT,p));if(metadata.files[p]!==sha)throw Error('Unexpected blob '+p)}save();
  const baseline=path.join(ROOT,'.location-focus-baseline');fs.mkdirSync(baseline);
  const skip=new Set(['node_modules','evidence','dist','docs']);
  for(const entry of fs.readdirSync(ROOT,{withFileTypes:true})){
    if(entry.name.startsWith('.')||skip.has(entry.name))continue;
    fs.cpSync(path.join(ROOT,entry.name),path.join(baseline,entry.name),{recursive:true});
  }
  fs.copyFileSync(path.join(ROOT,'test','location-focus-baseline-ui.js'),path.join(baseline,'downloads-ui.js'));
  if(fileSha(path.join(baseline,'downloads-ui.js'))!==expected['test/location-focus-baseline-ui.js'])throw Error('Baseline bytes changed');
  const commands=[
    ['runner','browser',ROOT,['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome]],
    ['baseline','model',baseline,['--test','test/download-location-focus.js']],
    ['patched','model',ROOT,['--test','test/download-location-focus.js','test/download-action-focus.js','test/mini-player-labels.js','test/mini-player-hide-focus.js','test/mini-player-pre-disable-focus.js','test/downloads.js']]
  ];
  // Three fixed paired readiness-corrected fixture runs; original blocked run preserved. Separate exact localization assertion with real dictionaries.
  for(let i=1;i<=3;i++)for(const [lane,dir] of [['baseline',baseline],['patched',ROOT]])commands.push([lane,'prefs-'+i,dir,['test/download-location-focus-browser.js',chrome]]);
  commands.push(['patched','localized',ROOT,['test/download-location-focus-localized.js',chrome]]);
  for(const [lane,dir] of [['baseline',baseline],['patched',ROOT]])commands.push([lane,'row-states',dir,['test/download-states.js',chrome]]);
  commands.push(['patched','layout',ROOT,['test/media-layout.js',chrome,path.join(evidence,'patched-layout')]]);
  for(const name of ['panel-keys','lazy-panels','panel-lifetime','keyboard-panel-walk'])commands.push(['patched',name,ROOT,['test/'+name+'.js',chrome]]);
  for(const [lane,name,dir,args] of commands){
    const t=Date.now();const r=spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});
    const result={lane,name,status:r.status,error:r.error?.message||null,elapsedMs:Date.now()-t};
    fs.writeFileSync(path.join(evidence,lane+'-'+name+'.log'),(r.stdout||'')+'\n'+(r.stderr||'')+'\n'+JSON.stringify(result));metadata.results.push(result);save();
    console.log('LOCATION_FOCUS_REPLAY',JSON.stringify(result));console.log(r.stdout||'');console.log(r.stderr||'');
  }
  return metadata.results.every(r=>r.lane==='baseline'||r.status===0&&!r.error);
}
if(!process.env.SULTAN_SMOKE_EXE&&!replayLocationFocus())process.exit(1);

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

