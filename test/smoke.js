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

const PARITY={"number":230,"baseline":"3d84eea7148c0494f55b08f701900c363b3e81f4","owner":"4d7679723d24e90d05e672d5edb5978e29fe0957","fixture":"test/download-progress-contrast.js","fixtureSha":"b39bdde82e550b341e6a58e8fa7262ce33973605","production":"styles.css","baseBlob":"77aa42ef41a0b290b1dfc06418903a5173b9324f","ownerBlob":"a3b7be58053020283ef614ecc3d5e8a94f957851","regression":"test/download-states.js","regressionSha":"50e56c53ced349ecdbbfe4bafa0a0dd7f6c1c291","regressionAll":false,"redNeedle":"en-US forced colors","captureMarker":"assert.deepEqual(state, [pct, 'solid', 'solid', 'solid'], lang + ' forced colors');","captureInsert":"\n      if (pct === 50 && ['en-US','de','ar'].includes(lang)) await page.screenshot({path:path.join(process.env.ASTRA4_VISUAL, lang+'-progress.png')});","captures":["en-US-progress.png","de-progress.png","ar-progress.png"]};
/* Astra 4: independent exact Windows Chrome visual/state replay of one owner PR.
 * Disposable test-only branch; workflow and #208 native lane unchanged.
 */
function parityReplay(){
 const {spawnSync}=require('node:child_process'),crypto=require('node:crypto');
 const lane='ef9d1124431cb09a1a4e1924f024ea7927b19f79';
 const {baseline,owner,fixture,fixtureSha,production,baseBlob,ownerBlob,regression,regressionSha,regressionAll,redNeedle,captureMarker,captureInsert,captures}=PARITY;
 const output=path.join(ROOT,'evidence','astra4-parity-'+PARITY.number);fs.mkdirSync(output,{recursive:false});
 const s={lane,...PARITY,head:null,stages:{},rows:[],pass:false};
 const save=()=>fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(s,null,2));
 function git(args,opts={}){const r=spawnSync('git',args,{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024,...opts});if(r.status!==0||r.error)throw Error('Git '+args.join(' ')+' failed: '+(r.stderr||r.error));return r.stdout;}
 const sha=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 s.head=git(['rev-parse','HEAD']).trim();
 if(git(['cat-file','-p','HEAD']).split('\n').filter(l=>l.startsWith('parent ')).join()!=='parent '+lane)throw Error('Wrong wrapper parent');
 if(git(['rev-parse','HEAD:.github/workflows/windows-verification.yml']).trim()!=='3f2dc48e20b86c3ee915b3b66adf694ec8a1adfd')throw Error('Wrong workflow blob');
 for(const ref of [baseline,owner]){if(spawnSync('git',['cat-file','-e',ref+'^{commit}'],{cwd:ROOT}).status!==0){git(['fetch','--no-tags','--depth=1','origin',ref],{timeout:120000});if(git(['rev-parse','FETCH_HEAD']).trim()!==ref)throw Error('Wrong fetched commit');}if(git(['rev-parse',ref+'^{commit}']).trim()!==ref)throw Error('Wrong ref');}
 function raw(ref,file,expected){const actual=git(['rev-parse',ref+':'+file]).trim();if(actual!==expected)throw Error('Wrong pinned blob '+file);const data=git(['cat-file','blob',actual],{encoding:null,maxBuffer:32*1024*1024});if(sha(data)!==actual)throw Error('Raw blob hash mismatch '+file);return data;}
 raw(baseline,production,baseBlob);raw(owner,production,ownerBlob);raw(owner,regression,regressionSha);raw(owner,'test/i18n-completeness.js','94a2a9cc38d01dcb08314c7a4719c637aa370feb');raw(owner,'test/appearance.js','e16313748507724242499e3a342e7e43ba82448a');
 const fixtureBytes=raw(owner,fixture,fixtureSha),text=fixtureBytes.toString('utf8');if(text.split(captureMarker).length!==2)throw Error('Visual logging marker mismatch');
 const captureText=text.replace(captureMarker,captureMarker+captureInsert);s.captureOnlyFixture=sha(Buffer.from(captureText));
 const chrome=[process.env.CHROME_PATH,path.join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe'),path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Google','Chrome','Application','chrome.exe')].filter(Boolean).find(p=>fs.existsSync(p));if(!chrome)throw Error('Chrome executable absent');
 function materialize(ref,stage){
  const files=git(['ls-tree','-r','-z',ref]).split('\0').filter(Boolean).map(line=>{const m=/^(\d+) blob ([0-9a-f]{40})\t(.+)$/.exec(line);if(!m||m[1]==='120000')throw Error('Unsupported tracked entry '+line);return {sha:m[2],name:m[3]}});
  const data=git(['cat-file','--batch'],{input:files.map(f=>f.sha).join('\n')+'\n',encoding:null,maxBuffer:256*1024*1024});let offset=0;
  for(const f of files){const end=data.indexOf(10,offset);if(end<0)throw Error('Truncated blob header');const [id,type,sizeText]=data.subarray(offset,end).toString('ascii').split(' '),size=Number(sizeText);if(id!==f.sha||type!=='blob'||!Number.isSafeInteger(size)||size<0)throw Error('Bad blob header');offset=end+1;const bytes=data.subarray(offset,offset+size);if(sha(bytes)!==id||data[offset+size]!==10)throw Error('Bad exact object '+f.name);const dest=path.resolve(stage,f.name);if(!dest.startsWith(stage+path.sep))throw Error('Unsafe path');fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,bytes);offset+=size+1;}
  if(offset!==data.length)throw Error('Trailing blob bytes');s.stages[ref]={tree:git(['rev-parse',ref+'^{tree}']).trim(),objects:files.length};save();console.log('ASTRA4 PARITY STAGE '+JSON.stringify({ref,...s.stages[ref]}));
 }
 function run(stage,name,args,check,timeout=240000){const start=Date.now(),r=spawnSync(process.execPath,args,{cwd:stage,encoding:'utf8',timeout,maxBuffer:16*1024*1024,windowsHide:true,env:{...process.env,ASTRA4_VISUAL:output}});const out=r.stdout||'',err=r.stderr||'',log=out+'\n--- STDERR ---\n'+err;fs.writeFileSync(path.join(output,name+'.log'),log);let detail;try{detail=check(r,out,err)}catch(e){detail={ok:false,error:e.message}}const row={name,status:r.status,error:r.error?.message||null,signal:r.signal,detail,durationMs:Date.now()-start,sha256:crypto.createHash('sha256').update(log).digest('hex'),pass:!!detail.ok&&!r.error&&!r.signal};s.rows.push(row);save();console.log('ASTRA4 PARITY ROW '+JSON.stringify(row));if(!row.pass)console.log(log.slice(-6000));}
 function inventory(r,out,regex,expected){const actual=out.split(/\r?\n/).map(x=>x.match(regex)?.[1]).filter(Boolean);return {ok:r.status===0&&actual.length===expected.length&&new Set(actual).size===expected.length&&expected.every(x=>actual.includes(x)),locales:actual}}
 for(const ref of [baseline,owner]){
  const stage=fs.mkdtempSync(path.join(ROOT,'.astra4-parity-'));
  try{
   materialize(ref,stage);
   const deps=require(path.join(stage,'package-lock.json')).packages,pool=require(path.join(ROOT,'package-lock.json')).packages;
   if(JSON.stringify(deps['node_modules/puppeteer-core'])!==JSON.stringify(pool['node_modules/puppeteer-core'])||require(path.join(ROOT,'node_modules/puppeteer-core/package.json')).version!==deps['node_modules/puppeteer-core'].version)throw Error('Locked Puppeteer mismatch');
   const codes=require(path.join(stage,'i18n-core')).CODES;if(codes.length!==55||new Set(codes).size!==55)throw Error('Wrong locale inventory');
   if(ref===baseline){
    if(fs.existsSync(path.join(stage,fixture)))throw Error('Unexpected baseline fixture');fs.writeFileSync(path.join(stage,fixture),fixtureBytes);
    run(stage,'baseline-real-chrome-red',[fixture,chrome],(r,o,e)=>({ok:r.status===1&&e.includes(redNeedle)&&/AssertionError/.test(e)&&!/PASS en-US/.test(o),expectedRed:true,excerpt:e.slice(0,2000)}));
   }else{
    run(stage,'chrome-version',['-e','const p=require("puppeteer-core"); (async()=>{const b=await p.launch({executablePath:process.argv[1],pipe:true});try{console.log(await b.version())}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})',chrome],(r,o)=>({ok:r.status===0&&/Chrome\/159\./.test(o),version:o.trim()}));
    run(stage,'catalogue',['test/i18n-completeness.js'],(r,o)=>inventory(r,o,/^([A-Za-z0-9-]+) \d+ entries, 19 additions$/,codes));
    run(stage,'exact-55',[fixture,chrome,'--all-languages'],(r,o)=>inventory(r,o,/^PASS ([A-Za-z0-9-]+)$/,codes),420000);
    run(stage,'original-regression',[regression,chrome,...(regressionAll?['--all-languages']:[])],(r,o)=>regressionAll?inventory(r,o,/^PASS ([A-Za-z0-9-]+)$/,codes):({ok:r.status===0&&/PASS pending, partial failure, rejection, retry and empty downloads/.test(o)}),420000);
    // Capture-only fixture amendment: all original assertions stay in place.
    fs.writeFileSync(path.join(stage,fixture),captureText);
    run(stage,'visual-55',[fixture,chrome,'--all-languages'],(r,o)=>{const a=inventory(r,o,/^PASS ([A-Za-z0-9-]+)$/,codes);const artifacts=captures.map(name=>{const b=fs.readFileSync(path.join(output,name));if(b.length<32||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('Missing PNG '+name);return {name,bytes:b.length,width:b.readUInt32BE(16),height:b.readUInt32BE(20),sha256:crypto.createHash('sha256').update(b).digest('hex')}});return {...a,ok:a.ok&&artifacts.length===captures.length&&artifacts.every(x=>x.width>0&&x.height>0),artifacts}},420000);
   }
  }finally{fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:500});if(!s.stages[ref])s.stages[ref]={};s.stages[ref].removed=!fs.existsSync(stage);save();}
 }
 s.pass=s.rows.length===6&&s.rows.every(r=>r.pass)&&[baseline,owner].every(ref=>s.stages[ref].removed);save();console.log('ASTRA4 PARITY FINAL '+JSON.stringify({head:s.head,owner,pass:s.pass,stages:s.stages,rows:s.rows.map(r=>({name:r.name,pass:r.pass,status:r.status,locales:r.detail.locales?.length,artifacts:r.detail.artifacts?.length}))}));return s.pass;
}
if(!process.env.SULTAN_SMOKE_EXE){try{if(!parityReplay())failures++;}catch(e){console.error('ASTRA4 PARITY ERROR',e);failures++;}}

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

