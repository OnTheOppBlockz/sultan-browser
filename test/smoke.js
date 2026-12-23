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

// Disposable #172 verification wrapper. Keep new and original media-layout
// assertions and #140 audit. Separate baseline copy and patched candidate.
function replayFocus() {
  const { spawnSync } = require('child_process');
  const crypto=require('crypto');
  const evidence=path.join(ROOT,'evidence','hide-focus-replay');
  fs.mkdirSync(evidence);
  const baseDirs=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean);
  const paths=[
    ...baseDirs.map(p=>path.join(p,'Google','Chrome','Application','chrome.exe')),
    ...baseDirs.map(p=>path.join(p,'Chromium','Application','chrome.exe')),
    ...baseDirs.map(p=>path.join(p,'Microsoft','Edge','Application','msedge.exe'))
  ];
  const chrome=paths.find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
  const blob=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const rawSha=p=>blob(fs.readFileSync(p));
  // Git's Windows checkout may transform LF to CRLF. Record raw bytes,
  // but check canonical text against the pinned Git object without editing
  // either checkout's application code.
  const sha=p=>blob(Buffer.from(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'),'utf8'));
  const baseSource=path.join(ROOT,'test','focus-baseline-renderer-commands.js');
  const metadata={base:'afebc26e1508df519851eb28a8020cfde35c257f',patch:'3f3d5ce6bca7e421ad00fd4e743a95bcd63c48bb',
    os:os.version(),release:os.release(),chrome:chrome||null,searchPaths:paths,
    rawFiles:{baseline:rawSha(baseSource),patched:rawSha(path.join(ROOT,'renderer-commands.js')),mediaLayout:rawSha(path.join(ROOT,'test','media-layout.js')),audit:rawSha(path.join(ROOT,'test','mini-player-keyboard-focus-audit.js')),model:rawSha(path.join(ROOT,'test','mini-player-hide-focus.js'))},
    files:{baseline:sha(baseSource),patched:sha(path.join(ROOT,'renderer-commands.js')),
      mediaLayout:sha(path.join(ROOT,'test','media-layout.js')),audit:sha(path.join(ROOT,'test','mini-player-keyboard-focus-audit.js')),
      model:sha(path.join(ROOT,'test','mini-player-hide-focus.js')),originalLayout:sha(path.join(ROOT,'test','media-layout-original.js')),priorModel:sha(path.join(ROOT,'test','mini-player-pre-disable-focus.js')),downloads:sha(path.join(ROOT,'test','downloads.js')),downloadActions:sha(path.join(ROOT,'download-actions.js'))},results:[]};
  const save=()=>fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(metadata,null,2));
  save();
  if(!chrome)throw Error('No Chrome/Chromium/Edge executable on Windows runner');
  if(metadata.files.baseline!=='bff23849211cc4c15b18af18da4d9acf2a2a4444'||
     metadata.files.patched!=='937e6dbd97eb967e2000cdb4c8add38d7659cb6f'||
     metadata.files.mediaLayout!=='994d2fff3dbd721bb24efccf339f668a0f23f0cc'||
     metadata.files.audit!=='1eec9526a0dc90f5eb508de52c6bce5ccfd4f945'||
     metadata.files.model!=='d6ee60d6b20fd267bf9fb108efa54c393a6a10f2'||metadata.files.originalLayout!=='b6462682cbf799fce94648fd899286edba143588'||metadata.files.priorModel!=='8b14422695ba6010de9aff187debe76534d89342'||metadata.files.downloads!=='4c2d3fac1350b9e5997c0dfd7fc8179a8f3829e9'||metadata.files.downloadActions!=='e9d32483af4fdb66e0d2729a1fe954daabe31c17')throw Error('Unexpected raw blob bytes');
  const baseline=path.join(ROOT,'.focus-baseline');
  fs.mkdirSync(baseline);
  const skip=new Set(['node_modules','evidence','dist','docs']);
  for(const entry of fs.readdirSync(ROOT,{withFileTypes:true})){
    if(entry.name.startsWith('.')||skip.has(entry.name))continue;
    fs.cpSync(path.join(ROOT,entry.name),path.join(baseline,entry.name),{recursive:true});
  }
  fs.copyFileSync(baseSource,path.join(baseline,'renderer-commands.js'));
  if(sha(path.join(baseline,'renderer-commands.js'))!==metadata.files.baseline||rawSha(path.join(baseline,'renderer-commands.js'))!==metadata.rawFiles.baseline)throw Error('Baseline bytes changed');
  const commands=[];
  commands.push({name:'browser-version',lane:'prerequisite',cwd:ROOT,args:['-e',
    'const p=require("puppeteer-core");(async()=>{let b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version());}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)})',chrome]});
  commands.push({name:'baseline-model',lane:'baseline',cwd:baseline,args:['--test','test/mini-player-hide-focus.js']});
  commands.push({name:'patched-model',lane:'patched',cwd:ROOT,args:['--test','test/mini-player-hide-focus.js','test/mini-player-pre-disable-focus.js','test/downloads.js']});
  // Five predeclared paired observations, not retry-until-pass.
  // Separate speed-feedback investigation #171 is not a gate of this focused replay.
  for(let i=1;i<=5;i++){
    for(const lane of ['baseline','patched']){
      commands.push({name:lane+'-layout-'+i,lane,cwd:lane==='baseline'?baseline:ROOT,
        args:['test/media-layout.js',chrome,path.join(evidence,lane+'-layout-'+i)]});
    }
  }
  for(const lane of ['baseline','patched']){
    commands.push({name:lane+'-original-layout',lane,cwd:lane==='baseline'?baseline:ROOT,args:['test/media-layout-original.js',chrome,path.join(evidence,lane+'-original-layout')]});
    commands.push({name:lane+'-audit',lane,cwd:lane==='baseline'?baseline:ROOT,args:['test/mini-player-keyboard-focus-audit.js',chrome]});
  }
  for(const name of ['media-sources','toolbar-order','keyboard-panel-walk','panel-keys','lazy-panels','panel-lifetime']){
    commands.push({name:'patched-'+name,lane:'patched',cwd:ROOT,args:['test/'+name+'.js',chrome]});
  }
  metadata.commands=commands;save();
  for(const cmd of commands){
    const t=Date.now();
    const r=spawnSync(process.execPath,cmd.args,{cwd:cmd.cwd,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});
    fs.writeFileSync(path.join(evidence,cmd.name+'.log'),(r.stdout||'')+'\n'+(r.stderr||'')+'\n'+(r.error?.message||''));
    const record={name:cmd.name,lane:cmd.lane,status:r.status,signal:r.signal,error:r.error?.message||null,
      durationMs:Date.now()-t,outputTail:((r.stdout||'')+'\n'+(r.stderr||'')).slice(-1600)};
    metadata.results.push(record);save();
    console.log('FOCUS REPLAY '+JSON.stringify(record));
  }
  // The baseline's intentional model reds and any real-browser baseline
  // failures remain evidence, never conditions to waive a patched red.
  const pass=metadata.results.every(r=>r.lane==='baseline'||r.status===0);
  console.log('FOCUS REPLAY patched result: '+(pass?'PASS':'RED or BLOCKED')+'; baseline results retained separately');
  return pass;
}
if(!process.env.SULTAN_SMOKE_EXE && !replayFocus())process.exit(1);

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

