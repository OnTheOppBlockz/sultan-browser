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


/* Astra 4: independent exact current-main a11y baseline, disposable lane.
 * The pre-existing workflow and #208 product are untouched. Fetch main's pinned
 * public commit objects READ ONLY; verify every raw blob; stage separately.
 * Native smoke/package after cleanup is #208 lane only, not main signoff.
 */
function mainBaselineReplay(){
  const {spawnSync}=require('node:child_process'),crypto=require('node:crypto');
  const main='3d84eea7148c0494f55b08f701900c363b3e81f4',lane='ef9d1124431cb09a1a4e1924f024ea7927b19f79';
  const output=path.join(ROOT,'evidence','astra4-main-a11y');
  fs.mkdirSync(output,{recursive:false});
  const summary={main,lane,wrapper:null,mainBlobs:0,overlay:{},rows:[],pass:false};
  const save=()=>fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2));
  function git(args,opts={}){const r=spawnSync('git',args,{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024,...opts});if(r.status!==0||r.error)throw Error('Git '+args.join(' ')+' failed: '+(r.stderr||r.error));return r.stdout;}
  summary.wrapper=git(['rev-parse','HEAD']).trim();
  const parents=git(['cat-file','-p','HEAD']).split('\n').filter(l=>l.startsWith('parent ')).map(l=>l.slice(7));
  if(parents.length!==1||parents[0]!==lane)throw Error('Wrong disposable lane parent');
  if(git(['rev-parse','HEAD:.github/workflows/windows-verification.yml']).trim()!=='3f2dc48e20b86c3ee915b3b66adf694ec8a1adfd')throw Error('Wrong native workflow');
  const available=spawnSync('git',['cat-file','-e',main+'^{commit}'],{cwd:ROOT,encoding:'utf8'});
  if(available.status!==0){
    // Public origin, no credentials required and no worktree checkout.
    git(['fetch','--no-tags','--depth=1','origin',main],{timeout:120000});
    if(git(['rev-parse','FETCH_HEAD']).trim()!==main)throw Error('Unexpected fetched commit');
  }
  if(git(['rev-parse',main+'^{commit}']).trim()!==main)throw Error('Main pin mismatch');
  const mainPins={"test/forced-colors.js":"0257acc00fdd425b3fcaeaa0f751e8169950d415","test/large-type.js":"65e491593f221c16ed2fc93f420618102155565b","test/rtl-layout.js":"f950b9501927e90f0ce87aaaf9f06c5223ae5b77","test/shell-scale.js":"78bcf251faf8179ab75d1d0d91d34a77f46e1c70","test/settings-layout.js":"66309db0258c4f45041aacbca4192c9b947d413e","test/saved-layout.js":"b1765f90d161191f7e6ab0315661b0de35fc5a21","test/appearance-locales.js":"18d119304089c89180d36b32d2aaa62911605983","test/feature-views.js":"5b76de2e0e92a729856235356cd35834cf37334d","test/appearance.js":"e16313748507724242499e3a342e7e43ba82448a","test/i18n-completeness.js":"94a2a9cc38d01dcb08314c7a4719c637aa370feb","package-lock.json":"033fbc1b747937cff675f2faee04f488519e0fd9","i18n-core.js":"2d30c8020b13de71a35e1ee4f680d2defccaec30","styles.css":"77aa42ef41a0b290b1dfc06418903a5173b9324f","renderer.js":"a96b20bbe8fc5baf673078bbc366d9228d49ad7e"},overlays={"test/tab-preview-scale.js":"78f2c8380c7aea752372d2a886a730116d24c48f","test/performance.js":"fa26bcdd660abf5322393873742a8b78995775b3","test/rtl-layout.js":"42d13ffe25e2c517e948cc1238de638166f587d8"};
  for(const [file,expected] of Object.entries(mainPins)){
    if(git(['rev-parse',main+':'+file]).trim()!==expected)throw Error('Wrong current-main blob '+file);
  }
  const stage=fs.mkdtempSync(path.join(ROOT,'.astra4-main-a11y-'));
  function blob(bytes){return crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');}
  function target(file){const result=path.resolve(stage,file);if(!result.startsWith(stage+path.sep))throw Error('Unsafe tracked path');return result;}
  function materialize(){
    const files=git(['ls-tree','-r','-z',main]).split('\0').filter(Boolean).map(line=>{
      const m=/^(\d+) blob ([0-9a-f]{40})\t(.+)$/.exec(line);if(!m||m[1]==='120000')throw Error('Unsupported tracked entry '+line);return {sha:m[2],name:m[3]};
    });
    const data=git(['cat-file','--batch'],{input:files.map(f=>f.sha).join('\n')+'\n',encoding:null,maxBuffer:256*1024*1024});
    let offset=0;
    for(const f of files){const end=data.indexOf(10,offset);if(end<0)throw Error('Truncated blob header');
      const [sha,type,sizeText]=data.subarray(offset,end).toString('ascii').split(' '),size=Number(sizeText);
      if(sha!==f.sha||type!=='blob'||!Number.isSafeInteger(size)||size<0)throw Error('Bad blob header');
      offset=end+1;const bytes=data.subarray(offset,offset+size);
      if(blob(bytes)!==sha||data[offset+size]!==10)throw Error('Bad exact object '+f.name);
      const dst=target(f.name);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.writeFileSync(dst,bytes);
      offset+=size+1;
    }
    if(offset!==data.length)throw Error('Trailing blob bytes');
    summary.mainBlobs=files.length;summary.mainTree=git(['rev-parse',main+'^{tree}']).trim();save();
    console.log('ASTRA4 MAIN exact '+JSON.stringify({main,tree:summary.mainTree,mainBlobs:files.length}));
  }
  function installOverlay(file){
    const sha=overlays[file];if(!sha||!file.startsWith('test/'))throw Error('Only pinned test overlay permitted');
    if(git(['rev-parse','HEAD:'+file]).trim()!==sha)throw Error('Fixture blob mismatch '+file);
    const bytes=git(['cat-file','blob',sha],{encoding:null,maxBuffer:32*1024*1024});
    if(blob(bytes)!==sha)throw Error('Fixture bytes mismatch '+file);
    const dst=target(file);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.writeFileSync(dst,bytes);summary.overlay[file]=sha;save();
  }
  const chrome=[process.env.CHROME_PATH,path.join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe'),path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Google','Chrome','Application','chrome.exe')].filter(Boolean).find(p=>fs.existsSync(p));
  if(!chrome)throw Error('Chrome executable absent');
  function run(name,args,check,timeout=240000){
    const start=Date.now(),r=spawnSync(process.execPath,args,{cwd:stage,encoding:'utf8',timeout,maxBuffer:16*1024*1024,windowsHide:true});
    const stdout=r.stdout||'',stderr=r.stderr||'',log=stdout+'\n--- STDERR ---\n'+stderr;
    fs.writeFileSync(path.join(output,name+'.log'),log);
    let detail;try{detail=check(r,stdout,stderr);}catch(e){detail={ok:false,error:e.message};}
    const row={name,args,status:r.status,error:r.error?.message||null,signal:r.signal,detail,durationMs:Date.now()-start,sha256:crypto.createHash('sha256').update(log).digest('hex'),pass:!!detail.ok&&!r.error&&!r.signal};
    summary.rows.push(row);save();console.log('ASTRA4 MAIN ROW '+JSON.stringify(row));if(!row.pass)console.log(log.slice(-8000));
  }
  const match=(r,out,regex)=>({ok:r.status===0&&regex.test(out)});
  const inventory=(r,out,pattern,expected)=>{
    const actual=out.split(/\r?\n/).map(x=>x.match(pattern)?.[1]).filter(Boolean);
    return {ok:r.status===0&&actual.length===expected.length&&new Set(actual).size===expected.length&&expected.every(x=>actual.includes(x)),locales:actual};
  };
  try{
    materialize();
    const codes=require(path.join(stage,'i18n-core')).CODES;
    if(codes.length!==55||new Set(codes).size!==55)throw Error('Wrong locale inventory');
    // Browser suites only need the matching locked Puppeteer client from lane's
    // dependency install; verify exact lock entry and installed client version.
    const m=require(path.join(stage,'package-lock.json')).packages,l=require(path.join(ROOT,'package-lock.json')).packages;
    const client='node_modules/puppeteer-core';
    if(JSON.stringify(m[client])!==JSON.stringify(l[client])||require(path.join(ROOT,client,'package.json')).version!==m[client].version)throw Error('Puppeteer lock mismatch');
    summary.puppeteerVersion=m[client].version;save();
    run('browser-version',['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome],(r,o)=>({ok:r.status===0&&/^(Chrome|Chromium)\/[0-9]/m.test(o),version:o.trim()}));
    
    run('catalogue',['test/i18n-completeness.js'],(r,o)=>inventory(r,o,/^([A-Za-z0-9-]+) \d+ entries, 19 additions$/,codes));
    run('forced-colors',['test/forced-colors.js',chrome],(r,o)=>match(r,o,/PASS forced colors/));
    run('large-type',['test/large-type.js',chrome],(r,o)=>inventory(r,o,/^PASS large type ([A-Za-z0-9-]+)$/,['ar','he','ja']));
    run('rtl-original',['test/rtl-layout.js',chrome],(r,o)=>match(r,o,/checks:\s*120,\s*failures:\s*0/));
    run('shell-scale',['test/shell-scale.js',chrome],(r,o)=>inventory(r,o,/^PASS shell scale ([A-Za-z0-9-]+)$/,['en-US','ar','he']));
    run('settings-55',['test/settings-layout.js',chrome,'--all-languages'],(r,o)=>inventory(r,o,/^PASS  settings ([A-Za-z0-9-]+)$/,codes),360000);
    run('saved-layout',['test/saved-layout.js',chrome,path.join(output,'saved-layout-png')],(r,o)=>inventory(r,o,/^(en-US|ar|de) (?:860|1280) \{/,['en-US','ar','de']));
    run('appearance-55',['test/appearance-locales.js',chrome],(r,o)=>inventory(r,o,/^([A-Za-z0-9-]+) 0$/,codes),360000);
    // Newer independently pinned assertions against the OLD main product.
    installOverlay('test/rtl-layout.js');
    run('rtl-expanded-independent',['test/rtl-layout.js',chrome],(r,o)=>match(r,o,/checks:\s*240,\s*failures:\s*0/));
    installOverlay('test/tab-preview-scale.js');installOverlay('test/performance.js');
    run('tab-preview-independent',['test/tab-preview-scale.js',chrome],(r,o)=>match(r,o,/PASS actual preview 90/));

    summary.pass=summary.rows.every(r=>r.pass);
  }finally{fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:500});summary.stageRemoved=!fs.existsSync(stage);summary.pass=summary.pass&&summary.stageRemoved;save();}
  console.log('ASTRA4 MAIN FINAL '+JSON.stringify({main,tree:summary.mainTree,pass:summary.pass,rows:summary.rows.map(r=>({name:r.name,pass:r.pass,status:r.status,locales:r.detail.locales?.length})),stageRemoved:summary.stageRemoved}));
  return summary.pass;
}
if(!process.env.SULTAN_SMOKE_EXE){
  try{if(!mainBaselineReplay())failures++;}catch(e){console.error('ASTRA4 MAIN failed',e);failures++;}
}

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

