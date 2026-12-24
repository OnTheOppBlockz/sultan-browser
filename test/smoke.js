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


 // Verification-only focused #134 replay. Preserve all targets and flags separately, even on red.
function raster134Replay(){
 const {spawnSync}=require('child_process'),crypto=require('crypto');
 const evidence=path.join(ROOT,'evidence','raster134');fs.mkdirSync(evidence,{recursive:true});
 const chrome=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe')).find(p=>fs.existsSync(p));if(!chrome)throw Error('Missing Chrome');
 const hash=p=>{const b=Buffer.from(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
 const expected={"test/site-raster-diagnostics.js":"4918db7dfe9563baff5735e11fa15a59c3aeaf65","test/site-raster-diagnostics-check.js":"a7a493310ea00f39c36cc0f16b9243dc74e33acb","test/visual-matrix.js":"772c3ed5dc8cc06bd78d3d6df2bad71fc2e51f2b","test/visual-regression.js":"a44f1719b58ff42af4510fe0532e23d70985294a","styles.css":"e138e69ee6d2b71562e3319a6f88ed37d8ce0f82","test/print-accessibility.js":"99d7924c297359dc9ac905d2fbca35701498f42d","test/feature-views.js":"5b76de2e0e92a729856235356cd35834cf37334d","renderer.js":"a7994c256ad4d1e897cb5c956dd1f202bb903e5d","page-export.js":"20bd8c79390b9e3f3f95eb56e2ec50ddf372272d"};
 for(const [name,sha] of Object.entries(expected))if(hash(path.join(ROOT,name))!==sha)throw Error('Blob mismatch '+name);
 const meta={product:'3ee30493b3ff77abeeb447686d656f85d4493ec1',port:'5de013ad3afb2200e5994018681743d4c9f73e3c',owner:'1aa1dfaddcbfd67c505ccae10620b829b0d9630f',chrome,os:os.version(),expected,results:[]};
 const unit=spawnSync(process.execPath,['--test','--test-reporter=tap','test/site-raster-diagnostics-check.js'],{cwd:ROOT,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});console.log(unit.stdout||'');console.log(unit.stderr||'');meta.unit={status:unit.status,pass:unit.status===0&&!unit.error&&(unit.stdout||'').includes('# pass 8')};fs.writeFileSync(path.join(evidence,'unit.log'),(unit.stdout||'')+'\n'+(unit.stderr||''));
 for(const config of ['default','partial-raster-disabled'])for(const target of ['he-site-dark','he-print-web-dark','de-print-web-dark']){
  const name=config+'-'+target,output=path.join(evidence,name),args=['test/site-raster-diagnostics.js',chrome,output,'--target='+target];if(config!=='default')args.push('--disable-partial-raster');
  const start=Date.now(),r=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout:240000,maxBuffer:16*1024*1024});
  let diag=null;try{diag=JSON.parse(fs.readFileSync(path.join(output,'diagnostics.json'),'utf8'))}catch{}
  const comparisons=diag?.comparisons||[],captures=diag?.captures||[],errors=diag?.errors||[];const pass=r.status===0&&!r.error&&diag?.ok===true&&captures.length===12&&comparisons.length===17&&comparisons.every(c=>c.status==='match')&&!errors.length;
  const row={name,target,config,pass,status:r.status,error:r.error?.message||null,browser:diag?.browser,captures:captures.length,comparisons:comparisons.length,matches:comparisons.filter(c=>c.status==='match').length,nonmatches:comparisons.filter(c=>c.status!=='match'),errors,elapsedMs:Date.now()-start};
  meta.results.push(row);fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(meta,null,2));fs.writeFileSync(path.join(evidence,name+'.log'),(r.stdout||'')+'\n'+(r.stderr||'')+'\n'+JSON.stringify(row));console.log('RASTER134_RESULT',JSON.stringify(row));console.log(r.stdout||'');console.log(r.stderr||'');
 }
 return meta.unit.pass&&meta.results.length===6&&meta.results.every(x=>x.pass);
}
if(!process.env.SULTAN_SMOKE_EXE&&!raster134Replay())process.exit(1);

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

