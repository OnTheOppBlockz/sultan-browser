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

function lifecycleVerification(){
  const {spawnSync}=require('node:child_process'),crypto=require('node:crypto');
  const output=path.join(ROOT,'evidence','lifecycle131');fs.mkdirSync(output,{recursive:true});
  const expected={"renderer.js":"a96b20bbe8fc5baf673078bbc366d9228d49ad7e","test/core-lifecycle.js":"97ee5ebd2070f923b7bee5f07a5b43c5cd4d2ce7","i18n-core.js":"2d30c8020b13de71a35e1ee4f680d2defccaec30","tools/i18n-build.js":"c91435d6c9196ae4da5d9a6486ffffa59090ff6b","test/i18n-completeness.js":"4058def5dddb6117ba72edfd3392a73208c211e5","test/i18n-line-endings.js":"1711fd91157d6ba689592f68d406225914f0b366"};
  const hash=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const git=args=>{const r=spawnSync('git',args,{cwd:ROOT,maxBuffer:16*1024*1024});if(r.status!==0)throw Error('Git object check '+args.join(' '));return r.stdout;};
  if(git(['rev-parse','HEAD~1']).toString().trim()!=='cb764b3d363d243c9e01f25edb6abcd180bb02e2'||git(['rev-parse','HEAD~2']).toString().trim()!=='edf5d67213961e9c6f7b380b3b1fa8d4eb161feb')throw Error('Wrong candidate or main parent');
  for(const [name,blob] of Object.entries(expected)){
    const raw=git(['show','HEAD:'+name]),work=fs.readFileSync(path.join(ROOT,name));
    if(hash(raw)!==blob||hash(Buffer.from(work.toString('utf8').replace(/\r\n/g,'\n')))!==blob)throw Error('Blob mismatch '+name);
  }
  const renderer=git(['show','HEAD:renderer.js']).toString('utf8');
  function stage(name,src){const dir=path.join(output,name);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'renderer.js'),src);return dir;}
  function mutate(src,from,to){if(src.split(from).length!==2)throw Error('Mutation is not unique: '+from);return src.replace(from,to);}
  const rows=[];
  const run=(name,args,verify,env=process.env,expectStatus=0)=>{
    const start=Date.now(),r=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout:240000,maxBuffer:16*1024*1024,windowsHide:true,env});
    const stdout=r.stdout||'',stderr=r.stderr||'';
    const row={name,status:r.status,error:r.error?.message||null,pass:r.status===expectStatus&&!r.error&&verify(stdout),elapsedMs:Date.now()-start};
    rows.push(row);fs.writeFileSync(path.join(output,name+'.log'),stdout+'\n'+stderr);fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({expected,rows},null,2));console.log('LIFECYCLE131_REPLAY',JSON.stringify(row));console.log(stdout);console.log(stderr);
  };
  const args=['--test','--test-reporter=tap','test/core-lifecycle.js'];
  const model=(name,dir,pass,fail,wanted=[])=>run(name,args,s=>new RegExp('^# pass '+pass+'$','m').test(s)&&new RegExp('^# fail '+fail+'$','m').test(s)&&s.split(/\r?\n/).filter(l=>l.startsWith('not ok ')).map(l=>Number(l.match(/^not ok (\d+)/)?.[1])).join(',')===wanted.join(','),{...process.env,SULTAN_TEST_ROOT:dir},fail?1:0);
  model('exact-lf',stage('raw-lf',renderer),5,0);
  model('exact-crlf',stage('raw-crlf',renderer.replace(/\n/g,'\r\n')),5,0);
  model('mutant-detached',stage('no-detach',mutate(renderer,'  drawerBody.replaceWith(next);','  /* deliberate isolated test-only mutation */')),1,4,[1,2,3,4]);
  model('mutant-duplicate',stage('duplicate-wake',mutate(renderer,'function wakeTab(t) {\n  if (!t.sleeping) return;','function wakeTab(t) {\n  if (!t.sleeping) { attachTabView(t, t.sleepUrl); return; }')),3,2,[2,3]);
  model('mutant-lazy',stage('stale-lazy',mutate(renderer,'if (body === drawerBody && !drawer.hidden) draw(body);','draw(body);')),4,1,[4]);
  run('line-endings',['--test','--test-reporter=tap','test/i18n-line-endings.js'],s=>/^# pass 4$/m.test(s)&&/^# fail 0$/m.test(s));
  run('catalogue-build',['tools/i18n-build.js'],s=>s.split(/\r?\n/).filter(l=>/^[\w-]+: \d+ texts$/.test(l)).length===54);
  run('catalogue-completeness',['test/i18n-completeness.js'],s=>s.split(/\r?\n/).filter(l=>/entries, 19 additions$/.test(l)).length===55);
  const diff=spawnSync('git',['diff','--exit-code','--','renderer.js','test/core-lifecycle.js','i18n','i18n-src'],{cwd:ROOT,encoding:'utf8'});const row={name:'product-catalogue-no-diff',status:diff.status,pass:diff.status===0&&!diff.stdout?.trim()&&!diff.error};rows.push(row);fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({expected,rows},null,2));console.log('LIFECYCLE131_REPLAY',JSON.stringify(row));if(!row.pass)console.log(diff.stdout,diff.stderr);
  return rows.length===9&&rows.every(r=>r.pass);
}
if(!process.env.SULTAN_SMOKE_EXE&&!lifecycleVerification())process.exit(1);

(async () => {
  let browser = null;
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-smoke-'));
  const packaged=process.env.SULTAN_SMOKE_EXE;
  const electron=packaged?path.resolve(packaged):require(path.join(ROOT,'node_modules','electron'));
  if(packaged&&!fs.statSync(electron).isFile())throw Error('Packaged executable missing');
  console.log('Smoke target: '+(packaged?'packaged app':'source app')+' on '+process.platform);
  const app = spawn(electron, [...(packaged?[]:[ROOT]), '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + ud], {
    env: { ...process.env, SULTAN_SKIP_TOUR: '1', SULTAN_FILTER_LISTS: 'http://localhost:' + PORT + '/list.txt' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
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
  // Real live guest and drawer lifecycle, not restore timing or heap measurement.
  await main.click('#btn-history');
  await main.waitForSelector('.history-controls',{visible:true,timeout:10000});
  await main.evaluate(()=>closePanel());
  const live=await main.evaluate(async()=>{
    const active=current(),guest=active.view,id=guest.getWebContentsId(),oldMuted=muted;
    const initial=document.querySelectorAll('webview').length;
    let stable=0,detached=0,closed=0,audio=0;
    try{
      for(let i=0;i<50;i++){
        document.getElementById('btn-history').click();
        if(panelName!=='history'||drawer.hidden)throw Error('History did not open at cycle '+i);
        const old=drawerBody;
        closePanel();
        if(!old.isConnected&&drawerBody!==old)detached++;
        if(drawer.hidden&&panelName===''&&panelCleanup===null&&panelRedraw===null)closed++;
        muted=i%2===0;applyAudio();
        await new Promise(resolve=>setTimeout(resolve,0));
        if(current()===active&&active.view===guest&&guest.isConnected&&guest.getWebContentsId()===id&&document.querySelectorAll('webview').length===initial)stable++;
        if(guest.isAudioMuted()===tabSilent(active))audio++;
      }
    }finally{muted=oldMuted;applyAudio();closePanel();}
    return {initial,stable,detached,closed,audio};
  });
  console.log('LIFECYCLE131_NATIVE',JSON.stringify(live));
  ok(live.initial===1&&live.stable===50,'native active guest identity survives 50 real History cycles');
  ok(live.detached===50,'native drawer bodies detached in 50/50 cycles');
  ok(live.closed===50,'native drawer cleanup and redraw state clear in 50/50 cycles');
  ok(live.audio===50,'native guest mute state agrees with production policy in 50/50 cycles');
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
