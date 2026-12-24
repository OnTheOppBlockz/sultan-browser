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


 // Verification-only #273 native History replay on the exact #264 product.
function nativeHistoryReplay(){
 const {spawnSync}=require('child_process'),crypto=require('crypto');
 const evidence=path.join(ROOT,'evidence','history264');fs.mkdirSync(evidence,{recursive:true});
 const chrome=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe')).find(p=>fs.existsSync(p));if(!chrome)throw Error('Missing Chrome');
 const hash=p=>{const b=Buffer.from(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
 const expected={"test/history-native.cjs":"5c7195a9ad5c646f10a45779b74fa13589f1ba24","history-ui.js":"35cedc94f0e8b64ab60ee9c43018d05a908448be","test/history-reopen.js":"039acb75e306e28905fcd662e8c469dde385fc17","renderer.js":"a96b20bbe8fc5baf673078bbc366d9228d49ad7e","main.js":"2cd3f66524e7a53a35cff4961297ab2975df58e4","tools/i18n-build.js":"c91435d6c9196ae4da5d9a6486ffffa59090ff6b","test/i18n-completeness.js":"4058def5dddb6117ba72edfd3392a73208c211e5","test/i18n-line-endings.js":"1711fd91157d6ba689592f68d406225914f0b366","test/history.js":"eac96d3c8b5ffb6bddff0ffb49d568968af2befa","test/history-ui.js":"3abe7e7b5559086f62cc6f2f301df730962b7537"};
 for(const [name,sha] of Object.entries(expected))if(hash(path.join(ROOT,name))!==sha)throw Error('Blob mismatch '+name);
 const meta={product:'795fb418d0a99fe3b3a4c6bf321202853b12e3e9',harness:'2d3938c33d6ff1e606eae7fb80e8ab57d6c73abc',i18nTooling:'750f519265389dfe698efb7d621f00d93ff4b826',chrome,os:os.version(),expected,results:[]};
 const commands=[
  ['line-endings',process.execPath,['--test','--test-reporter=tap','test/i18n-line-endings.js'],s=>s.includes('# pass 4')&&s.includes('# fail 0')],
  ['model',process.execPath,['--test','--test-reporter=tap','test/history-reopen.js'],s=>s.includes('# pass 5')&&s.includes('# fail 0')],
  ['native',process.execPath,['test/history-native.cjs'],s=>['PASS same-turn reopen refresh','PASS encrypted deletion persists across lock/unlock','PASS encrypted deletion and surviving entry persist across process restart','PASS disabled retention permits memory-only deletion','PASS disabling retention wipes persisted history','PASS all native history checks'].every(x=>s.includes(x))],
  ['chrome-history',process.execPath,['test/history.js',chrome],s=>s.includes('PASS history boundaries')],
  ['chrome-ui',process.execPath,['test/history-ui.js',chrome],s=>s.includes('PASS  local ranges')],
  ['catalogue-build',process.execPath,['tools/i18n-build.js'],s=>s.split(/\r?\n/).filter(l=>/^[\w-]+: \d+ texts$/.test(l)).length===54],
  ['catalogue-completeness',process.execPath,['test/i18n-completeness.js'],s=>s.split(/\r?\n/).filter(l=>/entries, 19 additions$/.test(l)).length===55],
  ['catalogue-no-diff','git',['diff','--exit-code','--','i18n','i18n-src'],s=>!s.trim()]
 ];
 for(const [name,exe,args,verify] of commands){const start=Date.now(),r=spawnSync(exe,args,{cwd:ROOT,encoding:'utf8',timeout:240000,maxBuffer:16*1024*1024});const stdout=r.stdout||'',stderr=r.stderr||'';const out={name,status:r.status,error:r.error?.message||null,pass:r.status===0&&!r.error&&verify(stdout),elapsedMs:Date.now()-start};meta.results.push(out);fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(meta,null,2));fs.writeFileSync(path.join(evidence,name+'.log'),stdout+'\n'+stderr+'\n'+JSON.stringify(out));console.log('HISTORY264_REPLAY',JSON.stringify(out));console.log(stdout);console.log(stderr);}
 return meta.results.every(x=>x.pass);
}
if(!process.env.SULTAN_SMOKE_EXE&&!nativeHistoryReplay())process.exit(1);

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

