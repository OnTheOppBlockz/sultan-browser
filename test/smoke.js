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




 // Verification-only: #306 exact #106 payload stack on #302 and #300.
function payloadVerification(){
  const {spawnSync}=require('node:child_process'),crypto=require('node:crypto');
  const output=path.join(ROOT,'evidence','payload306');fs.mkdirSync(output,{recursive:true});
  const expected={"start.js":"0f4b5b1112abdaecc4d90d108861d7ea6490cf8b","test/start-payload.js":"daf87804756c5111c02716880a7f5f2a5f2bd317","test/start-payload-browser.js":"e1cddfe950b1e5e28384f472f8e89a6779c347e3","test/start-recent-focus.js":"26782e70da81ad3f35610fd0b5f1d9396d7f6d7c","test/start-recent-focus-browser.js":"4c39abbcee282e67154295fe03f05cc19c0ee058","test/start-dial-focus.js":"b967a5bf5a37780080193ca5c4365c90fda94e63","test/start-dial-focus-browser.js":"7384c8872341f584dcc22a21534021a092c840b2","start.html":"f4f4eb4bc52b1ae783af4306dc451303cedc1c81","i18n-core.js":"2d30c8020b13de71a35e1ee4f680d2defccaec30","i18n-dom.js":"4d802d19439ed6ad423d67ac03850b821b11dcad","ui-access.js":"5730dc1c34ebab310120ea60079e9ba737db7c4c","renderer.js":"a96b20bbe8fc5baf673078bbc366d9228d49ad7e","guest-preload.js":"1cfc20b21ba89a88fdb6f77c470f8f8bd44b5b81","tools/i18n-build.js":"c91435d6c9196ae4da5d9a6486ffffa59090ff6b","test/i18n-completeness.js":"4058def5dddb6117ba72edfd3392a73208c211e5","test/i18n-line-endings.js":"1711fd91157d6ba689592f68d406225914f0b366"};
  const hash=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const git=(args)=>{const r=spawnSync('git',args,{cwd:ROOT,maxBuffer:16*1024*1024});if(r.status!==0)throw Error('Git object check '+args.join(' '));return r.stdout;};
  if(git(['cat-file','-p','HEAD']).toString().split(/\r?\n/).find(l=>l.startsWith('parent '))?.slice(7)!=='d3fd135116a24ddf630d36c5b8bf15d55fa073d6')throw Error('Wrong product parent');
  if(git(['rev-parse','HEAD~2']).toString().trim()!=='04b9fb9b2d170b800f57475d51c718be9b19d70e')throw Error('Wrong baseline');
  for(const [name,sha] of Object.entries(expected)){
    const raw=git(['show','HEAD:'+name]);
    const work=fs.readFileSync(path.join(ROOT,name));
    if(hash(raw)!==sha||hash(Buffer.from(work.toString('utf8').replace(/\r\n/g,'\n')))!==sha)throw Error('Blob mismatch '+name);
  }
  const codes=require('../i18n-core').CODES;
  if(codes.length!==55||new Set(codes).size!==55)throw Error('Unexpected locale inventory');
  const chrome=[process.env.CHROME_PATH,...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(p=>path.join(p,'Google','Chrome','Application','chrome.exe'))].filter(Boolean).find(p=>fs.existsSync(p));if(!chrome)throw Error('Missing Chrome');
  const rows=[];
  const run=(name,args,verify,env=process.env,timeout=240000)=>{
    const start=Date.now(),r=spawnSync(process.execPath,args,{cwd:ROOT,encoding:'utf8',timeout,maxBuffer:16*1024*1024,env,windowsHide:true});
    const stdout=r.stdout||'',stderr=r.stderr||'';
    const row={name,status:r.status,error:r.error?.message||null,pass:!r.error&&verify(r.status,stdout,stderr),elapsedMs:Date.now()-start};
    rows.push(row);fs.writeFileSync(path.join(output,name+'.log'),stdout+'\n'+stderr);fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({expected,chrome,rows},null,2));console.log('PAYLOAD306_REPLAY',JSON.stringify(row));console.log(stdout);console.log(stderr);
  };
  const names=['retain','remove-neighbor','add-capacity','unchanged-external','scroll-neighbor'];
  run('chrome-version',['-e','const p=require("puppeteer-core");(async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome],(c,s)=>c===0&&/^(Chrome|Chromium)\/\d+/m.test(s));
  const stage=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-payload-baseline-'));
  try{
    const old=git(['show','HEAD~2:start.js']);
    if(hash(old)!=='aa3f31542eeced1d7824ef90d11cf8ceb3120099')throw Error('Wrong baseline start.js bytes');
    fs.writeFileSync(path.join(stage,'start.js'),old);
    for(const f of ['start.html','i18n-core.js','i18n-dom.js','ui-access.js']){const raw=git(['show','HEAD~2:'+f]);if(hash(raw)!==expected[f])throw Error('Baseline UI input mismatch '+f);fs.writeFileSync(path.join(stage,f),raw);}
    run('baseline-model',['--test','--test-reporter=tap','test/start-payload.js'],(c,s)=>c===1&&/^# pass 0$/m.test(s)&&/^# fail 2$/m.test(s),{...process.env,START_FIXTURE:path.join(stage,'start.js')});
    run('baseline-browser',['test/start-payload-browser.js',chrome,'--baseline'],(c,s,e)=>c===1&&s.split(/\r?\n/).filter(l=>l.startsWith('PASS start payload ')).length===0&&e.split(/\r?\n/).filter(l=>l.startsWith('FAIL start payload ')).length===3&&['invalid-launch','live-invalid','accent-fallback'].every(n=>e.includes('FAIL start payload en-US '+n+':')),{...process.env,START_FIXTURE_ROOT:stage});
  }finally{fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:500});}
  run('patched-model',['--test','--test-reporter=tap','test/start-dial-focus.js','test/start-recent-focus.js','test/start-payload.js'],(c,s)=>c===0&&/^# pass 9$/m.test(s)&&/^# fail 0$/m.test(s));
  run('patched-browser-55',['test/start-dial-focus-browser.js',chrome,'--all-languages'],(c,s)=>{const actual=s.split(/\r?\n/).filter(l=>l.startsWith('PASS dial focus ')).map(l=>l.slice('PASS dial focus '.length));return c===0&&actual.length===275&&new Set(actual).size===275&&codes.every(lang=>names.every(n=>actual.includes(lang+' '+n)));},process.env,480000);
  run('recent-browser-55',['test/start-recent-focus-browser.js',chrome,'--all-languages'],(c,s)=>{const actual=s.split(/\r?\n/).filter(l=>l.startsWith('PASS recent focus ')).map(l=>l.slice('PASS recent focus '.length));return c===0&&actual.length===165&&new Set(actual).size===165&&codes.every(lang=>['stable-id','neighbor-empty','external'].every(n=>actual.includes(lang+' '+n)));},process.env,480000);
  run('payload-browser-55',['test/start-payload-browser.js',chrome,'--all-languages'],(c,s)=>{const actual=s.split(/\r?\n/).filter(l=>l.startsWith('PASS start payload ')).map(l=>l.slice('PASS start payload '.length));return c===0&&actual.length===165&&new Set(actual).size===165&&codes.every(lang=>['invalid-launch','live-invalid','accent-fallback'].every(n=>actual.includes(lang+' '+n)));},process.env,480000);
  run('line-endings',['--test','--test-reporter=tap','test/i18n-line-endings.js'],(c,s)=>c===0&&/^# pass 4$/m.test(s)&&/^# fail 0$/m.test(s));
  run('catalogue-build',['tools/i18n-build.js'],(c,s)=>c===0&&s.split(/\r?\n/).filter(l=>/^[\w-]+: \d+ texts$/.test(l)).length===54);
  run('catalogue-completeness',['test/i18n-completeness.js'],(c,s)=>c===0&&s.split(/\r?\n/).filter(l=>/entries, 19 additions$/.test(l)).length===55);
  const diff=spawnSync('git',['diff','--exit-code','--','i18n','i18n-src'],{cwd:ROOT,encoding:'utf8'});const row={name:'catalogue-no-diff',status:diff.status,pass:diff.status===0&&!diff.stdout?.trim()&&!diff.error};rows.push(row);fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({expected,chrome,rows},null,2));console.log('PAYLOAD306_REPLAY',JSON.stringify(row));if(!row.pass)console.log(diff.stdout,diff.stderr);
  return rows.length===11&&rows.every(x=>x.pass);
}
if(!process.env.SULTAN_SMOKE_EXE&&!payloadVerification())process.exit(1);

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

  // Real Electron start webview and native guest-preload IPC, synthetic dials only.
  const dialState=await main.evaluate(async()=>{
    const view=current().view;
    const row=(n,title='Site '+n)=>({url:'https://native-focus-'+n+'.example/',title});
    const entries=Array.from({length:12},(_,i)=>row(i));
    const key=i=>entries[i].url;
    const g=(fn,...args)=>view.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')');
    const wait=async(fn,label)=>{let last;for(let i=0;i<160;i++){try{if(await fn())return;}catch(e){last=e.message;}await new Promise(r=>setTimeout(r,50));}let state;try{state=await g(()=>({url:location.href.split('#')[0],ready:document.readyState,events:window.dialReplayEvents,keys:[...document.querySelectorAll('#dials a')].map(a=>a.dataset.key),active:document.activeElement?.outerHTML?.slice(0,250)}));}catch(e){state=e.message;}throw Error('Native start-page '+label+' timed out '+JSON.stringify({shellUrl:safeUrl(view).split('#')[0],localStartURL,isLocal:isLocalStart(view),last,state}));};
    await view.loadURL(localStartURL+'#null');
    await wait(async()=>isLocalStart(view)&&await g(()=>document.readyState==='complete'&&!!document.querySelector('#dials button.add')),'guest ready');
    // The real renderer sends its vault-backed dial list on dom-ready. It can replace the fragment's synthetic dials before this test reads them.
    await new Promise(r=>setTimeout(r,350));
    view.focus();
    const payloadDefaults=await g(()=>{const root=document.documentElement;return root.dataset.clockLayout==='classic'&&root.dataset.tileSize==='auto'&&root.dataset.pattern===''&&!!document.querySelector('#dials button.add');});
    const pstate=()=>g(()=>{const r=document.documentElement,css=getComputedStyle(r);return {accent:css.getPropertyValue('--accent').trim(),on:css.getPropertyValue('--on-accent').trim(),clock:r.dataset.clockLayout,tile:r.dataset.tileSize,pattern:r.dataset.pattern,search:document.activeElement?.matches('form input'),errors:window.payloadErrors};});
    const appearance=detail=>g(detail=>dispatchEvent(new CustomEvent('sultan-appearance',{detail})),detail);
    await g(()=>{window.payloadErrors=0;addEventListener('error',()=>window.payloadErrors++);document.querySelector('form input').focus();});
    await appearance({a:['#101010','#202020','#ffffff'],clockLayout:'inline',tileSize:'large',w:'orbit',motion:'off'});
    const before=await pstate();let payloadIgnored=before.accent==='#101010'&&before.on==='#ffffff'&&before.clock==='inline'&&before.tile==='large'&&before.pattern==='orbit'&&before.search;
    for(const detail of [null,false,[],'invalid']){await appearance(detail);payloadIgnored=payloadIgnored&&JSON.stringify(await pstate())===JSON.stringify(before);}
    await appearance({a:['#ffffff','#eeeeee'],clockLayout:'compact',tileSize:'small',w:'weave',motion:'off'});const high=await pstate();
    await appearance({a:['#101010','#222222',[]],w:'weave',motion:'off'});const low=await pstate();
    await appearance({a:[['#ffffff'],'#222222','#000000'],w:'weave',motion:'off'});const rejected=await pstate();
    await appearance({a:['#bbbbbb','#999999','#123456'],w:'weave',motion:'off'});const custom=await pstate();
    const payloadContrast=high.accent==='#ffffff'&&high.on==='#000000'&&high.pattern==='weave'&&high.clock==='compact'&&high.tile==='small'&&high.search&&low.accent==='#101010'&&low.on==='#ffffff'&&rejected.accent==='#101010'&&rejected.on==='#ffffff'&&custom.accent==='#bbbbbb'&&custom.on==='#123456'&&custom.search&&custom.errors===0;
    await g(()=>{window.dialReplayEvents=0;window.addEventListener('sultan-start-list',()=>window.dialReplayEvents++);});
    const focus=target=>g(target=>{const el=target==='add'?document.querySelector('#dials button.add'):target==='search'?document.querySelector('form input'):[...document.querySelectorAll('#dials a')].find(a=>a.dataset.key===target);if(!el)throw Error('No target '+target);el.focus();},target);
    const active=()=>g(()=>{const el=document.activeElement;return el?.dataset.key||(el?.matches('#dials button.add')?'add':el?.matches('form input')?'search':el?.tagName);});
    const redraw=async dials=>{const prior=await g(()=>window.dialReplayEvents);sendStartList(view,{dials});await wait(()=>g((prior,keys)=>window.dialReplayEvents>prior&&JSON.stringify([...document.querySelectorAll('#dials a')].map(a=>a.dataset.key))===JSON.stringify(keys),prior,dials.map(d=>d.url)),'dial IPC '+dials.length);};
    await redraw(entries.slice(0,3));
    await focus(key(1));await redraw([row(0,'Retitled'),row(2),row(1,'Moved')]);const retain=await active()===key(1);
    await redraw(entries.slice(0,3));await focus(key(1));await redraw([row(0),row(2)]);const neighbor=await active()===key(2);await redraw([]);const empty=await active()==='add';
    await redraw(entries.slice(0,11));await focus('add');await redraw(entries.slice(0,11).map(d=>({...d,title:'Renamed '+d.title})));const add=await active()==='add';await redraw(entries);const full=await active()===key(11);
    await redraw(entries.slice(0,2));await focus(key(0));await g(()=>{window.priorDial=document.activeElement;});await redraw(entries.slice(0,2));const identity=await g(()=>window.priorDial===document.activeElement);
    await focus('search');await redraw([row(1,'Updated')]);const external=await active()==='search';
    const recentRow=(id,title='Same title')=>({id,title,host:'native.example'});
    const closed=[recentRow(1),recentRow(2),recentRow(3)];
    const redrawClosed=async rows=>{const prior=await g(()=>window.dialReplayEvents);sendStartList(view,{closed:rows});await wait(()=>g((prior,ids)=>window.dialReplayEvents>prior&&JSON.stringify([...document.querySelectorAll('#recent button')].map(e=>e.dataset.entryId))===JSON.stringify(ids),prior,rows.map(r=>String(r.id))),'recent IPC '+rows.length);};
    const recentFocus=index=>g(index=>document.querySelectorAll('#recent button')[index].focus(),index);
    const recentActive=()=>g(()=>({id:document.activeElement?.dataset.entryId,title:document.activeElement?.title,search:document.activeElement?.matches('form input'),hidden:document.querySelector('#recent').hidden}));
    await redrawClosed(closed.slice(0,2));await recentFocus(1);await redrawClosed([recentRow(2,'New name'),closed[2],closed[0]]);
    const stable=await recentActive();const recentStable=stable.id==='2'&&stable.title==='New name';
    await redrawClosed(closed);await recentFocus(1);await redrawClosed([closed[0],closed[2]]);const recentNeighbor=(await recentActive()).id==='3';await redrawClosed([]);const end=await recentActive();const recentEmpty=end.hidden&&end.search;
    await focus('search');await redrawClosed([closed[0]]);await redrawClosed([]);const recentExternal=(await recentActive()).search;
    return {retain,neighbor,empty,add,full,identity,external,recentStable,recentNeighbor,recentEmpty,recentExternal,payloadDefaults,payloadIgnored,payloadContrast};
  });
  console.log('NATIVE_DIAL_REPLAY',JSON.stringify(dialState));
  ok(dialState.retain,'native speed dial keeps focused URL during rename/reorder');
  ok(dialState.neighbor&&dialState.empty,'native speed dial neighbor and empty Add fallback');
  ok(dialState.add&&dialState.full,'native speed dial Add focus at capacity');
  ok(dialState.identity&&dialState.external,'native speed dial preserves unchanged node and external search focus');

  ok(dialState.recentStable,'native recently closed stable ID survives duplicate-title reorder and rename');
  ok(dialState.recentNeighbor&&dialState.recentEmpty,'native recently closed neighbor and empty Search fallback');
  ok(dialState.recentExternal,'native recently closed preserves search focus outside section');

  ok(dialState.payloadDefaults,'native null start fragment retains usable default layout');
  ok(dialState.payloadIgnored,'native invalid live appearance detail is ignored and search stays focused');
  ok(dialState.payloadContrast,'native contrast fallback, non-string rejection and explicit foreground all work');

  await main.evaluate(async () => { favorites = await window.sultan.vaultAdd({ title: 'Smoke fav', url: 'https://example.com/' }); });

  await main.evaluate(() => window.sultan.lock()); await sleep(2500);
  ok(!!(await getPage('lock.html')) && !(await getPage('index.html')), 'locking closes the browser and shows the lock screen');
  main = await unlock(false);
  ok(!!main && await main.evaluate(() => favorites.some((f) => f.title === 'Smoke fav')), 'unlocking again works, and the encrypted favorites are still there');
  ok(errors.length === 0, 'no script errors in the browser window' + (errors.length ? ': ' + errors.join(' / ') : ''));

  console.log(failures ? '\n' + failures + ' check(s) failed' : '\nAll checks passed');
  finish(failures ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });


