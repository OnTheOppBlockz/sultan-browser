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
  // Disposable native fixture: actual shipping guest preload, PiP bootstrap,
  // Win32 adapter, and shell preference bridge. No physical display movement.
  let rememberedPiP = null;
  if (process.platform === 'win32') {
    try {
      const entered=await main.evaluate(()=>tabs[0].view.executeJavaScript(`(async()=>{
        const v=document.getElementById('v'), c=document.createElement('canvas');
        c.width=640;c.height=360; const ctx=c.getContext('2d');
        window.__pipFixture={c, timer:setInterval(()=>{ctx.fillStyle='#336699';ctx.fillRect(0,0,640,360);},75)};
        v.muted=true;v.srcObject=c.captureStream(12);await v.play();
        const p=await v.requestPictureInPicture();
        return {active:document.pictureInPictureElement===v,width:p.width,height:p.height};
      })()`,true));
      console.log('Native PiP entry: '+JSON.stringify(entered));
      ok(entered.active && entered.width>0 && entered.height>0,'native guest enters actual video picture-in-picture');
      for(let i=0;i<30 && !rememberedPiP;i++) {
        await sleep(150);
        rememberedPiP=await main.evaluate(()=>{try{const p=JSON.parse(localStorage.getItem('sultan-pip-size'));return p&&p.width>0&&p.height>0?p:null;}catch{return null;}});
      }
      console.log('Native PiP dimensions stored: '+JSON.stringify(rememberedPiP));
      ok(!!rememberedPiP,'native Win32 adapter writes remembered dimensions through shipping preload');
      const exited = await main.evaluate(()=>tabs[0].view.executeJavaScript(`(async()=>{
        if(document.pictureInPictureElement)await document.exitPictureInPicture();
        return document.pictureInPictureElement===null;
      })()`));
      ok(exited,'native PiP exit is confirmed by guest');
    } catch(e) {ok(false,'native PiP fixture: '+e.message);}
    finally {
      await main.evaluate(()=>tabs[0].view.executeJavaScript(`(async()=>{
        if(document.pictureInPictureElement)await document.exitPictureInPicture();
        const v=document.getElementById('v');v.pause();v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null;
        if(window.__pipFixture)clearInterval(window.__pipFixture.timer);
      })()`).catch(()=>{}));
    }
  }
  await main.evaluate(() => newTab()); await sleep(1500);
  ok(await main.evaluate(() => tabs.length) === 2, 'a new tab opens');
  if(process.platform==='win32') {
    try {
      // Explicitly remove focus-based mute from this synthetic profile only so
      // real webview mute reads test each requested source of mute independently.
      const states=await main.evaluate(()=>{
        settings.blurOnFocusLoss=false;muted=false;
        const a=tabs[0], b=tabs[1];
        activate(b.id);applyAudio(); const background=a.view.isAudioMuted();
        activate(a.id); const active=a.view.isAudioMuted();
        a.tabMuted=true;applyAudio();const perTab=a.view.isAudioMuted();
        a.tabMuted=false;applyAudio();const cleared=a.view.isAudioMuted();
        muted=true;applyAudio();const global=a.view.isAudioMuted();
        muted=false;applyAudio();const restored=a.view.isAudioMuted();
        activate(b.id);const sleepy=sleepTab(a);
        return {background, active, perTab, cleared, global, restored, sleepy};
      });
      console.log('Native guest mute states: '+JSON.stringify(states));
      ok(states.background&&!states.active&&states.perTab&&!states.cleared&&states.global&&!states.restored,'native guest mute follows active tab, per-tab and global toggles');
      await sleep(500);
      ok(states.sleepy&&await main.evaluate(()=>tabs[0].sleeping&&tabs[0].view.isAudioMuted()),'sleeping background guest remains muted');
      await main.evaluate(()=>activate(tabs[0].id));
      for(let i=0;i<30;i++){
        if(await main.evaluate(()=>!tabs[0].sleeping&&tabs[0].view.getURL().includes('/page.html')&&!tabs[0].view.isAudioMuted()).catch(()=>false))break;
        await sleep(150);
      }
      ok(await main.evaluate(()=>!tabs[0].sleeping&&tabs[0].view.getURL().includes('/page.html')&&!tabs[0].view.isAudioMuted()),'waking and reactivating the native guest restores its URL and audio mute state');
    } catch(e) {ok(false,'native guest mute fixture: '+e.message);}
  }
  await main.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Smoke fav', url: 'https://example.com/' }); });

  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  ok(!!(await getPage('lock.html')) && !(await getPage('index.html')), 'locking closes the browser and shows the lock screen');
  main = await unlock(false);
  ok(!!main && await main.evaluate(() => favorites.some((f) => f.title === 'Smoke fav')), 'unlocking again works, and the encrypted favorites are still there');
  if(process.platform==='win32' && rememberedPiP) {
    const after=await main.evaluate(()=>{try{return JSON.parse(localStorage.getItem('sultan-pip-size'));}catch{return null;}});
    ok(after?.width===rememberedPiP.width&&after?.height===rememberedPiP.height,'PiP dimensions persist across actual lock and unlock');
  }
  ok(errors.length === 0, 'no script errors in the browser window' + (errors.length ? ': ' + errors.join(' / ') : ''));

  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });

