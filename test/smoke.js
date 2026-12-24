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




 // Verification only: exact #308 clean theme-state port.
function themeVerification(){
  const {spawnSync}=require('node:child_process'),crypto=require('node:crypto');
  const output=path.join(ROOT,'evidence','theme-state308');fs.mkdirSync(output,{recursive:true});
  const expected={'theme.js':'931cbdf4c8d8e2cf351d2ead08f4cc753150226f','test/theme-state.js':'9c12239e35e95b3ef2be00aaf6a4964e79621124','test/theme-state-browser.js':'1c2eba72f4ef843d451ce599a1cc4f1b323df497'};
  const hash=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const git=args=>{const r=spawnSync('git',args,{cwd:ROOT,maxBuffer:16*1024*1024});if(r.status!==0)throw Error('Git object check '+args.join(' '));return r.stdout;};
  if(git(['rev-parse','HEAD~2']).toString().trim()!=='0454d003a568195c61566025005fedff41b23857')throw Error('Wrong product parent');
  if(git(['rev-parse','HEAD~5']).toString().trim()!=='edf5d67213961e9c6f7b380b3b1fa8d4eb161feb')throw Error('Wrong baseline');
  for(const [name,sha] of Object.entries(expected)){
    const raw=git(['show','HEAD:'+name]),work=fs.readFileSync(path.join(ROOT,name));
    if(hash(raw)!==sha||hash(Buffer.from(work.toString('utf8').replace(/\r\n/g,'\n')))!==sha)throw Error('Blob mismatch '+name);
  }
  const chrome=[process.env.CHROME_PATH,...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe'))].filter(Boolean).find(p=>fs.existsSync(p));if(!chrome)throw Error('Missing Chrome');
  const rows=[];
  const run=(name,args,verify,env=process.env)=>{
    const start=Date.now(),r=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout:240000,maxBuffer:16*1024*1024,env,windowsHide:true});
    const stdout=r.stdout||'',stderr=r.stderr||'';
    const row={name,status:r.status,error:r.error?.message||null,pass:!r.error&&verify(r.status,stdout,stderr),elapsedMs:Date.now()-start};
    rows.push(row);fs.writeFileSync(path.join(output,name+'.log'),stdout+'\n'+stderr);fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({expected,chrome,rows},null,2));console.log('THEME308_REPLAY',JSON.stringify(row));console.log(stdout);console.log(stderr);
  };
  run('chrome-version',['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome],(c,s)=>c===0&&/^(Chrome|Chromium)\/\d+/m.test(s));
  const stage=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-theme-baseline-'));
  try{
    const old=git(['show','HEAD~5:theme.js']);if(hash(old)!=='f495fbe72379749ae1db170f32b65c8dc2ce6609')throw Error('Wrong baseline theme.js bytes');
    fs.writeFileSync(path.join(stage,'theme.js'),old);fs.mkdirSync(path.join(stage,'test'));fs.writeFileSync(path.join(stage,'test','theme-state.js'),git(['show','HEAD:test/theme-state.js']));
    run('baseline-model',[path.join(stage,'test','theme-state.js')],(c,s,e)=>c===1&&e.includes("Cannot read properties of undefined (reading 'color')"));
    run('baseline-browser',['test/theme-state-browser.js',chrome],(c,s,e)=>c===1&&s.split(/\r?\n/).filter(l=>l.startsWith('PASS theme state ')).length===1&&s.includes('PASS theme state valid-persistence')&&e.split(/\r?\n/).filter(l=>l.startsWith('FAIL theme state ')).length===2&&['invalid-boot','invalid-arguments'].every(n=>e.includes('FAIL theme state '+n+':')),{...process.env,THEME_FIXTURE:path.join(stage,'theme.js')});
  }finally{fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:500});}
  run('patched-model',['test/theme-state.js'],(c,s)=>c===0&&s.includes('PASS invalid saved index recovery, 13 stable accent indices and custom color persistence'));
  run('patched-browser',['test/theme-state-browser.js',chrome],(c,s)=>c===0&&['invalid-boot','valid-persistence','invalid-arguments'].every(n=>s.includes('PASS theme state '+n))&&s.split(/\r?\n/).filter(l=>l.startsWith('PASS theme state ')).length===3);
  return rows.length===5&&rows.every(x=>x.pass);
}
if(!process.env.SULTAN_SMOKE_EXE&&!themeVerification())process.exit(1);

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

  // Actual live shell theme and localStorage (disposable native smoke profile).
  const themeState=await main.evaluate(()=>{
    const t=SultanTheme,root=document.documentElement;
    const values=['sultan-theme','sultan-theme-custom'].map(key=>[key,localStorage.getItem(key)]);
    const oldCustom=t.ACCENTS[8].color,oldStyle=root.getAttribute('style');
    try{
      const bad=['Infinity','-Infinity','1.5','-2.2','NaN','garbage','','9007199254740992'];
      const recovery=bad.every(value=>{localStorage.setItem('sultan-theme',value);const index=t.saved();if(index!==0)return false;t.apply(t.ACCENTS[index]);return getComputedStyle(root).getPropertyValue('--accent').trim()===t.ACCENTS[0].color;});
      const presets=t.ACCENTS.length===13&&t.CUSTOM_INDEX===8&&t.ACCENTS.every((accent,i)=>{t.save(i);t.apply(t.ACCENTS[t.saved()]);return t.saved()===i&&getComputedStyle(root).getPropertyValue('--accent').trim()===accent.color;});
      const accepted=t.setCustom('#123456');t.save(8);t.apply(t.ACCENTS[t.saved()]);
      const rejected=[null,123,['#654321'],{toString:()=> '#654321'},'#xyzxyz'].every(v=>t.setCustom(v)===false);
      const custom=accepted&&rejected&&t.ACCENTS[8].color==='#123456'&&localStorage.getItem('sultan-theme-custom')==='#123456'&&t.saved()===8&&getComputedStyle(root).getPropertyValue('--accent').trim()==='#123456';
      return {recovery,presets,custom};
    }finally{
      t.setCustom(oldCustom);
      for(const [key,value] of values){if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}
      if(oldStyle===null)root.removeAttribute('style');else root.setAttribute('style',oldStyle);
    }
  });
  console.log('NATIVE_THEME_REPLAY',JSON.stringify(themeState));
  ok(themeState.recovery,'native malformed stored indices recover to default accent');
  ok(themeState.presets,'native all 13 accent indices and computed CSS remain stable');
  ok(themeState.custom,'native valid custom accent persists and non-string colors are rejected');

  await main.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Smoke fav', url: 'https://example.com/' }); });

  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  ok(!!(await getPage('lock.html')) && !(await getPage('index.html')), 'locking closes the browser and shows the lock screen');
  main = await unlock(false);
  ok(!!main && await main.evaluate(() => favorites.some((f) => f.title === 'Smoke fav')), 'unlocking again works, and the encrypted favorites are still there');
  ok(errors.length === 0, 'no script errors in the browser window' + (errors.length ? ': ' + errors.join(' / ') : ''));

  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });


