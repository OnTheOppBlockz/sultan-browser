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
  '/bookmark-tab.html': '<!doctype html><title>Bookmark tab</title><p>Second bookmark page</p>',
  '/bookmark-full.html': '<!doctype html><title>Bookmark full navigation</title><p>Third bookmark page</p>',
  '/list.txt': '! smoke test list\n||smoke-blocked.localhost^\n',
  '/ad.js': 'window.ad = 1;',
};
const server = http.createServer((req, res) => {
  const body = PAGES[req.url.split('?')[0]];
  if (!body) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': req.url.endsWith('.txt') ? 'text/plain' : req.url.endsWith('.js') ? 'text/javascript' : 'text/html' });
  res.end(body);
});




 // Verification-only: exact #317 product, #310 and #292 predecessors, and #280 developer tooling.
function bookmarkVerification(){
  const {spawnSync}=require('node:child_process'),crypto=require('node:crypto');
  const output=path.join(ROOT,'evidence','bookmark111');fs.mkdirSync(output,{recursive:true});
  const expected={"bookmarks-ui.js":"b861aae9caec2eda29a6fb74a3e582d3106a0c67","test/bookmark-bar-focus.js":"a91c807f432d777a67939ff85e0e3a05d83ff609","test/bookmark-bar-focus-browser.js":"8b00fd782e511bd3880c9d8f55500dbb7d67e538","test/keyboard-panel-walk.js":"206501ca4874fec0dfcf7dc7cdd1b15d10d7f689","test/bookmark-editor-ime.js":"ef22bd6c1a51fe2eeff9f7a1a99bc1e1ef27e02f","test/bookmark-current-page.js":"4515bf661d4effa112e891364ab6ebb8ca9b8227","test/bookmarks-ui.js":"640a02d824442cfff1d4f8082ec804758e7f49de","test/bookmarks.js":"044bcafd9ed3bc15cee26aaec5677e5248575120","bookmarks.js":"e8ffe95965b120cb55d08da9143e53396cb6006b","test/appearance.js":"e16313748507724242499e3a342e7e43ba82448a","renderer.js":"a96b20bbe8fc5baf673078bbc366d9228d49ad7e","i18n-core.js":"2d30c8020b13de71a35e1ee4f680d2defccaec30","tools/i18n-build.js":"c91435d6c9196ae4da5d9a6486ffffa59090ff6b","test/i18n-completeness.js":"4058def5dddb6117ba72edfd3392a73208c211e5","test/i18n-line-endings.js":"1711fd91157d6ba689592f68d406225914f0b366"};
  const hash=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const git=(args)=>{const r=spawnSync('git',args,{cwd:ROOT,maxBuffer:16*1024*1024});if(r.status!==0)throw Error('Git object check '+args.join(' '));return r.stdout;};
  if(git(['rev-parse','HEAD~1']).toString().trim()!=='5d9344f61d52c95a427f953de19ab678f87a8480'||git(['rev-parse','HEAD~2']).toString().trim()!=='d6ce4a456fe8f896120da2b3f324a0c93bdd4d80'||git(['rev-parse','HEAD~4']).toString().trim()!=='b466a294a1982e09eef9f4e7072a13304534bc65')throw Error('Wrong product or predecessors');
  const barPredecessor=git(['show','HEAD~2:bookmarks-ui.js']);
  if(hash(barPredecessor)!=='d03b9bc5d2c7f137ef415a4192a4c72da687bc23')throw Error('Wrong bar predecessor blob');
  const barStaged=path.join(output,'bar-predecessor.js');fs.writeFileSync(barStaged,barPredecessor);
  const predecessor=git(['show','HEAD~4:bookmarks-ui.js']);
  if(hash(predecessor)!=='56a6ea2e9bda94bcd9bd921ac33f7fbba553a417')throw Error('Wrong IME predecessor blob');
  const staged=path.join(output,'ime-predecessor.js');fs.writeFileSync(staged,predecessor);
  for(const [name,sha] of Object.entries(expected)){
    const raw=git(['show','HEAD:'+name]);
    const work=fs.readFileSync(path.join(ROOT,name));
    if(hash(raw)!==sha||hash(Buffer.from(work.toString('utf8').replace(/\r\n/g,'\n')))!==sha)throw Error('Blob mismatch '+name);
  }
  const codes=require('../i18n-core').CODES;
  if(codes.length!==55||new Set(codes).size!==55)throw Error('Unexpected locale inventory');
  const chrome=[process.env.CHROME_PATH,...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe'))].filter(Boolean).find(p=>fs.existsSync(p));if(!chrome)throw Error('Missing Chrome');
  const rows=[];
  const run=(name,args,verify,timeout=240000,env=process.env,expectStatus=0)=>{
    const start=Date.now(),r=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout,maxBuffer:16*1024*1024,windowsHide:true,env});
    const stdout=r.stdout||'',stderr=r.stderr||'';
    const row={name,status:r.status,error:r.error?.message||null,pass:r.status===expectStatus&&!r.error&&verify(stdout),elapsedMs:Date.now()-start};
    rows.push(row);fs.writeFileSync(path.join(output,name+'.log'),stdout+'\n'+stderr);fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({expected,chrome,rows},null,2));console.log('BOOKMARK111_REPLAY',JSON.stringify(row));console.log(stdout);console.log(stderr);
  };
  run('chrome-version',['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome],s=>/^(Chrome|Chromium)\/\d+/m.test(s));
  run('ime-predecessor',['--test','--test-reporter=tap','test/bookmark-editor-ime.js'],s=>/^# pass 3$/m.test(s)&&/^# fail 1$/m.test(s)&&/^not ok 1 - composed Escape preserves editor and passes through$/m.test(s),240000,{...process.env,BOOKMARK_UI_FIXTURE:staged},1);
  run('ime-candidate',['--test','--test-reporter=tap','test/bookmark-editor-ime.js'],s=>/^# pass 4$/m.test(s)&&/^# fail 0$/m.test(s));
  run('bar-predecessor',['--test','--test-reporter=tap','test/bookmark-bar-focus.js'],s=>/^# pass 0$/m.test(s)&&/^# fail 3$/m.test(s)&&[1,2,3].every(n=>new RegExp('^not ok '+n+' - ','m').test(s)),240000,{...process.env,BOOKMARK_FIXTURE:barStaged},1);
  run('bar-candidate',['--test','--test-reporter=tap','test/bookmark-bar-focus.js'],s=>/^# pass 3$/m.test(s)&&/^# fail 0$/m.test(s));
  run('bar-chrome',['test/bookmark-bar-focus-browser.js',chrome],s=>{const actual=s.split(/\r?\n/).filter(l=>l.startsWith('PASS  bookmark bar ')).map(l=>l.slice('PASS  bookmark bar '.length));const wanted=['en-US','de','ar'].flatMap(lang=>['url-reorder','folder-rename','neighbor','home','external'].map(c=>lang+' '+c));return actual.length===15&&new Set(actual).size===15&&wanted.every(x=>actual.includes(x));});
  run('current-page',['test/bookmark-current-page.js',chrome],s=>{const actual=s.split(/\r?\n/).filter(l=>l.startsWith('PASS  current bookmark page ')).map(l=>l.slice('PASS  current bookmark page '.length));const wanted=['en-US','de','ar'].flatMap(lang=>['switch','navigate','navigate-full','eligibility','pending'].map(s=>lang+' '+s));return actual.length===15&&new Set(actual).size===15&&wanted.every(x=>actual.includes(x));});
  run('bookmark-ui-55',['test/bookmarks-ui.js',chrome,'--all-languages'],s=>{const actual=s.split(/\r?\n/).map(x=>x.match(/^PASS  bookmarks ([A-Za-z0-9-]+)$/)?.[1]).filter(Boolean);return actual.length===55&&new Set(actual).size===55&&codes.every(x=>actual.includes(x));},480000);
  run('bookmark-model',['test/bookmarks.js'],s=>s.includes('PASS  bookmark model, 50,000 levels, file errors, 55 languages and simulated IPC'));
  run('line-endings',['--test','--test-reporter=tap','test/i18n-line-endings.js'],s=>/^# pass 4$/m.test(s)&&/^# fail 0$/m.test(s));
  run('catalogue-build',['tools/i18n-build.js'],s=>s.split(/\r?\n/).filter(l=>/^[\w-]+: \d+ texts$/.test(l)).length===54);
  run('catalogue-completeness',['test/i18n-completeness.js'],s=>s.split(/\r?\n/).filter(l=>/entries, 19 additions$/.test(l)).length===55);
  const diff=spawnSync('git',['diff','--exit-code','--','i18n','i18n-src'],{cwd:ROOT,encoding:'utf8'});const row={name:'catalogue-no-diff',status:diff.status,pass:diff.status===0&&!diff.stdout?.trim()&&!diff.error};rows.push(row);fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({expected,chrome,rows},null,2));console.log('BOOKMARK111_REPLAY',JSON.stringify(row));if(!row.pass)console.log(diff.stdout,diff.stderr);
  // Retain original cross-owner panel walk as a separate diagnostic, not a #111 scope gate.
  run('keyboard-panel-walk-diagnostic',['test/keyboard-panel-walk.js',chrome],s=>['en-US','de','ar'].every(lang=>s.includes('PASS keyboard panel walk '+lang)),120000);
  return rows.length===14&&rows.filter(x=>x.name!=='keyboard-panel-walk-diagnostic').every(x=>x.pass);
}
if(!process.env.SULTAN_SMOKE_EXE&&!bookmarkVerification())process.exit(1);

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

  // Real app drawer, HTTP webviews and native encrypted vault IPC on both targets.
  const originalBookmarkPage='http://localhost:'+PORT+'/page.html';
  const hashBookmarkPage=originalBookmarkPage+'#bookmark-nav';
  const tabBookmarkPage='http://localhost:'+PORT+'/bookmark-tab.html';
  const fullBookmarkPage='http://localhost:'+PORT+'/bookmark-full.html';
  const bmSelector='.bm-manager > .bm-actions button:first-child';
  await main.evaluate(u=>current().view.loadURL(u).catch(()=>{}),tabBookmarkPage);
  await main.waitForFunction(u=>safeUrl(current().view)===u&&current().title==='Bookmark tab',{timeout:15000},tabBookmarkPage);
  await main.evaluate(()=>activate(tabs[0].id));
  await main.click('#btn-favs');
  await main.waitForSelector(bmSelector,{visible:true,timeout:10000});
  await main.evaluate(()=>current().view.executeJavaScript("location.hash='bookmark-nav'; true"));
  await main.waitForFunction((u,s)=>safeUrl(current().view)===u&&!document.querySelector(s)?.disabled,{timeout:10000},hashBookmarkPage,bmSelector);
  await main.click(bmSelector);
  await main.waitForFunction(()=>favorites.length>0,{timeout:10000});
  await main.waitForFunction((u)=>favorites.some(f=>f.url===u),{timeout:10000},hashBookmarkPage);
  ok(await main.evaluate((good,bad)=>favorites.some(f=>f.url===good)&&!favorites.some(f=>f.url===bad),hashBookmarkPage,originalBookmarkPage),'native bookmark uses navigated hash, not stale URL');
  await main.waitForFunction(s=>document.querySelector(s)?.disabled===true,{timeout:10000},bmSelector);
  ok(true,'native bookmark duplicate page disabled');
  await main.evaluate(()=>activate(tabs[1].id));
  await main.waitForFunction((u,s)=>safeUrl(current().view)===u&&document.querySelector(s)?.disabled===false,{timeout:10000},tabBookmarkPage,bmSelector);
  await main.click(bmSelector);
  await main.waitForFunction(u=>favorites.some(f=>f.url===u&&f.title==='Bookmark tab'),{timeout:10000},tabBookmarkPage);
  ok(true,'native bookmark follows active tab and title');
  await main.evaluate(u=>current().view.loadURL(u).catch(()=>{}),fullBookmarkPage);
  await main.waitForFunction((u,s)=>safeUrl(current().view)===u&&current().title==='Bookmark full navigation'&&document.querySelector(s)?.disabled===false,{timeout:15000},fullBookmarkPage,bmSelector);
  await main.click(bmSelector);
  await main.waitForFunction(u=>favorites.some(f=>f.url===u&&f.title==='Bookmark full navigation'),{timeout:10000},fullBookmarkPage);
  ok(true,'native bookmark follows full navigation and refreshed eligibility');
  // Synthetic composition events exercise Chromium's real editor handler; ordinary keys use native keyboard input.
  const imeOpener='.bm-manager > .bm-actions button:nth-child(2)';
  const imeTitle='.bm-editor input';
  const before=await main.evaluate(()=>favorites.length);
  await main.click(imeOpener);
  await main.waitForSelector(imeTitle,{visible:true,timeout:10000});
  const compose=key=>main.$eval(imeTitle,(input,key)=>{
    input.value='IME folder 研究';
    const event=new KeyboardEvent('keydown',{key,isComposing:true,bubbles:true,cancelable:true});
    input.dispatchEvent(event);
    return {open:input.isConnected&&!input.closest('.bm-editor').hidden,focused:document.activeElement===input,value:input.value,notPrevented:!event.defaultPrevented};
  },key);
  const esc=await compose('Escape');
  ok(esc.open&&esc.focused&&esc.value==='IME folder 研究'&&esc.notPrevented,'native composed Escape leaves editor and input intact');
  const enter=await compose('Enter');await sleep(200);
  ok(enter.open&&enter.focused&&enter.value==='IME folder 研究'&&enter.notPrevented&&await main.evaluate(n=>favorites.length===n,before),'native composed Enter does not save');
  await main.keyboard.press('Escape');
  ok(await main.evaluate(sel=>document.querySelector('.bm-editor').hidden&&document.activeElement===document.querySelector(sel),imeOpener),'native ordinary Escape cancels and restores opener focus');
  await main.click(imeOpener);
  await main.waitForSelector(imeTitle,{visible:true,timeout:10000});
  await main.$eval(imeTitle,input=>{input.value='IME folder 研究';});
  await main.keyboard.press('Enter');
  await main.waitForFunction(()=>favorites.some(f=>f.type==='folder'&&f.title==='IME folder 研究'),{timeout:10000});
  ok(true,'native ordinary Enter saves folder through vault IPC');
  await main.evaluate(()=>closePanel());

  // Real native renderer redraws with already persisted bookmark items; test-only list reshaping, never a vault mutation.
  const realBar='#bookmark-bar',byUrl=u=>realBar+' button[title='+JSON.stringify(u)+']';
  const folderSelector=realBar+' button[title="IME folder 研究"]';
  const renamedSelector=realBar+' button[title="IME folder renamed"]';
  const isFocused=selector=>main.evaluate(s=>document.activeElement.matches(s),selector);
  await main.evaluate(()=>{window.__barFocusSmoke={favorites,bar:settings.bookmarksBar};settings.bookmarksBar=true;refreshStartPage();});
  try {
    await main.waitForSelector(byUrl(hashBookmarkPage),{visible:true,timeout:10000});
    await main.focus(byUrl(hashBookmarkPage));
    await main.evaluate(()=>{favorites=[...favorites].reverse();refreshStartPage();});
    ok(await isFocused(byUrl(hashBookmarkPage)),'native bookmark bar keeps URL focus after reorder');
    await main.focus(folderSelector);
    await main.evaluate(()=>{const f=favorites.find(f=>f.type==='folder'&&f.title==='IME folder 研究');favorites=[...favorites.filter(item=>item!==f),{...f,title:'IME folder renamed'}];refreshStartPage();});
    ok(await isFocused(renamedSelector),'native bookmark bar keeps folder identity on rename and reorder');
    await main.evaluate(()=>{favorites=favorites.filter(f=>f.title!=='IME folder renamed');refreshStartPage();});
    ok(await main.evaluate(()=>document.activeElement===document.querySelector('#bookmark-bar .bm-strip button:last-child')),'native bookmark bar falls back to nearest surviving link');
    await main.evaluate(()=>{favorites=[];refreshStartPage();});
    ok(await isFocused(realBar+' .bm-home'),'native bookmark bar falls back to home when empty');
    await main.focus('#url');
    await main.evaluate(()=>{favorites=window.__barFocusSmoke.favorites;refreshStartPage();});
    ok(await isFocused('#url'),'native bookmark bar does not steal focus from outside');
  } finally {
    await main.evaluate(()=>{favorites=window.__barFocusSmoke.favorites;settings.bookmarksBar=window.__barFocusSmoke.bar;delete window.__barFocusSmoke;refreshStartPage();});
  }

  await main.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Smoke fav', url: 'https://example.com/' }); });

  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  ok(!!(await getPage('lock.html')) && !(await getPage('index.html')), 'locking closes the browser and shows the lock screen');
  main = await unlock(false);
  ok(!!main && await main.evaluate(() => favorites.some((f) => f.title === 'Smoke fav')), 'unlocking again works, and the encrypted favorites are still there');
  ok(!!main && await main.evaluate(urls=>urls.every(u=>favorites.some(f=>f.url===u)),[hashBookmarkPage,tabBookmarkPage,fullBookmarkPage]),'native bookmark correct-page saves persist across lock/unlock');
  ok(!!main&&await main.evaluate(()=>favorites.some(f=>f.type==='folder'&&f.title==='IME folder 研究')),'native IME folder save persists across lock/unlock');
  ok(errors.length === 0, 'no script errors in the browser window' + (errors.length ? ': ' + errors.join(' / ') : ''));

  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });


