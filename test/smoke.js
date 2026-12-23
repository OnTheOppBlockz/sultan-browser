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

// Disposable Astra 6 exact-candidate replay; existing packaged smoke is unchanged.
function replayP3() {
  const {spawnSync}=require('child_process');
  const crypto=require('crypto');
  const evidence=path.join(ROOT,'evidence','p3-exact-replay');
  fs.mkdirSync(evidence,{recursive:true});
  const candidates=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)
    .flatMap(p=>[path.join(p,'Google','Chrome','Application','chrome.exe'),path.join(p,'Chromium','Application','chrome.exe'),path.join(p,'Microsoft','Edge','Application','msedge.exe')]);
  const chrome=candidates.find(p=>fs.existsSync(p));
  const exact=path.join(ROOT,'.p3-exact-replay');
  const summary={productionHead:'ef9d1124431cb09a1a4e1924f024ea7927b19f79',chrome:chrome||null,platform:process.platform,rows:[]};
  const save=()=>fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(summary,null,2));
  function run(name,cmd,args,cwd=exact) {
    const start=Date.now();
    const r=spawnSync(cmd,args,{cwd,encoding:'utf8',timeout:180000,maxBuffer:16*1024*1024});
    fs.writeFileSync(path.join(evidence,name+'.log'),(r.stdout||'')+'\n'+(r.stderr||'')+'\n'+(r.error?.message||''));
    const row={name,status:r.status,signal:r.signal,error:r.error?.message||null,elapsedMs:Date.now()-start};
    summary.rows.push(row);save();console.log('P3 REPLAY '+JSON.stringify(row));if(r.status!==0)console.log((r.stdout||'')+'\n'+(r.stderr||''));return r.status===0&&!r.error;
  }
  save();
  fs.mkdirSync(exact);
  // Materialize object bytes from HEAD directly: the shallow runner does
  // not have its parent and git archive can honor Windows text conversion.
  // GitHub compare proves the only difference from production is this harness.
  const list=spawnSync('git',['ls-tree','-r','-z','HEAD'],{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024});
  if(list.status!==0)throw Error('ls-tree failed '+list.stderr);
  const files=list.stdout.split('\0').filter(Boolean).map(line=>{
    const m=/^(\d+) blob ([0-9a-f]{40})\t(.+)$/.exec(line);
    if(!m||m[1]==='120000')throw Error('Unsupported tracked entry '+line);
    return {sha:m[2],name:m[3]};
  });
  const result=spawnSync('git',['cat-file','--batch'],{cwd:ROOT,input:files.map(f=>f.sha).join('\n')+'\n',maxBuffer:256*1024*1024});
  if(result.status!==0||result.error)throw Error('cat-file failed '+(result.stderr||result.error));
  let offset=0;
  for(const f of files){
    const end=result.stdout.indexOf(10,offset);
    const header=result.stdout.subarray(offset,end).toString('ascii').split(' ');
    const size=Number(header[2]);
    if(header[0]!==f.sha||header[1]!=='blob'||!Number.isSafeInteger(size)||size<0)throw Error('Invalid blob header');
    offset=end+1;
    const bytes=result.stdout.subarray(offset,offset+size);
    const actual=crypto.createHash('sha1').update('blob '+size+'\0').update(bytes).digest('hex');
    if(actual!==f.sha||result.stdout[offset+size]!==10)throw Error('Invalid object bytes '+f.name);
    const target=path.resolve(exact,f.name);
    if(!target.startsWith(exact+path.sep))throw Error('Unsafe tracked path');
    fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);offset+=size+1;
  }
  if(offset!==result.stdout.length)throw Error('Trailing batch bytes');
  summary.materializedBlobs=files.length;save();console.log('P3 REPLAY materialized '+files.length+' exact Git objects');
  const blob=f=>{const b=fs.readFileSync(path.join(exact,f));return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');};
  const expected={"local-math.js":"46a00ca6a0527ea11063eaff9be9474082dfba9b","test/local-math.js":"fa006ed5a9646ad76f95925c630b864c317dac1c","test/download-row-metadata.js":"3d03c3e128a4010219806ad2891a14bbb1f991df","test/downloads-ui.js":"1e4e2d5def7b32bc2e1eda81b29f49fe206c1f9f","test/download-localization-browser.js":"eb4ebd946479f5fd04990686a81e0b8d8e76c588","test/download-localization.js":"4dcf23605d7c0aab21125563ff5d2d08a1bdc15c","download-actions.js":"e9d32483af4fdb66e0d2729a1fe954daabe31c17","test/downloads.js":"4c2d3fac1350b9e5997c0dfd7fc8179a8f3829e9","test/mini-player-pre-disable-focus.js":"8b14422695ba6010de9aff187debe76534d89342","test/speed-feedback.js":"7d3faadd53c9fc50ef2bf127383b2ef4328adbb5","test/search-engines.js":"e9a7d4aead4d6b1808ed27cb95d3f8c11a9c2f3b","test/snapshot.js":"5f88468806f5bc8fee8ce4facc3432e1f5c290c8","renderer-commands.js":"901c40202231f2ce511024fe32a92ff090013959","ui-access.js":"50ed3008d19b433ca2c77a838dc605592686ca24","test/media-layout.js":"994d2fff3dbd721bb24efccf339f668a0f23f0cc","test/mini-player-hide-focus.js":"d6ee60d6b20fd267bf9fb108efa54c393a6a10f2","test/mini-player-labels.js":"c29cfad3940648351599b6c7239a6dd022f748e1","test/mini-player-labels-browser.js":"c05c3aeeeb2a95aa077a3a796070558ddbf6c42f","downloads-ui.js":"d4dc59c3a8e83b63b2e67767a9ecb7209271f958","test/download-action-focus.js":"95df5157b28b51e2a6960b31e33e0e36d67af9d1","test/download-states.js":"2d020f2d90b182f1d95e3113b68309e511b7b27c","renderer.js":"8d1fb2229d73a5d992d71cc607d466459bbf834f","test/volume-cap-update.js":"a9b9f30bc7b25d61f325c3b903b1f1e0cf2b099c","renderer-panels.js":"242fef678568125a94fb4b431b2a33cb3b574672","test/download-clear-overlap.js":"882f013d3e98961cfb4df8052b40fe65b08cbe61","test/download-clear-overlap-browser.js":"b6d6037964a9675c1af168b03d2e03aa84ecece3","test/download-location-focus.js":"c845c29966f0e47a1fdaadf91543ac9774e6ac05","test/download-location-focus-browser.js":"eda5bfe8aa46c9c74b8fa45415cf44ec763f722d","renderer-page-tools.js":"d3f5cd369579899f91d37b3ca58f03482e656ac9","test/print-feedback.js":"2626a644cd8a349dda94c700b21e517469214698","test/print-options.js":"1f4154ee46af0edbd894a39b47ecf45de45c0d24"};
  summary.blobs=Object.fromEntries(Object.keys(expected).map(f=>[f,blob(f)]));save();
  if(Object.keys(expected).some(f=>expected[f]!==summary.blobs[f]))throw Error('Candidate blob mismatch');
  const digest=()=>Object.fromEntries(fs.readdirSync(path.join(exact,'i18n')).filter(f=>f.endsWith('.json')).sort().map(f=>[f,blob('i18n/'+f)]));
  const before=digest();
  run('i18n-build',process.execPath,['tools/i18n-build.js']);
  const after=digest();
  summary.localeRebuild={count:Object.keys(before).length,unchanged:JSON.stringify(before)===JSON.stringify(after)};
  save();
  run('i18n-completeness',process.execPath,['test/i18n-completeness.js']);
  run('node-regressions',process.execPath,['--test','test/downloads.js','test/download-action-focus.js','test/mini-player-pre-disable-focus.js','test/mini-player-hide-focus.js','test/mini-player-labels.js','test/bookmark-stress.js','test/history-reopen.js','test/core-modules.js','test/snapshot-pointer-ownership.js','test/snapshot-capture-order.js','test/volume-cap-update.js','test/download-location-focus.js','test/print-feedback.js','test/download-clear-overlap.js','test/download-row-metadata.js','test/download-localization.js']);
  if(!chrome){summary.chromeMissing=true;save();return false;}
  run('browser-version',process.execPath,['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome]);
  for(const name of ['site-search','local-math','local-ranking','workspace-40','restore','reopen-group','tab-search-selection','downloads-ui','download-states','media-layout','media-sources','speed-feedback','mini-player-labels-browser','search-engines','snapshot','download-location-focus-browser','download-clear-overlap-browser','download-localization-browser']){
    run(name,process.execPath,['test/'+name+'.js',chrome]);
  }

  run('print-options-55',process.execPath,['test/print-options.js',chrome,'--all-languages']);
  // Existing source smoke is reached only if all replay/diagnostic rows pass.
  const failed=summary.rows.filter(r=>r.status!==0);
  summary.pass=!failed.length&&summary.localeRebuild.count===54&&summary.localeRebuild.unchanged;
  save();console.log('P3 REPLAY complete '+JSON.stringify({pass:summary.pass,failed,localeRebuild:summary.localeRebuild}));
  return summary.pass;
}
if(!process.env.SULTAN_SMOKE_EXE && !replayP3())process.exit(1);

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

