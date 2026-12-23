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
// A low-amplitude original synthetic tone solely to exercise real guest media events.
const pcm = Buffer.alloc(8000 * 8 * 2);
for (let i=0; i<pcm.length/2; i++) pcm.writeInt16LE(Math.round(600*Math.sin(2*Math.PI*330*i/8000)),i*2);
const wav = Buffer.alloc(44);
wav.write('RIFF',0); wav.writeUInt32LE(36+pcm.length,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(pcm.length,40);
const tone=Buffer.concat([wav,pcm]);
const server = http.createServer((req, res) => {
  if(req.url === '/tone.wav'){
    res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':tone.length,'Cache-Control':'no-store'});
    return res.end(tone);
  }
  if(['/track-a.html','/track-b.html'].includes(req.url)){
    const label=req.url.includes('-a')?'Native track A':'Native track B';
    res.writeHead(200,{'Content-Type':'text/html'});
    return res.end('<!doctype html><title>'+label+'</title><audio id="track" loop src="/tone.wav"></audio>');
  }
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
  // Actual guest video rate and localized feedback, not a mocked videoRun response.
  const speed = await main.evaluate(async () => {
    const rate = () => tabs[0].view.executeJavaScript('document.querySelector("video").playbackRate');
    const set = n => tabs[0].view.executeJavaScript('document.querySelector("video").playbackRate='+n);
    const first = await rate();
    const text = toastEl.textContent;
    const hint = text.includes(T('Slower (Alt+[)')) && text.includes(T('Faster (Alt+])')) && text.includes('×');
    await set(4); await changeSpeed(.25); const upper = await rate();
    await set(.25); await changeSpeed(-.25); const lower = await rate();
    await set(1);
    return {first,hint,upper,lower};
  });
  console.log('Native speed feedback: '+JSON.stringify(speed));
  ok(speed.first===1.25&&speed.hint,'actual guest speed change reports localized rate and both shortcuts');
  ok(speed.upper===4&&speed.lower===.25,'actual guest playback rate stays within 0.25×–4× bounds');
  await main.evaluate(() => newTab()); await sleep(1500);
  ok(await main.evaluate(() => tabs.length) === 2, 'a new tab opens');
  // Two real guest media elements play in background while a third tab is active.
  // Remove focus-driven mute only in this throwaway profile; retain background mute.
  const wait = async (label, fn, ms=15000) => {
    const until=Date.now()+ms;
    while(Date.now()<until){if(await fn())return;await sleep(100);}
    throw Error('Timed out waiting for '+label);
  };
  const loadTrack = async (i, label) => {
    const url='http://localhost:'+PORT+'/track-'+label+'.html';
    await main.evaluate(async ({i,url}) => {activate(tabs[i].id);await tabs[i].view.loadURL(url);},{i,url});
    await main.evaluate(i=>tabs[i].view.executeJavaScript(
      '(async()=>{const a=document.querySelector("audio"); await a.play(); return !a.paused;})()',true),i);
    await wait('playing native source '+label,()=>main.evaluate(i=>tabs[i].playing,i));
  };
  await main.evaluate(()=>{settings.blurOnFocusLoss=false;muted=false;applyAudio();});
  await loadTrack(0,'a');
  await loadTrack(1,'b');
  await main.evaluate(u=>newTab(u),'http://localhost:'+PORT+'/page.html');
  await wait('two real background mini-player sources',()=>main.evaluate(()=>{
    scanMini();return miniSources.length===2&&!miniNext.hidden&&tabs[0].view.isAudioMuted()&&tabs[1].view.isAudioMuted();
  }));
  const selected = await main.evaluate(()=>({id:miniSrc.id,title:miniSrc.title,pause:miniPlay.title===T('Pause')}));
  ok(selected.pause&&selected.title.includes('Native track'),'two real background media sources populate Next and Pause');
  await main.evaluate(()=>miniNext.click());
  const second=await main.evaluate(()=>({id:miniSrc.id,title:miniSrc.title,pause:miniPlay.title===T('Pause')}));
  ok(second.id!==selected.id&&second.pause&&second.title.includes('Native track'),'Next selects the other real playing guest');
  const guestPaused=id=>main.evaluate(id=>tabs.find(t=>t.id===id).view.executeJavaScript('document.querySelector("audio").paused'),id);
  await main.evaluate(()=>miniPlay.click());
  await wait('native selected guest pause',async()=>await guestPaused(second.id)&&await main.evaluate(()=>!miniBusy&&miniSrc.paused&&miniPlay.title===T('Play')));
  ok(!(await guestPaused(selected.id)),'mini-player Pause affects only selected guest; other remains playing');
  await main.evaluate(()=>miniPlay.click());
  await wait('native selected guest resume',async()=>!(await guestPaused(second.id))&&await main.evaluate(()=>!miniBusy&&!miniSrc.paused&&miniPlay.title===T('Pause')));
  ok(!(await guestPaused(selected.id)),'mini-player Play resumes selected guest and returns accurate Pause state');
  await main.evaluate(id=>{const t=tabs.find(t=>t.id===id);t.tabMuted=true;applyAudio();scanMini();},second.id);
  await wait('remove muted source',()=>main.evaluate(id=>miniNext.hidden&&miniSrc?.id===id,selected.id));
  ok(await guestPaused(second.id)===false,'muted source removed from mini-player without implicitly pausing its media');
  await main.evaluate(async ({id,url})=>{await tabs.find(t=>t.id===id).view.loadURL(url);},{id:selected.id,url:'http://localhost:'+PORT+'/page.html'});
  await wait('navigated source removed',()=>main.evaluate(()=>{scanMini();return miniEl.hidden&&miniSources.length===0;}));
  ok(true,'navigation drops old native media source; mini-player hides');
  await main.evaluate(async()=>{for(const t of tabs)try{await t.view.executeJavaScript('document.querySelectorAll("audio").forEach(a=>a.pause())');}catch{}});
  await main.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Smoke fav', url: 'https://example.com/' }); });

  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  ok(!!(await getPage('lock.html')) && !(await getPage('index.html')), 'locking closes the browser and shows the lock screen');
  main = await unlock(false);
  ok(!!main && await main.evaluate(() => favorites.some((f) => f.title === 'Smoke fav')), 'unlocking again works, and the encrypted favorites are still there');
  ok(errors.length === 0, 'no script errors in the browser window' + (errors.length ? ': ' + errors.join(' / ') : ''));

  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });

