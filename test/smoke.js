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

// Astra 3: test-only current-main download removal replay. Never merge this lane.
function verifyOverlap() {
  const { spawnSync } = require('node:child_process');
  const assert = require('node:assert/strict');
  const crypto = require('node:crypto');
  const base = 'edf5d67213961e9c6f7b380b3b1fa8d4eb161feb';
  const product = '9f691339cdb209a284b6472239922185253e58c0';
  const output = path.join(ROOT,'evidence','astra3-download-overlap');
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
  const filenames={"test/download-clear-overlap.js":"2a89f6e27a0437ddd708f36661b1b427d3706ca0","test/download-clear-overlap-browser.js":"b6d6037964a9675c1af168b03d2e03aa84ecece3"};
  for(const [name,sha] of Object.entries(filenames)){raw(product,name,sha);assert.equal(git(['rev-parse','HEAD:'+name]).trim(),sha)}
  const baseHashes={"renderer.js":"a96b20bbe8fc5baf673078bbc366d9228d49ad7e","downloads-ui.js":"7b8240fd9c7caf49cc71ba9725bbf71b4b465660"};
  const productHashes={"renderer.js":"351bf75fc6b004410011cf70eae7b01fb6546b3e","downloads-ui.js":"6279e4befacdae31b2328b61751f52340f349eee"};
  const files=Object.keys(baseHashes).map(name=>{const dest=path.join(ROOT,name);assert.equal(git(['rev-parse','HEAD:'+name]).trim(),productHashes[name]); return {dest,base:raw(base,name,baseHashes[name]),product:raw(product,name,productHashes[name]),original:fs.readFileSync(dest)}});
  const chrome=[process.env.CHROME_PATH,path.join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe'),path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Google','Chrome','Application','chrome.exe')].filter(Boolean).find(p=>fs.existsSync(p));
  assert(chrome,'real Windows Chrome missing');
  function run(name,args,predicate){
    const p=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024,windowsHide:true});
    const log=(p.stdout||'')+'\n--- STDERR ---\n'+(p.stderr||'');
    fs.writeFileSync(path.join(output,name+'.log'),log);
    const pass=!p.error&&!p.signal&&predicate(p,log);
    const row={name,status:p.status,pass,sha256:crypto.createHash('sha256').update(log).digest('hex')};summary.rows.push(row);save();console.log('OVERLAP ROW '+JSON.stringify(row));if(!pass)console.error(log.slice(-4000));
  }
  try{
    for(const f of files)fs.writeFileSync(f.dest,f.base);
    run('baseline-model',['test/download-clear-overlap.js'],(p,l)=>p.status===1&&l.includes('batch-first: one call'));
    run('baseline-chrome',['test/download-clear-overlap-browser.js',chrome],(p,l)=>p.status===1&&l.includes('deepStrictEqual')&&/download-clear-overlap-browser\.js:35:/.test(l)&&!l.includes('PASS filtered'));
    for(const f of files)fs.writeFileSync(f.dest,f.product);
    run('patched-model',['test/download-clear-overlap.js'],(p,l)=>p.status===0&&l.includes('PASS 9/9'));
    run('patched-chrome',['test/download-clear-overlap-browser.js',chrome],(p,l)=>p.status===0&&l.includes('PASS filtered Clear/Remove overlap in both orders; active row retained'));
  }finally{for(const f of files)fs.writeFileSync(f.dest,f.original);summary.restored=files.every(f=>fs.readFileSync(f.dest).equals(f.original));save()}
  summary.pass=summary.restored&&summary.rows.length===4&&summary.rows.every(r=>r.pass);save();console.log('OVERLAP FINAL '+JSON.stringify(summary));return summary.pass;
}

(async () => {
  if(!process.env.SULTAN_SMOKE_EXE && !verifyOverlap()) failures++;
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

