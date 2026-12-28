// Bad day, isolated fresh profile per shard. PART=1/8 through 8/8 node test/one-day-bad.js.
// --fixtures-only verifies the local server and fault fixture; no Electron required.
// Never change the host clock or fill its disk. Shards 5/6 use explicitly labelled controlled
// fault/timestamp models; a real disk-full and wall-clock jump need a disposable native VM.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const http = require('node:http');
const { performance } = require('node:perf_hooks');
const PW = 'bad-day-invented-123!', USER = 'fixture@example.test', SECRET = 'invented-login-456!';
const SIZE = 16 * 1024, CHUNKS = 256;
const SHARDS = ['sign-in connection loss', 'kill during save request', 'kill during lock request',
  'kill during download', 'ENOSPC replacement model', 'one-day timestamp jump model',
  'temporarily hung guest', 'missing download directory'];
function site() {
  const state = { submissions: 0, slow: 0, firstChunk: false };
  const server = http.createServer((q, r) => {
    const route = new URL(q.url, 'http://localhost').pathname;
    if (route === '/submit') {
      q.resume(); state.submissions++;
      q.on('end', () => r.destroy()); return;
    }
    if (route === '/slow.bin' || route === '/missing.bin') {
      r.writeHead(200, { 'content-type': 'application/octet-stream',
        'content-disposition': 'attachment; filename="' + route.slice(1) + '"',
        'content-length': SIZE * CHUNKS });
      state.slow++;
      let sent = 0;
      const timer = setInterval(() => {
        if (sent++ === CHUNKS) { clearInterval(timer); r.end(); return; }
        state.firstChunk = true; r.write(Buffer.alloc(SIZE, 7));
      }, 100);
      r.on('close', () => { clearInterval(timer); state.slow--; }); return;
    }
    r.setHeader('content-type','text/html');
    r.end('<!doctype html><title>Bad day local fixture</title><h1>Local test</h1>' +
      '<form action="/submit" method="post"><input id="u" name="username" autocomplete="username">' +
      '<input id="p" name="password" type="password" autocomplete="current-password">' +
      '<button id="submit">Continue</button></form>');
  });
  return {server, state};
}
async function listen() {
  const f = site();
  await new Promise((resolve,reject) => { f.server.once('error',reject); f.server.listen(0,'127.0.0.1',resolve); });
  f.origin = 'http://localhost:' + f.server.address().port;
  return f;
}
function close(f) { f.server.closeAllConnections(); f.server.close(); }
function modelDisk(root) {
  const replaceFile = require('../replace-file');
  const from = path.join(root,'model-new'), to = path.join(root,'model-old');
  fs.writeFileSync(from,'next'); fs.writeFileSync(to,'committed');
  let tries=0;
  assert.throws(() => replaceFile(from,to,{rename(){tries++;throw Object.assign(Error('fixture ENOSPC'),{code:'ENOSPC'});}}),{code:'ENOSPC'});
  assert.equal(tries,1); assert.equal(fs.readFileSync(to,'utf8'),'committed');
  assert.equal(fs.readFileSync(from,'utf8'),'next');
  replaceFile(from,to); assert.equal(fs.readFileSync(to,'utf8'),'next');
}
async function fixtures() {
  const f=await listen(), root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-bad-fixture-'));
  try {
    assert.match(await (await fetch(f.origin+'/login')).text(), /autocomplete="current-password"/);
    await assert.rejects(fetch(f.origin+'/submit',{method:'POST',body:'invented=yes'}));
    assert.equal(f.state.submissions,1);
    const ctrl=new AbortController();
    const response=await fetch(f.origin+'/slow.bin',{signal:ctrl.signal});
    assert.equal(+response.headers.get('content-length'),SIZE*CHUNKS);
    const {value}=await response.body.getReader().read(); assert(value.length>0);
    ctrl.abort(); modelDisk(root);
    console.log('PASS local form, reset connection, streaming download and ENOSPC replace/retry model; native NOT RUN');
  } finally { close(f); fs.rmSync(root,{recursive:true,force:true}); }
}
async function native(part) {
  // The shared project harness owns the child process. Enable its sandbox path.
  
  const {start,sleep,step,done}=require('./app');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-bad-day-')), ud=path.join(root,'profile'), files=path.join(root,'downloads');
  fs.mkdirSync(files);
  const f=await listen(), base=f.origin, env={SULTAN_DOWNLOAD_DIR:files,SULTAN_TAB_SAVE:'1000'};
  let s,m, intentionalCrash=false, elapsed=performance.now();
  const left=()=>Math.max(1,55000-(performance.now()-elapsed));
  const wait=async(fn,label,max=6000)=>{
    const end=performance.now()+Math.min(max,left());
    while(performance.now()<end){if(await fn().catch(()=>false))return;await sleep(100);}
    throw Error('timeout '+label);
  };
  const restart=async(first=false)=>{
    s=await start(ud,{env}); m=await s.unlock(PW,first);
  };
  const kill=async()=>{ intentionalCrash=true; await s.kill(); s=null; };
  const guest=code=>m.evaluate(c=>current().view.executeJavaScript(c),code);
  const nav=async url=>{
    await m.evaluate(u=>{newTab(u)},url);
    await wait(async()=>await m.evaluate(u=>tabUrl(current())===u,url),'open fixture');
    await wait(()=>guest('document.readyState==="complete"'),'fixture loaded');
  };
  const snapshot=()=>m.evaluate(async({base,user})=>{
    const i=await window.sultan.init(), logins=await window.sultan.loginsFor(base);
    return {favs:i.favorites.filter(x=>x.url.startsWith(base+'/fav/')).map(x=>x.url),
      login:logins.some(x=>x.username===user&&x.password==='invented-login-456!'),
      saved:(await window.sultan.savedTabsList()).find(x=>x.name==='Bad day saved')?.count,
      historic:history.some(x=>x.url===base+'/history'),
      tab:tabs.some(t=>tabUrl(t)===base+'/history'), keepHistory:i.settings.keepHistory,
      restoreTabs:i.settings.restoreTabs, real:mode==='real'};
  },{base,user:USER});
  const expected={favs:[base+'/fav/one',base+'/fav/two'], login:true,saved:1,historic:true,tab:true,
    keepHistory:true,restoreTabs:true,real:true};
  const check=async()=>{await wait(async()=>JSON.stringify(await snapshot())===JSON.stringify(expected),'acknowledged inventory recovered',7000);assert.deepEqual(await snapshot(),expected);};
  try {
    await step('seed acknowledged baseline',async()=>{
      await restart(true);
      await m.evaluate(async({base,user,secret})=>{
        await saveSetting({restoreTabs:true,keepHistory:true,saveLogins:true,idleMinutes:0,virusCheck:false});
        await window.sultan.vaultAdd({url:base+'/fav/one',title:'one'});
        await window.sultan.vaultAdd({url:base+'/fav/two',title:'two'});
        await window.sultan.vaultOrder([base+'/fav/one',base+'/fav/two']);
        await window.sultan.loginsSave({url:base,username:user,password:secret});
        await window.sultan.savedTabsSave({name:'Bad day saved',tabs:[{url:base+'/saved',title:'fixture',active:true}]});
      },{base,user:USER,secret:SECRET});
      await nav(base+'/history');
      await wait(async()=>await m.evaluate(u=>history.some(x=>x.url===u),base+'/history'),'history visit');
      await sleep(1300); await check(); return true;
    },Math.min(left(),24000));
    if(!m)throw Error('baseline did not start');
    // Do not infer native survival if the fixture never reached the fault.
    await check();
    await step(SHARDS[part-1],async()=>{
      if(part===1){
        await nav(base+'/login');
        await guest('document.getElementById("u").value="fixture@example.test";document.getElementById("p").value="invented-login-456!";document.getElementById("submit").click();1').catch(()=>{});
        await wait(async()=>f.state.submissions>0,'server received sign-in');
      }else if(part===2){
        // Race a NEW save request; the acknowledged baseline, not the last unacknowledged change, is required.
        await m.evaluate(u=>{window.sultan.vaultAdd({url:u,title:'unacknowledged'}).catch(()=>{});},base+'/new-last-second');
        await kill(); await restart();
      }else if(part===3){
        await m.evaluate(()=>{window.sultan.lock().catch(()=>{});}).catch(()=>{});
        await kill(); await restart();
      }else if(part===4){
        await m.evaluate(u=>{newTab(u)},base+'/slow.bin');
        await wait(async()=>f.state.firstChunk&&await m.evaluate(()=>[...downloadsList.values()].some(d=>d.name==='slow.bin'&&d.state==='progressing')),'active partial download');
        await kill(); await restart();
        const final=path.join(files,'slow.bin');
        assert(!fs.existsSync(final)||fs.statSync(final).size<SIZE*CHUNKS,'fixture killed before transfer completed');
      }else if(part===5){
        modelDisk(root); console.log('MODEL ONLY: ENOSPC on replacement, no native volume filled');
        await s.quit(); s=null; await restart();
      }else if(part===6){
        await m.evaluate(async u=>{
          for(const row of history)if(row.url===u)row.at+=86400000;
          await window.sultan.historyKeep(history);
        },base+'/history');
        console.log('MODEL ONLY: stored fixture timestamp +1 day; host clock unchanged');
        await s.quit(); s=null; await restart();
      }else if(part===7){
        await nav(base+'/hang');
        const pending=guest('(()=>{const end=performance.now()+2000;while(performance.now()<end){};return 1})()');
        const startAt=performance.now();
        const responsive=await m.evaluate(()=>!!document.getElementById('btn-history'));
        assert(responsive&&performance.now()-startAt<1800,'shell responds while guest stalls');
        assert.equal(await pending,1);
      }else if(part===8){
        // The nonexistent target has a file in place of its directory, so the failure is deterministic.
        fs.rmdirSync(files); fs.writeFileSync(files,'fixture obstructs directory');
        try {
          await m.evaluate(u=>{newTab(u)},base+'/missing.bin');
          await wait(async()=>f.state.firstChunk,'failed destination attempted');
          await wait(()=>m.evaluate(()=>[...downloadsList.values()].some(d=>d.name==='missing.bin'&&(d.state==='interrupted'||d.state==='cancelled'||d.paused))),'visible download failure',10000);
          assert.equal(fs.readFileSync(files,'utf8'),'fixture obstructs directory');
        } finally {fs.unlinkSync(files);fs.mkdirSync(files);}
      }
      await check();
      console.log(JSON.stringify({part,elapsedMs:Math.round(performance.now()-elapsed),intentionalCrash,nativeFault:part!==5&&part!==6,baselinePreserved:true}));
      return true;
    },Math.min(left(),45000));
  } finally {
    if(s)await s.kill().catch(()=>{});
    close(f); fs.rmSync(root,{recursive:true,force:true});
  }
  done();
}
(async()=>{
  if(process.argv.includes('--fixtures-only'))return fixtures();
  const match=/^([1-8])\/8$/.exec(process.env.PART||'');
  if(!match)throw Error('Specify PART=1/8 through 8/8; run in isolated disposable profile');
  await native(Number(match[1]));
})().catch(e=>{console.error('FAIL '+require('./error-detail').errorDetail(e));process.exitCode=1;});
