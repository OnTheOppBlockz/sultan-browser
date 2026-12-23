// Disposable Windows verification only. The three product files are staged in
// the ephemeral Actions checkout for BOTH native tests and the unsigned build.
// Do not merge this harness. No changes are committed by the runner.
{
  const fs = require('node:fs');
  const path = require('node:path');
  const assert = require('node:assert/strict');
  const {execFileSync, spawnSync} = require('node:child_process');
  const home = path.resolve(__dirname, '..');
  const branch = 'verify/windows/astra7-menu-cdp';
  const base = 'c335dab3d3812faf57d2c87a001299004a1792ff';
  const print = 'a7c9751fdc87b56aa4e8e6aa8acaa6f3917ff113';
  const ime = 'e225114e34bf2d2bb4971edf0b27b26118142a34';
  const ancestor = '3d84eea7148c0494f55b08f701900c363b3e81f4';
  const menu = '19bb15c635b6c31737e82201b5d7e275230fba26';
  const motion = 'abb96663242cad193768fdab147fce0f3bf05637';
  const guestFixtures = '7f6c2e0be09d8b3c2f6e7dd65672f75b4c6766e1';
  const pinned = {
    'test/snapshot.js': [guestFixtures,'d51c5a63b3b17380a0a9a70b6ee5ca1a99c57f38'],
    'test/speed-feedback.js': [guestFixtures,'e4766a27c812b505fd135a07028aeb4faef445ab'],
    'test/appearance.js': [motion,'90a7a0417384c76da44fc6337e65c5e864b38db8'],
    'test/menu-pointer.js': [menu, '64d125411bd5efaf5a77b61065fee69548145b5f'],
    'test/alert-contrast.js': [menu, '4b21ab1ddeb4069c31ea2b9789121e24f78d60ee'],
    'renderer.js': [print, 'a7994c256ad4d1e897cb5c956dd1f202bb903e5d'],
    'styles.css': [print, 'e138e69ee6d2b71562e3319a6f88ed37d8ce0f82'],
    'settings-layout.js': [ime, '547bfbd61419555ef72759b66ea8ec15a5af15d6'],
    'test/print-accessibility.js': [print, '99d7924c297359dc9ac905d2fbca35701498f42d'],
    'test/visual-regression.js': [print, 'a44f1719b58ff42af4510fe0532e23d70985294a'],
    'test/settings-locale-search.js': [ime, 'f194c03e620663244200d470107eef3ff7a872de']
  };
  function inventory({rows, problems}) {
    const views = ['audio','favs','history','downloads','settings','toolbar','find','palette',
      'snapshot','annotation','settings-light','site-light','site-dark','quick-scaled',
      'print-invalid-light','print-invalid-dark','print-web-light','print-web-dark',
      'print-local-light','print-local-dark'];
    const expected = new Set();
    for (const language of ['en-US','de','ar','he'])
      for (const size of ['860x520-1.25','1100x760-1'])
        for (const view of views) expected.add([language,size,view].join('-')+'.png');
    assert.deepEqual(problems, []);
    assert.equal(rows.length, 160);
    for (const row of rows) {
      assert(expected.delete(row.file), 'Duplicate or unexpected '+row.file);
      assert(row.before && row.after && row.status === 'match' && row.pixels === 0 && row.maxDelta === 0, row.file);
    }
    assert.equal(expected.size, 0);
  }
  assert.equal(process.env.GITHUB_ACTIONS, 'true');
  assert.equal(process.env.GITHUB_REF, 'refs/heads/'+branch);
  assert.equal(process.env.GITHUB_EVENT_NAME, 'push');
  const git = (...args) => execFileSync('git', args, {cwd:home,timeout:120000,maxBuffer:64000000});
  const evidence = path.join(home, 'evidence', 'astra8');
  const stage = path.join(home,'.astra8-candidate');
  const product = Object.keys(pinned).filter(file => !file.startsWith('test/'));
  const hash = file => git('hash-object','--no-filters',file).toString().trim();
  if (!process.env.SULTAN_SMOKE_EXE) {
    fs.mkdirSync(evidence);
    fs.mkdirSync(stage);
    git('fetch','--no-tags','--depth=1','origin',base,print,ime,ancestor,menu,motion,guestFixtures);
    assert.equal(git('diff','--name-only',base,'HEAD').toString().trim(),'test/smoke.js');
    const archive = path.join(stage,'base.tar');
    git('-c','core.autocrlf=false','archive','--format=tar','-o',archive,base);
    execFileSync('tar',['-xf',archive,'-C',stage]);
    fs.unlinkSync(archive);
    for (const [file,[ref,expected]] of Object.entries(pinned)) {
      const dest = path.join(stage,file);
      const data = git('cat-file','blob',ref+':'+file);
      if (product.includes(file)) fs.writeFileSync(dest, git('cat-file','blob',base+':'+file));
      if (file === 'styles.css') {
        const original = path.join(stage,'base.css'), change = path.join(stage,'change.css');
        fs.writeFileSync(original, git('cat-file','blob',ancestor+':'+file));
        fs.writeFileSync(change, data);
        git('merge-file',dest,original,change);
        fs.unlinkSync(original);
        fs.unlinkSync(change);
      } else {
        if (product.includes(file)) assert(git('cat-file','blob',ancestor+':'+file).equals(fs.readFileSync(dest)),file);
        fs.writeFileSync(dest,data);
      }
      assert.equal(hash(dest),expected,file);
    }
    fs.writeFileSync(path.join(evidence,'pins.json'),JSON.stringify({base,print,ime,ancestor,menu,motion,guestFixtures,pinned},null,2));
    const chrome = ['ProgramFiles','ProgramFiles(x86)','LOCALAPPDATA'].map(k =>
      path.join(process.env[k] || '', 'Google','Chrome','Application','chrome.exe')).find(f => fs.existsSync(f));
    assert(chrome,'Windows Chrome required');
    function run(name,args) {
      const result = spawnSync(process.execPath,args,{cwd:stage,encoding:'utf8',timeout:900000,maxBuffer:10000000});
      const log = [result.stdout,result.stderr,result.error].join('\n').trim();
      fs.writeFileSync(path.join(evidence,name+'.log'),log);
      console.log('ASTRA8',name,result.status,log.slice(result.status === 0 ? -180 : -1000));
      return result.status === 0;
    }
    assert(run('translations',['tools/i18n-build.js']));
    // Additional automated WINDOWS-CHECKLIST.md rows outside astra4-signoff.
    console.log('ASTRA8 system motion',execFileSync(process.execPath,['-e',
      "const p=require('puppeteer-core');(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{const page=await b.newPage();console.log(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches))}finally{await b.close()}})()",chrome],{cwd:stage,encoding:'utf8',timeout:60000}).trim());
    const extra = ["bookmarks-ui","download-states","find","history","lazy-panels","media-sources","palette","panel-lifetime","reader","restore","shortcuts","site-info","site-zoom","speed-dial","tab-audio","tab-cleanup","tab-duplicate","tab-search-selection","translation-picker"];
    const failed = [];
    function check(name, args) {
      if (!run(name,args)) failed.push(name);
    }
    const build = path.join(stage,'build');
    if (fs.existsSync(build)) {
      for (const file of fs.readdirSync(build).filter(f => f.endsWith('.js'))) {
        check('syntax-'+file,['--check',path.join(build,file)]);
      }
    }
    // Resolve the previous two red checks first. Both are still required.
    assert(run('snapshot',['test/snapshot.js',chrome]),'snapshot failed');
    assert(run('speed-feedback',['test/speed-feedback.js',chrome]),'speed-feedback failed');
    for (const name of ['bookmarks','downloads']) check(name,['test/'+name+'.js']);
    for (const name of ['toolbar',...extra]) check(name,['test/'+name+'.js',chrome]);
    check('appearance-all',['test/appearance.js',chrome,'--all-languages']);
    check('legacy-visual',['test/visual-regression.js',chrome,path.join(evidence,'screens')]);
    // The unmodified checkout still contains the original #235 product here.
    check('performance',['test/performance.js',chrome,home,'11']);
    console.log('ASTRA8 performance',fs.readFileSync(path.join(evidence,'performance.log'),'utf8').slice(-1300));
    console.log('ASTRA8 additional failures',JSON.stringify(failed));
    const menuOK = run('menu-pointer',['test/menu-pointer.js',chrome]);
    // Use a separate, temporary test dependency. Never modify the app's lockfile.
    const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'astra8-axe-'));
    const npm = path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js');
    execFileSync(process.execPath,[npm,'install','--prefix',temp,'--ignore-scripts','--no-save',
      '--no-package-lock','--no-audit','--no-fund','axe-core@4.14.1'],{cwd:temp,timeout:120000});
    const axe = path.join(temp,'node_modules','axe-core','axe.min.js');
    const suite = path.join(evidence,'full');
    const fullOK = run('full',['test/astra4-signoff.js',suite,'--chrome='+chrome,'--axe='+axe,'--repeat=2']);
    const report = JSON.parse(fs.readFileSync(path.join(suite,'report.json'),'utf8'));
    for (const row of report.rows) {
      if (row.status !== 'pass' || ['browser-alert-contrast','browser-accessibility','browser-print-visual-evidence'].includes(row.name))
        console.log('ASTRA8',row.name,row.status,row.log ? fs.readFileSync(path.join(suite,row.log),'utf8').slice(-650) : row.reason);
    }
    const scans = fs.readFileSync(path.join(suite,'browser-accessibility.log'),'utf8');
    assert.match(scans,/checks: 40, failures: 0/);
    const out = path.join(suite,'visual');
    const read = file => JSON.parse(fs.readFileSync(path.join(out,file),'utf8'));
    const version = read('metadata.json').browser;
    console.log('ASTRA8',version);
    assert.match(version,/Chrome\/159\./);
    inventory(read('repeat-2/report.json'));
    assert(menuOK && fullOK && report.ok);
    assert.deepEqual(failed,[]);
    console.log('ASTRA8 160/160 matched with default rendering');
    for (const file of product) fs.copyFileSync(path.join(stage,file),path.join(home,file));
    fs.rmSync(stage,{recursive:true});
  }
  for (const file of product) {
    assert.equal(hash(path.join(home,file)),pinned[file][1]);
    console.log('ASTRA8 native candidate',file,pinned[file][1]);
  }
}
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
