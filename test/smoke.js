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

// Disposable exact-candidate accessibility/layout replay. Do not merge.
// Existing fixture assertions remain untouched. Preserve every result even after red.
function layoutReplay() {
  const {spawnSync}=require('node:child_process');
  const crypto=require('node:crypto');
  const candidate='ef9d1124431cb09a1a4e1924f024ea7927b19f79';
  const pins={
  "test/appearance.js": "e16313748507724242499e3a342e7e43ba82448a",
  "test/feature-views.js": "5b76de2e0e92a729856235356cd35834cf37334d",
  "test/i18n-completeness.js": "20aac5bc9812f0d8a94ccc2513a45507f87311a7",
  ".github/workflows/windows-verification.yml": "3f2dc48e20b86c3ee915b3b66adf694ec8a1adfd",
  "styles.css": "945be7914a75d1b6ad502e9982dd4a5afda2086a",
  "renderer.js": "8d1fb2229d73a5d992d71cc607d466459bbf834f",
  "index.html": "26740ee8483f5735fb29acd010d889c325d3b566",
  "i18n-core.js": "2d30c8020b13de71a35e1ee4f680d2defccaec30",
  "reader.js": "042757a48c3e23e4e2119e37737bdedb6b135f62",
  "package-lock.json": "6df213e82feea34bb5caf413d87fd2616d1cf5de",
  "test/forced-colors.js": "0257acc00fdd425b3fcaeaa0f751e8169950d415",
  "test/large-type.js": "65e491593f221c16ed2fc93f420618102155565b",
  "test/rtl-layout.js": "42d13ffe25e2c517e948cc1238de638166f587d8",
  "test/shell-scale.js": "78bcf251faf8179ab75d1d0d91d34a77f46e1c70",
  "test/tab-preview-scale.js": "78f2c8380c7aea752372d2a886a730116d24c48f",
  "test/settings-layout.js": "66309db0258c4f45041aacbca4192c9b947d413e",
  "test/saved-layout.js": "b1765f90d161191f7e6ab0315661b0de35fc5a21",
  "test/appearance-locales.js": "390423267298b854499ddf1129f235f5352d7091"
};
  const output=path.join(ROOT,'evidence','astra4-a11y-layout');
  fs.mkdirSync(output,{recursive:false});
  const summary={candidate,head:null,parent:null,pins:{},rows:[],pass:false};
  const save=()=>fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2));
  function git(args){let r=spawnSync('git',args,{cwd:ROOT,encoding:'utf8'});if(r.status!==0)throw Error(r.stderr||'git failed');return r.stdout.trim();}
  summary.head=git(['rev-parse','HEAD']);
  summary.parent=git(['cat-file','-p','HEAD']).split('\n').filter(l=>l.startsWith('parent ')).map(l=>l.slice(7));
  for(const [file,expected] of Object.entries(pins)){
    const actual=git(['rev-parse','HEAD:'+file]);
    summary.pins[file]={expected,actual,match:actual===expected};
  }
  save();
  if(summary.parent.length!==1||![candidate,'ca544b1d294408402011273d1f105a0236472f3b'].includes(summary.parent[0])||Object.values(summary.pins).some(p=>!p.match))
    throw Error('Wrong candidate or fixture/source blob');
  const chrome=[process.env.CHROME_PATH,path.join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe'),path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Google','Chrome','Application','chrome.exe')].filter(Boolean).find(p=>fs.existsSync(p));
  if(!chrome)throw Error('Windows Chrome executable absent');
  // Materialize exact Git object bytes, not Windows checkout's CRLF-filtered
  // copies. This is the same evidence isolation principle used in #210.
  function materialize(stage) {
    const list=spawnSync('git',['ls-tree','-r','-z','HEAD'],{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024});
    if(list.status!==0||list.error)throw Error('ls-tree failed '+(list.stderr||list.error));
    const files=list.stdout.split('\0').filter(Boolean).map(line=>{
      const m=/^(\d+) blob ([0-9a-f]{40})\t(.+)$/.exec(line);
      if(!m||m[1]==='120000')throw Error('Unsupported tracked entry '+line);
      return {sha:m[2],name:m[3]};
    });
    const batch=spawnSync('git',['cat-file','--batch'],{cwd:ROOT,input:files.map(f=>f.sha).join('\n')+'\n',maxBuffer:256*1024*1024});
    if(batch.status!==0||batch.error)throw Error('cat-file failed '+(batch.stderr||batch.error));
    let offset=0;
    for(const f of files){
      const end=batch.stdout.indexOf(10,offset);if(end<0)throw Error('Truncated header');
      const header=batch.stdout.subarray(offset,end).toString('ascii').split(' ');
      const size=Number(header[2]);
      if(header[0]!==f.sha||header[1]!=='blob'||!Number.isSafeInteger(size)||size<0)throw Error('Invalid blob header');
      offset=end+1;
      const bytes=batch.stdout.subarray(offset,offset+size);
      const actual=crypto.createHash('sha1').update('blob '+size+'\0').update(bytes).digest('hex');
      if(actual!==f.sha||batch.stdout[offset+size]!==10)throw Error('Invalid object bytes '+f.name);
      const target=path.resolve(stage,f.name);
      if(!target.startsWith(stage+path.sep))throw Error('Unsafe tracked path');
      // smoke wrapper is not a fixture or product input.
      if(f.name!=='test/smoke.js'){fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);}
      offset+=size+1;
    }
    if(offset!==batch.stdout.length)throw Error('Trailing batch bytes');
    summary.materializedBlobs=files.length;save();console.log('ASTRA4 exact objects '+files.length);
  }
  const stage=fs.mkdtempSync(path.join(ROOT,'.astra4-layout-'));
  try{
  materialize(stage);
  const codes=require(path.join(stage,'i18n-core')).CODES;
  if(codes.length!==55||new Set(codes).size!==55)throw Error('Expected 55 unique language codes');
  const rows=[
    ['browser-version',['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome],60000],
    ['forced-colors',['test/forced-colors.js',chrome],180000],
    ['large-type',['test/large-type.js',chrome],180000],
    ['rtl-layout',['test/rtl-layout.js',chrome],180000],
    ['shell-scale',['test/shell-scale.js',chrome],180000],
    ['tab-preview-scale',['test/tab-preview-scale.js',chrome],180000],
    ['settings-layout-55',['test/settings-layout.js',chrome,'--all-languages'],360000],
    ['saved-layout',['test/saved-layout.js',chrome,path.join(output,'saved-layout-png')],180000],
    ['appearance-locales-55',['test/appearance-locales.js',chrome],360000]
  ];
  const inventory=(found,expected)=>found.length===expected.length&&new Set(found).size===found.length&&expected.every(code=>found.includes(code));
  for(const [name,args,timeout] of rows){
    const t=Date.now();
    const r=spawnSync(process.execPath,args,{cwd:stage,encoding:'utf8',timeout,maxBuffer:16*1024*1024,windowsHide:true});
    const stdout=r.stdout||'',stderr=r.stderr||'';
    const log=stdout+'\n--- STDERR ---\n'+stderr;
    fs.writeFileSync(path.join(output,name+'.log'),log);
    const row={name,args,status:r.status,signal:r.signal,error:r.error?.message||null,durationMs:Date.now()-t,sha256:crypto.createHash('sha256').update(log).digest('hex'),inventory:true};
    const lines=stdout.split(/\r?\n/).map(x=>x.trim());
    if(name==='browser-version')row.inventory=lines.some(l=>/^(Chrome|Chromium)\/[0-9]/.test(l));
    if(name==='forced-colors')row.inventory=lines.includes('PASS forced colors');
    if(name==='large-type'||name==='shell-scale'){
      const prefix=name==='large-type'?'PASS large type ':'PASS shell scale ';
      row.locales=lines.filter(l=>l.startsWith(prefix)).map(l=>l.slice(prefix.length));
      row.inventory=inventory(row.locales,name==='large-type'?['ar','he','ja']:['en-US','ar','he']);
    }
    if(name==='rtl-layout')row.inventory=lines.some(l=>/checks:\s*240,\s*failures:\s*0/.test(l));
    if(name==='tab-preview-scale')row.inventory=lines.some(l=>l.startsWith('PASS actual preview 90'));
    if(name==='settings-layout-55'){
      row.locales=lines.filter(l=>l.startsWith('PASS  settings ')).map(l=>l.slice('PASS  settings '.length));
      row.inventory=inventory(row.locales,codes);
    }
    if(name==='appearance-locales-55'){
      row.locales=lines.map(l=>l.match(/^([A-Za-z0-9-]+) 0$/)?.[1]).filter(Boolean);
      row.inventory=inventory(row.locales,codes);
    }
    if(name==='saved-layout'){
      row.locales=lines.map(l=>l.match(/^(en-US|ar|de) (860|1280) \{/)?.[1]).filter(Boolean);
      row.inventory=inventory(row.locales,['en-US','ar','de']);
    }
    row.pass=r.status===0&&!row.error&&!row.signal&&row.inventory;
    summary.rows.push(row);save();
    console.log('ASTRA4 A11Y '+JSON.stringify(row));
    if(!row.pass)console.log(log.slice(-8000));
  }
  summary.pass=summary.rows.length===rows.length&&summary.rows.every(r=>r.pass);
  }finally{fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:500});summary.stageRemoved=!fs.existsSync(stage);summary.pass=summary.pass&&summary.stageRemoved;save();}
  console.log('ASTRA4 A11Y FINAL '+JSON.stringify({pass:summary.pass,rows:summary.rows.map(r=>({name:r.name,pass:r.pass,localeCount:r.locales?.length})),candidate:summary.candidate,head:summary.head}));
  return summary.pass;
}
if (!process.env.SULTAN_SMOKE_EXE) {
  try{if(!layoutReplay())failures++;}
  catch(e){console.error('ASTRA4 A11Y failed',e);failures++;}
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

