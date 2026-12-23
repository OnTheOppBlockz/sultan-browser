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

// Disposable exact-head #201 localized progress replay.
function replayDownloadLocalization(){
  const {spawnSync}=require('child_process');
  const crypto=require('crypto');
  const evidence=path.join(ROOT,'evidence','download-localization-replay');fs.mkdirSync(evidence,{recursive:true});
  const candidates=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe'));
  const chrome=candidates.find(p=>fs.existsSync(p));if(!chrome)throw Error('No Chrome');
  const fileSha=p=>{const b=Buffer.from(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
  const expected={"downloads-ui.js":"d4dc59c3a8e83b63b2e67767a9ecb7209271f958","test/download-localization-browser.js":"eb4ebd946479f5fd04990686a81e0b8d8e76c588","test/download-localization.js":"4dcf23605d7c0aab21125563ff5d2d08a1bdc15c","test/localization-baseline-downloads-ui.js":"4b412347f66771b77a55d09ae9e8d88530f348d5","test/download-location-focus-replayed.js":"eda5bfe8aa46c9c74b8fa45415cf44ec763f722d","test/metadata-corrected-fixture.js":"1e4e2d5def7b32bc2e1eda81b29f49fe206c1f9f","test/downloads-ui.js":"96c82a97c1fc4273cc61faea5c0e32709606df21"};
  const metadata={base:'00732885e1a9a4351938aa3988ab4b5b7f7ef52d',patch:'4ce3f4eac561bc826b6266b5c6dfd2d5b151c8dd',os:os.version(),chrome,files:{},results:[]};
  const save=()=>fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(metadata,null,2));
  for(const [p,sha] of Object.entries(expected)){metadata.files[p]=fileSha(path.join(ROOT,p));if(metadata.files[p]!==sha)throw Error('Unexpected blob '+p)}save();
  const baseline=path.join(ROOT,'.localization-baseline');fs.mkdirSync(baseline);
  const skip=new Set(['node_modules','evidence','dist','docs']);
  for(const entry of fs.readdirSync(ROOT,{withFileTypes:true})){
    if(entry.name.startsWith('.')||skip.has(entry.name))continue;
    fs.cpSync(path.join(ROOT,entry.name),path.join(baseline,entry.name),{recursive:true});
  }
  fs.copyFileSync(path.join(ROOT,'test','localization-baseline-downloads-ui.js'),path.join(baseline,'downloads-ui.js'));
  if(fileSha(path.join(baseline,'downloads-ui.js'))!==expected['test/localization-baseline-downloads-ui.js'])throw Error('Baseline bytes changed');
  const commands=[
    ['runner','browser',ROOT,['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome],45000],
    ['baseline','model',baseline,['test/download-localization.js'],30000],
    ['patched','model',ROOT,['test/download-localization.js'],30000],
    ['patched','terminal-model',ROOT,['test/download-row-metadata.js'],30000],
    ['patched','regression-models',ROOT,['--test','test/download-clear-overlap.js','test/download-location-focus.js','test/download-action-focus.js','test/mini-player-labels.js','test/mini-player-hide-focus.js','test/mini-player-pre-disable-focus.js','test/downloads.js','test/print-feedback.js'],30000]
  ];
  for(let i=1;i<=3;i++)for(const [lane,dir] of [['baseline',baseline],['patched',ROOT]])commands.push([lane,'localization-'+i,dir,['test/download-localization-browser.js',chrome],120000]);
  for(const [lane,dir] of [['baseline',baseline],['patched',ROOT]])commands.push([lane,'terminal-fixture',dir,['test/metadata-corrected-fixture.js',chrome],120000]);
  for(const name of ['download-clear-overlap-browser','download-states','download-location-focus-replayed','print-options','panel-keys','lazy-panels','panel-lifetime','keyboard-panel-walk'])commands.push(['patched',name,ROOT,['test/'+name+'.js',chrome],120000]);
  commands.push(['patched','layout',ROOT,['test/media-layout.js',chrome,path.join(evidence,'patched-layout')],120000]);
  for(const [lane,name,dir,args,timeout] of commands){
    const t=Date.now();const r=spawnSync(process.execPath,args,{cwd:dir,encoding:'utf8',timeout,maxBuffer:16*1024*1024});
    const result={lane,name,status:r.status,error:r.error?.message||null,elapsedMs:Date.now()-t};
    fs.writeFileSync(path.join(evidence,lane+'-'+name+'.log'),(r.stdout||'')+'\n'+(r.stderr||'')+'\n'+JSON.stringify(result));metadata.results.push(result);save();
    console.log('DOWNLOAD_LOCALIZATION_REPLAY',JSON.stringify(result));console.log(r.stdout||'');console.log(r.stderr||'');
  }
  return metadata.results.every(r=>r.lane==='baseline'&&r.name!=='terminal-fixture'||r.status===0&&!r.error);
}
if(!process.env.SULTAN_SMOKE_EXE&&!replayDownloadLocalization())process.exit(1);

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

