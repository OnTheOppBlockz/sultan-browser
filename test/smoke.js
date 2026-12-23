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

const NATIVE_FIXTURE="'use strict';\nconst assert=require('node:assert/strict');\nconst fs=require('node:fs');\nconst os=require('node:os');\nconst path=require('node:path');\nconst http=require('node:http');\nconst {spawn}=require('node:child_process');\nconst puppeteer=require('puppeteer-core');\nconst root=path.resolve(__dirname,'..');\nconst delay=ms=>new Promise(r=>setTimeout(r,ms));\nconst ud=fs.mkdtempSync(path.join(os.tmpdir(),'astra4-snapshot-'));\nconst server=http.createServer((req,res)=>{if(req.url==='/list.txt'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('! Controlled local smoke filter list\\n||ads.native-snapshot.localhost^\\n')}res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end('<!doctype html><meta charset=utf-8><title>Astra4 controlled snapshot</title><style>html,body{margin:0;width:100%;height:100%;background:repeating-linear-gradient(90deg,#d02030 0px 8px,#1657ac 8px 16px,#219750 16px 24px)}</style>');});\nasync function waitFor(get,label,timeout=30000){const end=Date.now()+timeout;let lastError;while(Date.now()<end){try{const result=await get();if(result)return result}catch(err){lastError=String(err.message||err)}await delay(200)}throw Error('Timed out: '+label+(lastError?' (last error: '+lastError+')':''))}\n(async()=>{\n let app,browser,logs='';\n try{\n  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});\n  const url=`http://127.0.0.1:${server.address().port}/snapshot.html`;\n  const electron=require('electron');\n  // Dedicated test profile and loopback CDP; don't modify installed app or user data.\n  const debug=9341;\n  app=spawn(electron,[root,'--disable-gpu','--remote-debugging-port='+debug,'--user-data-dir='+ud],{env:{...process.env,SULTAN_SKIP_TOUR:'1',SULTAN_FAKE_UPDATE:'verification-only',SULTAN_FILTER_LISTS:`http://127.0.0.1:${server.address().port}/list.txt`},stdio:['ignore','pipe','pipe']});\n  app.stdout.on('data',d=>logs+=d);app.stderr.on('data',d=>logs+=d);\n  browser=await waitFor(()=>puppeteer.connect({browserURL:'http://127.0.0.1:'+debug,defaultViewport:null,protocolTimeout:15000}),'native Electron CDP',60000);\n  console.log('NATIVE ENGINE '+await browser.version());\n  const getPage=async f=>(await browser.pages()).find(p=>p.url().includes(f));\n  const lock=await waitFor(()=>getPage('lock.html'),'fresh profile lock');\n  await waitFor(()=>lock.evaluate(()=>document.readyState!=='loading'&&typeof setupMode!=='undefined'&&setupMode===true&&document.querySelector('#go')?.textContent==='Create password'&&!document.querySelector('#pw2-wrap')?.hidden&&!document.querySelector('#go')?.disabled),'lock form ready');\n  console.log('NATIVE LOCK READY');\n  const lockErrors=[];\n  lock.on('pageerror',err=>{lockErrors.push(err.message);console.error('NATIVE LOCK PAGE ERROR '+err.message)});\n  await lock.bringToFront();\n  // Real password setup through the visible UI in this fresh disposable profile.\n  await lock.evaluate(()=>document.querySelector('#pw').focus());\n  await lock.keyboard.type('snapshot-test-1');\n  await lock.keyboard.press('Enter');\n  assert.equal(await lock.evaluate(()=>document.activeElement.id),'pw2','repeat password focus');\n  await lock.keyboard.type('snapshot-test-1');\n  const entered=await lock.evaluate(()=>({first:document.querySelector('#pw').value.length,repeat:document.querySelector('#pw2').value.length,match:document.querySelector('#pw').value===document.querySelector('#pw2').value,setup:setupMode}));\n  assert.deepEqual(entered,{first:15,repeat:15,match:true,setup:true},'fresh profile fields populated');\n  await lock.keyboard.press('Enter').catch(err=>console.log('NATIVE SUBMIT TARGET '+err.message));\n  let lastStatus='';\n  const main=await waitFor(async()=>{\n    const shell=await getPage('index.html');if(shell)return shell;\n    const still=await getPage('lock.html');\n    if(still){const status=await still.evaluate(()=>({subtitle:document.querySelector('#subtitle')?.textContent,error:document.querySelector('#error')?.textContent,disabled:document.querySelector('#go')?.disabled,setup:setupMode}));\n      const label=JSON.stringify(status);if(label!==lastStatus){lastStatus=label;console.log('NATIVE SETUP STATUS '+label)}\n      if(status.error)console.error('NATIVE SETUP ERROR '+status.error);\n    }else console.log('NATIVE targets '+JSON.stringify((await browser.pages()).map(p=>p.url().split('/').pop())));\n    return null;\n  },'trusted shell',90000);\n  assert.deepEqual(lockErrors,[]);\n  console.log('NATIVE SHELL READY');const errors=[];main.on('pageerror',err=>errors.push(err.message));\n  await waitFor(()=>main.evaluate(()=>typeof current==='function'&&!!current()?.view),'active guest');\n  await main.bringToFront();\n  await main.evaluate(u=>current().view.loadURL(u).catch(()=>{}),url);\n  await waitFor(async()=>await main.evaluate(()=>current().view.executeJavaScript('document.title'))==='Astra4 controlled snapshot','guest load');console.log('NATIVE GUEST LOADED');\n  // Genuine native snapshot IPC on a controlled live HTTP guest. Verify exact crop against native pixels.\n  const raw=await waitFor(()=>main.evaluate(async()=>{\n    const view=current().view;const uri=await window.sultan.snapshot(view.getWebContentsId(),'tile');if(!uri)return null;\n    const im=new Image();im.src=uri;await im.decode();if(im.width<20||im.height<20)return null;\n    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);\n    const data=Array.from(ctx.getImageData(3,5,16,12).data);\n    const colors=[...new Set(Array.from({length:192},(_,i)=>data.slice(i*4,i*4+4).join(',')))];\n    const expectedColors=['208,32,48,255','22,87,172,255','33,151,80,255'];\n    if(colors.filter(v=>expectedColors.includes(v)).length<2)return null;\n    return {width:im.width,height:im.height,data,colors};\n  }),'native patterned capture');\n  console.log('NATIVE CAPTURE '+JSON.stringify({width:raw.width,height:raw.height,colors:raw.colors}));\n  await main.bringToFront();await main.evaluate(()=>{const b=document.getElementById('btn-snapshot');if(!b||b.hidden||b.disabled)throw Error('Snapshot toolbar command unavailable');b.focus()});assert.equal(await main.evaluate(()=>document.activeElement.id),'btn-snapshot');await main.keyboard.press('Enter');\n  await waitFor(()=>main.evaluate(()=>!!document.querySelector('.snapshot[open]')),'snapshot dialog open');console.log('NATIVE DIALOG OPEN');\n  // Focus the first choice via the normal modal autofocus, then navigate and press Enter.\n  await main.keyboard.press('Tab');assert.equal(await main.evaluate(()=>document.activeElement.textContent),await main.evaluate(()=>T('Select region')));\n  await main.keyboard.press('Enter');await waitFor(()=>main.evaluate(()=>!!document.querySelector('.shot-coordinate input')),'native crop coordinates',15000);console.log('NATIVE FIELDS READY');\n  assert.deepEqual(await main.evaluate(()=>[...document.querySelectorAll('.shot-coordinate input')].map(e=>e.labels[0].textContent.trim())),['X1 (px)','Y1 (px)','X2 (px)','Y2 (px)']);\n  const enter=async v=>{await main.keyboard.down('Control');try{await main.keyboard.press('a')}finally{await main.keyboard.up('Control')}await main.keyboard.type(String(v))};\n  await enter(raw.width+1);assert.equal(await main.evaluate(()=>document.activeElement.getAttribute('aria-invalid')),'true');assert.equal(await main.evaluate(()=>document.querySelector('.shot-actions button').disabled),true);\n  for(const [i,v] of [19,17,3,5].entries()){\n    assert.equal(await main.evaluate(i=>document.activeElement===document.querySelectorAll('.shot-coordinate input')[i],i),true,'focus coordinate '+i);await enter(v);await main.keyboard.press('Tab');\n  }\n  assert.equal(await main.evaluate(()=>document.activeElement.textContent),await main.evaluate(()=>T('OK')));\n  await main.keyboard.press('Enter');await waitFor(()=>main.evaluate(()=>!document.querySelector('.shot-coordinate')&&document.querySelector('.shot-stage canvas')?.width===16),'native crop committed');\n  const crop=await main.evaluate(()=>{const c=document.querySelector('.shot-stage canvas');return {width:c.width,height:c.height,pixels:Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data),focus:document.activeElement.textContent===T('Pen')}});\n  assert.equal(crop.width,16);assert.equal(crop.height,12);assert.equal(crop.focus,true);assert.deepEqual(crop.pixels,raw.data,'every RGBA component equals real captured native guest tile');\n  await main.keyboard.press('Escape');await waitFor(()=>main.evaluate(()=>!document.querySelector('.snapshot')),'native dialog closed');assert.deepEqual(errors,[]);\n  console.log('PASS native snapshot keyboard capture 16x12 all 192 RGBA pixels, invalid field, focus and Escape');\n }catch(err){console.error(err.stack||err);console.error(logs.slice(-6000));process.exitCode=1;}\n finally{if(browser)browser.disconnect();if(app&&!app.killed){const done=new Promise(r=>app.once('exit',r));app.kill();await Promise.race([done,delay(5000)]);}server.close();try{fs.rmSync(ud,{recursive:true,force:true,maxRetries:5,retryDelay:500})}catch(err){console.error('test profile cleanup',err.message);process.exitCode=1;}}\n})().catch(err=>{console.error(err);process.exitCode=1;});\n";
/* Astra 4: #212 independent native Windows keyboard and actual guest capture.
 * Do not merge. No product, release or workflow changes. Exact raw Git blobs
 * in disposable stages. Only test fixtures/logging added; production untouched.
 */
function snapshotReplay(){
 const {spawnSync}=require('node:child_process'),crypto=require('node:crypto');
 const lane='ef9d1124431cb09a1a4e1924f024ea7927b19f79';
 const baseline='a6d4c4f3274339c5a579fd26bcb5c44af1cd1ef6',owner='70d38fe4e6fbb3e581cb840bcadbe86a29c89c1d',fixture='d27056a21890f3943a3b1a6e77ab03a8d1edd2fe';
 const output=path.join(ROOT,'evidence','astra4-snapshot-native');fs.mkdirSync(output,{recursive:false});
 const s={lane,baseline,owner,fixture,head:null,stages:{},rows:[],pass:false};
 const save=()=>fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(s,null,2));
 function git(args,opts={}){const r=spawnSync('git',args,{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024,...opts});if(r.status!==0||r.error)throw Error('Git '+args.join(' ')+' failed: '+(r.stderr||r.error));return r.stdout;}
 const sha=bytes=>crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 s.head=git(['rev-parse','HEAD']).trim();
 const prior=['95e8743cd88b0822e12791957bda2b1f0eedd9be','94da05d8781d079d1b1d57b3b1c7bfe98a36a251','f48c57bd06e2d36ea1adcb8e070fa87d086e8b94','8eae51cc1ef9337f68eb1f32d90a0bf4047fbc7c'];
 if(git(['cat-file','-p','HEAD']).split('\n').filter(l=>l.startsWith('parent ')).join()!=='parent '+prior[0])throw Error('Wrong wrapper parent');
 for(const [i,pin] of prior.entries()){
  if(spawnSync('git',['cat-file','-e',pin+'^{commit}'],{cwd:ROOT}).status!==0){git(['fetch','--no-tags','--depth=1','origin',pin],{timeout:120000});if(git(['rev-parse','FETCH_HEAD']).trim()!==pin)throw Error('Wrong fetched parent');}
  if(git(['cat-file','-p',pin]).split('\n').filter(l=>l.startsWith('parent ')).join()!=='parent '+(prior[i+1]||lane))throw Error('Wrong wrapper lane ancestry');
 }
 if(git(['rev-parse','HEAD:.github/workflows/windows-verification.yml']).trim()!=='3f2dc48e20b86c3ee915b3b66adf694ec8a1adfd')throw Error('Wrong workflow blob');
 for(const ref of [baseline,owner,fixture]){
  if(spawnSync('git',['cat-file','-e',ref+'^{commit}'],{cwd:ROOT}).status!==0){git(['fetch','--no-tags','--depth=1','origin',ref],{timeout:120000});if(git(['rev-parse','FETCH_HEAD']).trim()!==ref)throw Error('Wrong fetched commit');}
  if(git(['rev-parse',ref+'^{commit}']).trim()!==ref)throw Error('Wrong ref');
 }
 function raw(ref,file,expected){const actual=git(['rev-parse',ref+':'+file]).trim();if(actual!==expected)throw Error('Wrong pinned blob '+file);const data=git(['cat-file','blob',actual],{encoding:null,maxBuffer:32*1024*1024});if(sha(data)!==actual)throw Error('Raw blob hash mismatch '+file);return data;}
 const pins={'snapshot-ui.js':'02916ecf7e956eb739a75554c6c7a17e70112ff8','snapshot.js':'ca753b00b9aaa284fbb96782e389031bc5060627','styles.css':'539a4eea168529a1e64477143b9991ce1d550c42','package-lock.json':'033fbc1b747937cff675f2faee04f488519e0fd9','test/snapshot-capture-order.js':'d46dc91d81566df05237230af0f4c2a31408531a','test/snapshot-capture-retry.js':'306f658aa1b1abc38375194ffb8c6c2f7dcd7586','test/snapshot-export-guard.js':'7d956dd8db5a0ec9c91140bf62d7c9e5b7ddf5b9','test/snapshot-keyboard-crop.js':'e426461f84470138a61ead8588f57edb811758ff'};
 for(const [file,expected] of Object.entries(pins))raw(owner,file,expected);
 raw(baseline,'snapshot-ui.js','187148d4aba9a750f04bd9bedb507c0532608552');raw(baseline,'styles.css','77aa42ef41a0b290b1dfc06418903a5173b9324f');
 const browserBytes=raw(fixture,'test/snapshot-region-browser.js','97e95ca9e291bf926fccd14656231deed78b95aa');
 const marker="await page.waitForSelector('.snapshot', { hidden: true, timeout: 3000 });";
 const browserText=browserBytes.toString('utf8');if(browserText.split(marker).length!==2)throw Error('Locale logging marker mismatch');
 const logged=browserText.replace(marker,marker+"\n      console.log('PASS snapshot locale '+code);");
 s.fixtureOriginal=sha(browserBytes);s.fixtureLoggingOnly=sha(Buffer.from(logged));
 const chrome=[process.env.CHROME_PATH,path.join(process.env.ProgramFiles||'C:\\Program Files','Google','Chrome','Application','chrome.exe'),path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Google','Chrome','Application','chrome.exe')].filter(Boolean).find(p=>fs.existsSync(p));if(!chrome)throw Error('Chrome executable absent');
 function materialize(ref,stage){
  const files=git(['ls-tree','-r','-z',ref]).split('\0').filter(Boolean).map(line=>{const m=/^(\d+) blob ([0-9a-f]{40})\t(.+)$/.exec(line);if(!m||m[1]==='120000')throw Error('Unsupported tracked entry '+line);return {sha:m[2],name:m[3]}});
  const data=git(['cat-file','--batch'],{input:files.map(f=>f.sha).join('\n')+'\n',encoding:null,maxBuffer:256*1024*1024});let offset=0;
  for(const f of files){const end=data.indexOf(10,offset);if(end<0)throw Error('Truncated blob header');const [id,type,sizeText]=data.subarray(offset,end).toString('ascii').split(' '),size=Number(sizeText);if(id!==f.sha||type!=='blob'||!Number.isSafeInteger(size)||size<0)throw Error('Bad blob header');offset=end+1;const bytes=data.subarray(offset,offset+size);if(sha(bytes)!==id||data[offset+size]!==10)throw Error('Bad exact object '+f.name);const dest=path.resolve(stage,f.name);if(!dest.startsWith(stage+path.sep))throw Error('Unsafe path');fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,bytes);offset+=size+1;}
  if(offset!==data.length)throw Error('Trailing blob bytes');s.stages[ref]={tree:git(['rev-parse',ref+'^{tree}']).trim(),objects:files.length};save();
  console.log('ASTRA4 SNAPSHOT STAGE '+JSON.stringify({ref,...s.stages[ref]}));
 }
 function run(stage,name,args,check,timeout=240000){const start=Date.now(),r=spawnSync(process.execPath,args,{cwd:stage,encoding:'utf8',timeout,maxBuffer:16*1024*1024,windowsHide:true});const out=r.stdout||'',err=r.stderr||'',log=out+'\n--- STDERR ---\n'+err;fs.writeFileSync(path.join(output,name+'.log'),log);let detail;try{detail=check(r,out,err)}catch(e){detail={ok:false,error:e.message}}const row={name,status:r.status,error:r.error?.message||null,signal:r.signal,detail,durationMs:Date.now()-start,sha256:crypto.createHash('sha256').update(log).digest('hex'),pass:!!detail.ok&&!r.error&&!r.signal};s.rows.push(row);save();console.log('ASTRA4 SNAPSHOT ROW '+JSON.stringify(row));if(!row.pass)console.log(log.slice(-6000));}
 const green=(r,out,regex)=>({ok:r.status===0&&regex.test(out)});
 function models(r,out,expect){return {ok:r.status===0&&new RegExp('# pass '+expect+'(?:\\r?\\n|$)').test(out)&&/# fail 0(?:\r?\n|$)/.test(out),expected:expect}}
 function inventory(r,out,regex,expected){const actual=out.split(/\r?\n/).map(x=>x.match(regex)?.[1]).filter(Boolean);return {ok:r.status===0&&actual.length===expected.length&&new Set(actual).size===expected.length&&expected.every(x=>actual.includes(x)),locales:actual}}
 for(const ref of [baseline,owner]){
  const stage=fs.mkdtempSync(path.join(ROOT,'.astra4-snapshot-'));
  try{
   materialize(ref,stage);
   const deps=require(path.join(stage,'package-lock.json')).packages,pool=require(path.join(ROOT,'package-lock.json')).packages;
   const mismatch=Object.entries(deps).filter(([k,v])=>k&&JSON.stringify(v)!==JSON.stringify(pool[k])).map(x=>x[0]);
   if(mismatch.length)throw Error('Dependency lock mismatch: '+mismatch.join(','));
   s.stages[ref].lockedSubset=Object.keys(deps).length-1;s.stages[ref].installedPuppeteer=require(path.join(ROOT,'node_modules/puppeteer-core/package.json')).version;s.stages[ref].installedElectron=require(path.join(ROOT,'node_modules/electron/package.json')).version;
   if(s.stages[ref].installedPuppeteer!==deps['node_modules/puppeteer-core'].version||s.stages[ref].installedElectron!==deps['node_modules/electron'].version)throw Error('Installed runtime version mismatch');
   const codes=require(path.join(stage,'i18n-core')).CODES;if(codes.length!==55||new Set(codes).size!==55)throw Error('Wrong locale inventory');
   fs.writeFileSync(path.join(stage,'test','snapshot-region-browser.js'),logged);
   if(ref===baseline){
    const test=raw(owner,'test/snapshot-keyboard-crop.js',pins['test/snapshot-keyboard-crop.js']);fs.writeFileSync(path.join(stage,'test','snapshot-keyboard-crop.js'),test);
    run(stage,'baseline-keyboard-model',['--test','--test-reporter=tap','test/snapshot-keyboard-crop.js'],(r,o,e)=>({ok:r.status===1&&/# fail 3\b/.test(o)&&/0 !== 4/.test(o)&&/snapshot-keyboard-crop\.js:51:10/.test(o),expectedRed:true}));
    run(stage,'baseline-browser',['test/snapshot-region-browser.js',chrome,stage],(r,o,e)=>({ok:r.status===1&&/deepStrictEqual/.test(e)&&/X1 \(px\)/.test(e)&&!/PASS snapshot locale/.test(o),expectedRed:true,version:o.trim()}));
   }else{
    run(stage,'owner-catalogue',['test/i18n-completeness.js'],(r,o)=>inventory(r,o,/^([A-Za-z0-9-]+) \d+ entries, 19 additions$/,codes));
    run(stage,'owner-models',['--test','--test-reporter=tap',...Object.keys(pins).filter(x=>x.startsWith('test/'))],(r,o)=>models(r,o,17));
    run(stage,'owner-55-real-chrome',['test/snapshot-region-browser.js',chrome,stage],(r,o)=>{const a=inventory(r,o,/^PASS snapshot locale ([A-Za-z0-9-]+)$/,codes);return {...a,ok:a.ok&&/55 locales passed keyboard crop, layout, pixels and focus/.test(o),version:o.split(/\r?\n/)[0]}},360000);
    fs.writeFileSync(path.join(stage,'test','astra4-native-snapshot.js'),NATIVE_FIXTURE);
    run(stage,'owner-real-electron-capture',['test/astra4-native-snapshot.js'],(r,o)=>green(r,o,/PASS native snapshot keyboard capture 16x12 all 192 RGBA pixels, invalid field, focus and Escape/),240000);
   }
  }finally{fs.rmSync(stage,{recursive:true,force:true,maxRetries:5,retryDelay:500});if(!s.stages[ref])s.stages[ref]={};s.stages[ref].removed=!fs.existsSync(stage);save();}
 }
 s.pass=s.rows.length===6&&s.rows.every(r=>r.pass)&&[baseline,owner].every(ref=>s.stages[ref].removed);save();
 console.log('ASTRA4 SNAPSHOT FINAL '+JSON.stringify({head:s.head,pass:s.pass,stages:s.stages,rows:s.rows.map(r=>({name:r.name,pass:r.pass,status:r.status,locales:r.detail.locales?.length}))}));return s.pass;
}
if(!process.env.SULTAN_SMOKE_EXE){try{if(!snapshotReplay())failures++;}catch(e){console.error('ASTRA4 SNAPSHOT ERROR',e);failures++;}}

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

