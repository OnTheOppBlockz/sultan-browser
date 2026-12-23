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

// Astra 3: test-only current-main preference replay. Never merge this lane.
function verifyLocation() {
  const { spawnSync } = require('node:child_process');
  const assert = require('node:assert/strict');
  const crypto = require('node:crypto');
  const base = 'edf5d67213961e9c6f7b380b3b1fa8d4eb161feb';
  const product = '28c856653567bd954af64dea387a6ce112e81226';
  const output = path.join(ROOT,'evidence','astra3-download-location');
  fs.mkdirSync(output,{recursive:true});
  const summary={base,product,rows:[],restored:false};
  const save=()=>fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2));
  function git(args,encoding='utf8') {
    const p=spawnSync('git',args,{cwd:ROOT,encoding,maxBuffer:16*1024*1024,timeout:120000});
    if(p.status!==0||p.error)throw Error('git '+args.join(' ')+' '+(p.stderr||p.error));
    return p.stdout;
  }
  function ensure(ref){
    if(spawnSync('git',['cat-file','-e',ref+'^{commit}'],{cwd:ROOT}).status!==0){
      git(['fetch','--no-tags','--depth=1','origin',ref]);assert.equal(git(['rev-parse','FETCH_HEAD']).trim(),ref);
    }
    assert.equal(git(['rev-parse',ref+'^{commit}']).trim(),ref);
  }
  const hash=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  function raw(ref,file,sha){let b=git(['show',ref+':'+file],null);assert.equal(hash(b),sha,file);return b}
  ensure(base);ensure(product);
  summary.head=git(['rev-parse','HEAD']).trim();
  assert.equal(git(['rev-parse','HEAD:.github/workflows/windows-verification.yml']).trim(),'3f2dc48e20b86c3ee915b3b66adf694ec8a1adfd');
  const filenames={"test/download-location-focus.js":"58b6e02db4635ca04a0d0077a94c81fa07a08b88","test/download-location-reopen.js":"1eb421b582e1904196feb384700840e95661059c","test/download-location-reopen-browser.js":"8dbe3527eb355c123532b73aaa936f430fc8d9e0","test/download-location-focus-browser.js":"5237fe65fd89ca6908e122a8eca9fa118998f8a7"};
  for(const [name,sha] of Object.entries(filenames)){raw(product,name,sha);assert.equal(git(['rev-parse','HEAD:'+name]).trim(),sha)}
  const baseBytes=raw(base,'downloads-ui.js','7b8240fd9c7caf49cc71ba9725bbf71b4b465660');
  const productBytes=raw(product,'downloads-ui.js','c9139fe0beff7545d5f90dd6ec28fd145314e52f');
  assert.equal(git(['rev-parse','HEAD:downloads-ui.js']).trim(),'c9139fe0beff7545d5f90dd6ec28fd145314e52f');
  assert.equal(baseBytes.toString().split('const downloadDate =')[1],productBytes.toString().split('const downloadDate =')[1]);
  const chrome=[process.env.CHROME_PATH,path.join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe'),path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Google','Chrome','Application','chrome.exe')].filter(Boolean).find(p=>fs.existsSync(p));
  assert(chrome,'real Windows Chrome missing');
  const loc=path.join(ROOT,'downloads-ui.js');
  const checkout=fs.readFileSync(loc);
  function run(name,args,predicate){
    const p=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,windowsHide:true});
    const log=(p.stdout||'')+'\n--- STDERR ---\n'+(p.stderr||'');
    fs.writeFileSync(path.join(output,name+'.log'),log);
    const pass=!p.error&&!p.signal&&predicate(p,log);
    const row={name,status:p.status,pass,sha256:crypto.createHash('sha256').update(log).digest('hex')};summary.rows.push(row);save();console.log('LOCATION ROW '+JSON.stringify(row));if(!pass)console.error(log.slice(-4000));
  }
  try{
    fs.writeFileSync(loc,baseBytes);
    run('baseline-focus-model',['test/download-location-focus.js'],(p,l)=>p.status===1&&l.includes('choose: pending group focus'));
    run('baseline-reopen-model',['test/download-location-reopen.js'],(p,l)=>p.status===1&&l.includes('refresh visible group'));
    run('baseline-focus-chrome',['test/download-location-focus-browser.js',chrome],(p,l)=>p.status===1&&l.includes('en-US choose pending group focus'));
    run('baseline-reopen-chrome',['test/download-location-reopen-browser.js',chrome],(p,l)=>p.status===1&&l.includes('TimeoutError')&&/download-location-reopen-browser\.js:51:/.test(l)&&!l.includes('PASS idle reopened group'));
    fs.writeFileSync(loc,productBytes);
    run('patched-focus-model',['test/download-location-focus.js'],(p,l)=>p.status===0&&l.includes('PASS 9/9'));
    run('patched-reopen-model',['test/download-location-reopen.js'],(p,l)=>p.status===0&&l.includes('PASS 7/7'));
    run('patched-focus-chrome',['test/download-location-focus-browser.js',chrome],(p,l)=>p.status===0&&['en-US','de','ar'].every(c=>l.includes('PASS '+c+' location preferences')));
    run('patched-reopen-chrome',['test/download-location-reopen-browser.js',chrome],(p,l)=>p.status===0&&l.includes('PASS idle reopened group')&&l.includes('PASS late old read'));
  }finally{fs.writeFileSync(loc,checkout);summary.restored=fs.readFileSync(loc).equals(checkout);save()}
  summary.pass=summary.restored&&summary.rows.length===8&&summary.rows.every(r=>r.pass);save();console.log('LOCATION FINAL '+JSON.stringify(summary));return summary.pass;
}

(async () => {
  if(!process.env.SULTAN_SMOKE_EXE && !verifyLocation()) failures++;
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

