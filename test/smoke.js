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
  '/page.html': '<!doctype html><title>Smoke page</title><p id="t">hello</p><p id="find-replay">cat cat Cat dog dog dog</p><video id="v" width="320" height="180"></video>'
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



 // Verification-only: exact current-main Find stack, exact #280 developer tooling.
function findVerification(){
  const {spawnSync}=require('node:child_process'),crypto=require('node:crypto');
  const vm=require('node:vm');
  const output=path.join(ROOT,'evidence','find-current');fs.mkdirSync(output,{recursive:true});
  const expected={"find-page.js":"391e09a31567fa58e7ae0a34d023992390c5df9e","test/find.js":"1418ba3c66e38e0140703c61025312898e2c43d5","test/find-step-model.js":"a3bbd1b838a1b95a3e21f1c44143ea28ad582090","test/find-css-model.js":"479fe3b47559b6143b10888da507dd00d7e2b49d","tools/i18n-build.js":"c91435d6c9196ae4da5d9a6486ffffa59090ff6b","test/i18n-completeness.js":"4058def5dddb6117ba72edfd3392a73208c211e5","test/i18n-line-endings.js":"1711fd91157d6ba689592f68d406225914f0b366"};
  const hash=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const git=(args)=>{const r=spawnSync('git',args,{cwd:ROOT,maxBuffer:16*1024*1024});if(r.status!==0)throw Error('Git object check '+args.join(' '));return r.stdout;};
  if(git(['cat-file','-p','HEAD']).toString().split(/\r?\n/).find(l=>l.startsWith('parent '))?.slice(7)!=='3b0133e8c966206dc1de28f35788de161f6f4624')throw Error('Wrong product parent');
  for(const [name,sha] of Object.entries(expected)){
    const raw=git(['show','HEAD:'+name]);
    const work=fs.readFileSync(path.join(ROOT,name));
    if(hash(raw)!==sha||hash(Buffer.from(work.toString('utf8').replace(/\r\n/g,'\n')))!==sha)throw Error('Blob mismatch '+name);
  }
  const codes=require('./../i18n-core').CODES;
  if(codes.length!==55||new Set(codes).size!==55)throw Error('Unexpected locale inventory');
  const chrome=[process.env.CHROME_PATH,...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe'))].filter(Boolean).find(p=>fs.existsSync(p));if(!chrome)throw Error('Missing Chrome');
  const electron=require(path.join(ROOT,'node_modules','electron'));
  const electronEnv={...process.env,ELECTRON_RUN_AS_NODE:'1'};
  const rows=[];
  const run=(name,exe,args,verify,env=process.env,timeout=240000)=>{
    const start=Date.now(),r=spawnSync(exe,args,{cwd:ROOT,encoding:'utf8',timeout,maxBuffer:16*1024*1024,env,windowsHide:true});
    const stdout=r.stdout||'',stderr=r.stderr||'';
    const row={name,status:r.status,error:r.error?.message||null,pass:r.status===0&&!r.error&&verify(stdout),elapsedMs:Date.now()-start};
    rows.push(row);fs.writeFileSync(path.join(output,name+'.log'),stdout+'\n'+stderr);fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({expected,chrome,rows},null,2));console.log('FIND_CURRENT_REPLAY',JSON.stringify(row));console.log(stdout);console.log(stderr);
  };
  run('electron-node-api',electron,['-e','const vm=require("node:vm"); console.log(process.version,process.versions.v8); if(typeof RegExp.escape!=="function"||vm.runInNewContext("typeof RegExp.escape")!=="function")process.exit(1);'],s=>/^v\d+/m.test(s),electronEnv);
  run('models',electron,['--test','--test-reporter=tap','test/find-step-model.js','test/find-css-model.js'],s=>/^# pass 10$/m.test(s)&&/^# fail 0$/m.test(s),electronEnv);
  run('chrome-version',process.execPath,['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome],s=>/^(Chrome|Chromium)\/\d+/m.test(s));
  run('chrome-find-55',process.execPath,['test/find.js',chrome,'--all-languages'],s=>{const actual=s.split(/\r?\n/).map(x=>x.match(/^PASS ([A-Za-z0-9-]+)$/)?.[1]).filter(Boolean);return actual.length===55&&new Set(actual).size===55&&codes.every(x=>actual.includes(x));},process.env,480000);
  run('line-endings',process.execPath,['--test','--test-reporter=tap','test/i18n-line-endings.js'],s=>/^# pass 4$/m.test(s)&&/^# fail 0$/m.test(s));
  run('catalogue-build',process.execPath,['tools/i18n-build.js'],s=>s.split(/\r?\n/).filter(l=>/^[\w-]+: \d+ texts$/.test(l)).length===54);
  run('catalogue-completeness',process.execPath,['test/i18n-completeness.js'],s=>s.split(/\r?\n/).filter(l=>/entries, 19 additions$/.test(l)).length===55);
  run('catalogue-no-diff','git',['diff','--exit-code','--','i18n','i18n-src'],s=>!s.trim());
  return rows.length===8&&rows.every(x=>x.pass);
}
if(!process.env.SULTAN_SMOKE_EXE&&!findVerification())process.exit(1);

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

  // Real app IPC and real HTTP guest, on source and unpacked packaged builds.
  const nativeFind = await main.evaluate(async () => {
    const view=tabs[0].view, id=view.getWebContentsId();
    const search=(query,opts={})=>window.sultan.findRanges(id,{query,whole:true,all:true,...opts});
    const rows={first:await search('cat'),step:await search('cat',{step:1}),newQuery:await search('dog',{step:1}),newBack:await search('cat',{step:-1}),newCase:await search('cat',{matchCase:true,step:1})};
    await view.executeJavaScript("location.hash='find-replay'; true");
    for(let i=0;i<80&&!view.getURL().endsWith('#find-replay');i++)await new Promise(r=>setTimeout(r,50));
    rows.hashURL=view.getURL();rows.afterHash=await search('dog');rows.clear=await search('');
    return rows;
  });
  console.log('NATIVE_FIND_REPLAY',JSON.stringify(nativeFind));
  const match=(row,m,i)=>row?.matches===m&&row.activeMatchOrdinal===i;
  ok(match(nativeFind.first,3,1)&&match(nativeFind.step,3,2),'native Find same-query ordinal continuity');
  ok(match(nativeFind.newQuery,3,1)&&match(nativeFind.newBack,3,3),'native Find resets forward/backward cursor after query changes');
  ok(match(nativeFind.newCase,2,1),'native Find resets cursor after matching option changes');
  ok(nativeFind.hashURL.endsWith('#find-replay')&&match(nativeFind.afterHash,3,1),'native Find resumes after same-document navigation');
  ok(nativeFind.clear?.matches===0,'native Find clear returns zero matches');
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


