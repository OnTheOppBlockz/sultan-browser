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

// Disposable Astra 4 P9/P10 proof on a pinned integration candidate.
// The ordinary visual-matrix, comparison tolerance, and print guard are
// untouched. This wrapper adds a complete 160-view inventory, hashes, logs
// and the independently enforced print subset to the reviewed Windows lane.
function fullMatrixInventory(matrixRoot) {
  const crypto = require('node:crypto');
  const expected = new Map();
  const views = ['annotation','audio','downloads','favs','find','history','palette',
    'print-invalid-dark','print-invalid-light','print-local-dark','print-local-light',
    'print-web-dark','print-web-light','quick-scaled','settings-light','settings',
    'site-dark','site-light','snapshot','toolbar'];
  for (const viewport of [{width:860,height:520,deviceScaleFactor:1.25},{width:1100,height:760,deviceScaleFactor:1}]) {
    for (const lang of ['en-US','de','ar','he']) {
      for (const view of views) expected.set(
        [lang,viewport.width+'x'+viewport.height,viewport.deviceScaleFactor,view].join('-')+'.png',
        {lang,viewport,view});
    }
  }
  const issues=[], passes=[];
  const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
  const read=(file)=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){issues.push(file+': '+e.message);return null;}};
  const checkNames=(names,label)=>{
    for(const name of expected.keys()) if(!names.includes(name)) issues.push(label+' missing '+name);
    for(const name of names) if(!expected.has(name)) issues.push(label+' unexpected '+name);
    if(names.length!==expected.size || new Set(names).size!==names.length)issues.push(label+' wrong/duplicate inventory count '+names.length);
  };
  let baseline;
  for (let pass=1;pass<=2;pass++) {
    const dir=pass===1?matrixRoot:path.join(matrixRoot,'repeat-2');
    const metaPath=path.join(dir,'metadata.json'), meta=read(metaPath);
    const result={pass,metadataSha256:null,files:{},pngCount:0,metadataCount:0};
    passes.push(result);
    if(meta){
      result.metadataSha256=sha(fs.readFileSync(metaPath));
      result.browser=meta.browser;result.platform=meta.platform;result.arch=meta.arch;
      if(meta.version!==1)issues.push('pass '+pass+' wrong metadata version');
      for(const field of ['browser','platform','arch','timezone','instant']){
        if(typeof meta[field]!=='string'||!meta[field])issues.push('pass '+pass+' missing '+field);
        if(pass===2&&meta[field]!==baseline?.[field])issues.push('pass '+pass+' changed '+field);
      }
      const names=Object.keys(meta.views||{});result.metadataCount=names.length;
      checkNames(names,'pass '+pass+' metadata');
      for(const [name,{lang,viewport,view}] of expected){
        const m=meta.views?.[name];
        if(!m||m.lang!==lang||m.view!==view||!Array.isArray(m.fonts)||
          Object.keys(viewport).some(key=>m.viewport?.[key]!==viewport[key]))
          issues.push('pass '+pass+' invalid metadata '+name);
        if(pass===2&&JSON.stringify(m)!==JSON.stringify(baseline?.views?.[name]))
          issues.push('pass '+pass+' changed metadata '+name);
      }
    }
    if(pass===1)baseline=meta;
    let names=[];
    try {names=fs.readdirSync(dir).filter(name=>name.endsWith('.png'));}catch(e){issues.push(dir+': '+e.message);}
    result.pngCount=names.length;checkNames(names,'pass '+pass+' PNG');
    for(const [name,{viewport}] of expected){
      try{
        const bytes=fs.readFileSync(path.join(dir,name));
        if(bytes.length<45||!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||
          bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(16)!==viewport.width*viewport.deviceScaleFactor||
          bytes.readUInt32BE(20)!==viewport.height*viewport.deviceScaleFactor||
          bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')issues.push('pass '+pass+' invalid PNG '+name);
        result.files[name]=sha(bytes);
      }catch(e){issues.push('pass '+pass+' unreadable '+name);}
    }
  }
  const report=read(path.join(matrixRoot,'repeat-2','report.json'));
  let changed=[];
  if(!report||!Array.isArray(report.rows)||!Array.isArray(report.problems))issues.push('missing complete comparison report');
  else {
    checkNames(report.rows.map(row=>row.file),'comparison');
    if(report.problems.length)issues.push('comparison reports validation problems: '+JSON.stringify(report.problems));
    changed=report.rows.filter(row=>row.status!=='match'||row.before!==true||row.after!==true||row.pixels!==0||row.maxDelta!==0);
    for(const row of changed)issues.push('nonmatching comparison '+row.file+' ('+row.status+')');
  }
  return {expectedViews:expected.size,expectedPrintViews:[...expected.values()].filter(e=>e.view.startsWith('print-')).length,
    passes,comparisonRows:report?.rows?.length??0,differences:changed,
    byteChanged:[...expected.keys()].filter(name=>passes[0].files[name]!==passes[1].files[name]),
    issues,ok:issues.length===0};
}

function replayFullMatrix() {
  const {spawnSync,execFileSync}=require('node:child_process');
  const root=path.join(ROOT,'evidence','astra4-p10-full-repeat');
  fs.mkdirSync(root); // fresh, not a resumption or baseline overwrite
  const matrix=path.join(root,'matrix');
  const pinnedCandidate='ef9d1124431cb09a1a4e1924f024ea7927b19f79';
  const expectedBlobs={
    '.github/workflows/windows-verification.yml':'3f2dc48e20b86c3ee915b3b66adf694ec8a1adfd',
    'test/visual-matrix.js':'772c3ed5dc8cc06bd78d3d6df2bad71fc2e51f2b',
    'test/visual-regression.js':'a44f1719b58ff42af4510fe0532e23d70985294a',
    'test/print-visual-evidence.js':'6280de339720a8f00249489836a252b7aff865f0',
    'test/print-accessibility.js':'3c02b9128ec776d7d11449f140b19f52e0859ef7',
    'test/feature-views.js':'5b76de2e0e92a729856235356cd35834cf37334d'
  };
  const baseDirs=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean);
  const candidates=[
    ...baseDirs.map(p=>path.join(p,'Google','Chrome','Application','chrome.exe')),
    ...baseDirs.map(p=>path.join(p,'Chromium','Application','chrome.exe'))
  ];
  const chrome=candidates.find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
  const git=(...args)=>execFileSync('git',args,{cwd:ROOT,encoding:'utf8'}).trim();
  const summary={candidate:pinnedCandidate,checkout:null,actualBlobs:{},expectedBlobs,
    host:{platform:process.platform,arch:process.arch,release:os.release(),version:os.version(),node:process.version},
    chrome:chrome||null,chromiumArgs:[],fonts:process.env.WINDIR&&fs.existsSync(path.join(process.env.WINDIR,'Fonts'))?
      fs.readdirSync(path.join(process.env.WINDIR,'Fonts')).sort():[],results:[],inventory:null,ok:false};
  const save=()=>fs.writeFileSync(path.join(root,'summary.json'),JSON.stringify(summary,null,2));
  save();
  try{
    summary.checkout=git('rev-parse','HEAD');
    // actions/checkout may be shallow; compare the parent ID from the commit
    // object itself, not HEAD^ requiring the parent object to be present.
    const parents=git('cat-file','-p','HEAD').split('\n').filter(line=>line.startsWith('parent '));
    if(parents.length!==1||parents[0]!=='parent '+pinnedCandidate)throw Error('wrong parent candidate');
    for(const [file,expected] of Object.entries(expectedBlobs)){
      const actual=git('rev-parse','HEAD:'+file);summary.actualBlobs[file]=actual;
      if(actual!==expected)throw Error('changed fixture/workflow '+file);
    }
    save();
    if(!chrome)throw Error('no installed Chrome or Chromium executable');
    for(const [name,args] of [
      ['visual-matrix',['test/visual-matrix.js',chrome,matrix,'--repeat=2']],
      ['print-guard',['test/print-visual-evidence.js',matrix,'--repeat=2']]
    ]){
      // One default-configuration run only, even after red. Independently
      // execute the print guard regardless of the matrix outcome.
      const started=Date.now();
      const run=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout:600000,maxBuffer:16*1024*1024});
      fs.writeFileSync(path.join(root,name+'.log'),(run.stdout||'')+'\n'+(run.stderr||'')+'\n'+(run.error?.message||''));
      const record={name,args,status:run.status,error:run.error?.message||null,signal:run.signal,durationMs:Date.now()-started};
      summary.results.push(record);save();console.log('ASTRA4 P10 '+JSON.stringify(record));
    }
    summary.inventory=fullMatrixInventory(matrix);
    summary.ok=summary.results.length===2&&summary.results.every(r=>r.status===0)&&summary.inventory.ok;
    console.log('ASTRA4 P10 inventory '+JSON.stringify({ok:summary.inventory.ok,expected:summary.inventory.expectedViews,
      printExpected:summary.inventory.expectedPrintViews,counts:summary.inventory.passes.map(p=>[p.pngCount,p.metadataCount]),
      comparisonRows:summary.inventory.comparisonRows,differences:summary.inventory.differences,issues:summary.inventory.issues}));
  }catch(error){summary.error=String(error.message||error);console.error('ASTRA4 P10 '+summary.error);}
  save();
  return summary.ok;
}
// Continue with the unchanged native source smoke even on a visual red;
// preserve the red exit so the workflow cannot report a green verification.
// The package replay never recaptures or overwrites the visual evidence.
if(!process.env.SULTAN_SMOKE_EXE && !replayFullMatrix())failures++;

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

