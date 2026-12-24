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

// Verification only: exact #264 versus its predecessor, plus historical native fixture.
function historyReplay(){
 const {spawnSync}=require('child_process'),crypto=require('crypto');
 const evidence=path.join(ROOT,'evidence','history-reopen');fs.mkdirSync(evidence,{recursive:true});
 const chrome=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe')).find(p=>fs.existsSync(p));if(!chrome)throw Error('Missing Chrome');
 const hash=p=>{const b=Buffer.from(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n'));return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')};
 const expected={"history-ui.js":"35cedc94f0e8b64ab60ee9c43018d05a908448be","renderer.js":"a96b20bbe8fc5baf673078bbc366d9228d49ad7e","test/history-reopen.js":"039acb75e306e28905fcd662e8c469dde385fc17","test/history-reopen-baseline.js":"fa9bde2368271a238a754336de3fc9c87f7547a2","test/history-native.cjs":"5c7195a9ad5c646f10a45779b74fa13589f1ba24","test/history.js":"eac96d3c8b5ffb6bddff0ffb49d568968af2befa","test/history-ui.js":"3abe7e7b5559086f62cc6f2f301df730962b7537"};
 for(const [name,sha] of Object.entries(expected))if(hash(path.join(ROOT,name))!==sha)throw Error('Blob mismatch '+name);
 // Git for Windows may checkout text as CRLF; i18n-build parses raw LF-only lines.
 // Restore only the exact tracked translation input bytes, after checking the checkout is
 // identical apart from CRLF conversion. Do not edit dictionaries or waive the build gate.
 const git=(args)=>{const r=spawnSync('git',args,{cwd:ROOT,maxBuffer:32*1024*1024});if(r.status!==0||r.error)throw Error('Git input materialization: '+args.join(' ')+' '+r.stderr);return r.stdout};
 const inputs=git(['ls-files','-z','--','i18n-src']).toString('utf8').split('\0').filter(n=>n.endsWith('.txt'));
 if(inputs.length!==55||!inputs.includes('i18n-src/en.txt'))throw Error('Unexpected translation source count '+inputs.length);
 const inputEvidence=[];
 for(const name of inputs){
  const raw=git(['cat-file','blob','HEAD:'+name]),current=fs.readFileSync(path.join(ROOT,name));
  const sha=crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
  if(sha!==git(['rev-parse','HEAD:'+name]).toString().trim())throw Error('Translation raw hash mismatch '+name);
  if(!current.equals(raw)&&current.toString('utf8').replace(/\r\n/g,'\n')!==raw.toString('utf8'))throw Error('Unexpected translation content difference '+name);
  fs.writeFileSync(path.join(ROOT,name),raw);
  inputEvidence.push({name,sha,checkoutChanged:!current.equals(raw)});
 }
 fs.writeFileSync(path.join(evidence,'translation-inputs.json'),JSON.stringify(inputEvidence,null,2));
 console.log('Exact raw translation inputs '+inputs.length+', normalized checkout conversion '+inputEvidence.filter(x=>x.checkoutChanged).length);

 const baseline=path.join(ROOT,'.history-reopen-baseline');fs.mkdirSync(path.join(baseline,'test'),{recursive:true});fs.copyFileSync(path.join(ROOT,'test/history-reopen-baseline.js'),path.join(baseline,'history-ui.js'));fs.copyFileSync(path.join(ROOT,'renderer.js'),path.join(baseline,'renderer.js'));
 const meta={baseline:'edf5d67213961e9c6f7b380b3b1fa8d4eb161feb',candidate:'795fb418d0a99fe3b3a4c6bf321202853b12e3e9',chrome,os:os.version(),expected,results:[]};
 const cmds=[['baseline','model',['--test','--test-reporter=tap','test/history-reopen.js'],1,'# fail 2',{SULTAN_TEST_ROOT:baseline}],['patched','models',['--test','--test-reporter=tap','test/history-reopen.js'],0,'# pass 5',{}],['patched','i18n',['tools/i18n-build.js'],0,'',{}],['patched','native-history',['test/history-native.cjs'],0,'PASS all native history checks (real IPC and encrypted profile restart)',{}],['patched','history-browser',['test/history.js',chrome],0,'PASS history boundaries, duplicates, concurrent visit, failed write and memory-only deletion',{}],['patched','history-ui-browser',['test/history-ui.js',chrome],0,'PASS  local ranges, recent visit, 2,000-entry search, keyboard, confirmation scopes and immediate saves',{}]];
 for(const [lane,name,args,code,needle,env] of cmds){const t=Date.now(),r=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout:240000,maxBuffer:32*1024*1024,env:{...process.env,...env}});const pass=r.status===code&&!r.error&&(r.stdout||'').includes(needle);const out={lane,name,status:r.status,error:r.error?.message||null,pass,elapsedMs:Date.now()-t};meta.results.push(out);fs.writeFileSync(path.join(evidence,'summary.json'),JSON.stringify(meta,null,2));fs.writeFileSync(path.join(evidence,lane+'-'+name+'.log'),(r.stdout||'')+'\n'+(r.stderr||'')+'\n'+JSON.stringify(out));console.log('HISTORY_REPLAY',JSON.stringify(out));console.log(r.stdout||'');console.log(r.stderr||'');}
 return meta.results.every(x=>x.pass);
}
if(!process.env.SULTAN_SMOKE_EXE&&!historyReplay())process.exit(1);
// Hosted packaged-only persistence gate. Source/history replay above remains unchanged.
if(process.env.SULTAN_SMOKE_EXE){
 const {spawnSync}=require('child_process');
 const results=path.join(ROOT,'evidence','history-packaged-check.log');
 const checks=spawnSync(process.execPath,['--test','test/history-packaged-native-check.cjs'],{cwd:ROOT,encoding:'utf8',timeout:30000});
 fs.writeFileSync(results,(checks.stdout||'')+'\n'+(checks.stderr||''));
 console.log(checks.stdout||'');console.log(checks.stderr||'');
 if(checks.status!==0||checks.error)process.exit(1);
 const r=spawnSync(process.execPath,['test/history-packaged-native.cjs'],{cwd:ROOT,encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024});
 console.log(r.stdout||'');console.log(r.stderr||'');if(r.error)console.error(r.error.message);
 if(r.status!==0||r.error||!(r.stdout||'').includes('PACKAGED_HISTORY_COMPLETE '))process.exit(1);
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

