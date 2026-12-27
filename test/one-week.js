'use strict';
// Run on isolated native runner: node test/one-week.js. Eight sequential parts,
// shared disposable profile, local origins only; each child watchdog <= 60s.
// --fixtures-only validates local server/data accounting, no Electron.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const http=require('node:http'),{spawn,execFileSync}=require('node:child_process'),{performance}=require('node:perf_hooks');
const PW='week-fixture-password-123!',USER='week@example.test',SECRET='week-fake-login-password!';
const wait=async(fn,label,ms=5000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,25));}throw Error('timeout '+label)};
async function fixtures(){
  const servers=[],visited=new Set();
  for(let i=0;i<30;i++){
    const s=http.createServer((req,res)=>{
      const url=new URL(req.url,'http://localhost'); visited.add(i+':'+url.pathname);
      if(url.pathname.startsWith('/download/')){
        const name=url.pathname.split('/').at(-1); if(!/^day-[1-7]\.bin$/.test(name)){res.writeHead(404);return res.end();}
        const data=Buffer.alloc(4096, i);res.writeHead(200,{'content-type':'application/octet-stream','content-disposition':'attachment; filename="'+name+'"','content-length':data.length});return res.end(data);
      }
      res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>Week fixture '+i+'</title><h1>Local page '+i+'</h1><textarea id="note"></textarea>');
    });
    await new Promise((ok,no)=>{s.once('error',no);s.listen(0,'127.0.0.1',ok)});servers.push(s);
  }
  return {origins:servers.map(s=>'http://127.0.0.1:'+s.address().port),visited,close(){for(const s of servers){s.closeAllConnections();s.close();}}};
}
function sizes(dir){
  const files={};
  function scan(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())scan(p);else if(e.isFile())files[path.relative(dir,p).split(path.sep).join('/')]=fs.statSync(p).size;}}
  scan(dir);return files;
}
function growing(days){
  const names=new Set(days.flatMap(d=>Object.keys(d.files)));
  return [...names].map(name=>({name,bytes:days.map(d=>d.files[name]||0)})).filter(r=>r.bytes.at(-1)>r.bytes[0]&&r.bytes.every((n,i)=>i===0||n>=r.bytes[i-1])).sort((a,b)=>(b.bytes.at(-1)-b.bytes[0])-(a.bytes.at(-1)-a.bytes[0]));
}
async function selfCheck(){
  const f=await fixtures(),root=fs.mkdtempSync(path.join(os.tmpdir(),'week-self-'));
  try{
    assert.equal(new Set(f.origins).size,30);
    for(const o of f.origins)assert.match(await(await fetch(o+'/day/1')).text(),/Local page/);
    assert.equal(f.visited.size,30);assert.equal((await(await fetch(f.origins[0]+'/download/day-1.bin')).arrayBuffer()).byteLength,4096);
    fs.mkdirSync(path.join(root,'nested'));fs.writeFileSync(path.join(root,'nested','x'),'abc');assert.deepEqual(sizes(root),{'nested/x':3});
    assert.deepEqual(growing([{files:{a:1,b:3}},{files:{a:2,b:2}},{files:{a:3,b:4}}]).map(r=>r.name),['a']);
    console.log('PASS 30 local origins, download bytes, recursive file sizes and monotonic-growth checker; no native results');
  }finally{f.close();fs.rmSync(root,{recursive:true,force:true});}
}
async function day(root,num,origins){
  assert(fs.readFileSync(path.join(root,'marker'),'utf8')==='sultan-week-disposable');
  const profile=path.join(root,'profile'), downloads=path.join(root,'downloads'), backup=path.join(root,'day-'+num+'.sultanbackup');
  const {start}=require('./app');
  let s,m,locks=0,startMs;const started=performance.now();
  const url=origins[0]+'/day/'+num;
  try{
    s=await start(profile,{env:{SULTAN_DOWNLOAD_DIR:downloads,SULTAN_DIALOG_PATH:backup,SULTAN_TAB_SAVE:'1000'}});
    m=await s.unlock(PW,num===1);startMs=performance.now()-started;
    assert.equal(await m.evaluate(()=>mode),'real');
    await m.evaluate(async d=>{await saveSetting({restoreTabs:true,keepHistory:true,keepSignedIn:true,saveLogins:true,compactTabs:d%2===0});},num);
    const navigate=async address=>{
      await m.evaluate(u=>go(current().view,u),address);
      await wait(()=>m.evaluate(async u=>tabUrl(current())===u&&await current().view.executeJavaScript('document.readyState==="complete"'),address).catch(()=>false),'navigation');
    };
    for(const o of origins)await navigate(o+'/day/'+num);
    await wait(()=>m.evaluate((os,n)=>os.every(o=>history.some(x=>x.url===o+'/day/'+n)),origins,num),'all 30 history records');
    await navigate(url);
    if(num>1)assert.equal(await m.evaluate(()=>current().view.executeJavaScript('localStorage.getItem("week-note")')),'Invented site note day '+(num-1),'prior day local-site note');
    const note='Invented site note day '+num;
    await m.evaluate(value=>current().view.executeJavaScript('localStorage.setItem("week-note",'+JSON.stringify(value)+');document.getElementById("note").value='+JSON.stringify(value)),note);
    await m.evaluate(async(u,user,secret,d)=>{
      await window.sultan.loginsSave({url:u,username:user+d,password:secret});
      await window.sultan.savedTabsSave({name:'Week saved '+d,tabs:[{url:u,title:'Week saved '+d,active:true}]});
    },origins[0],USER,SECRET,num);
    const verify=()=>m.evaluate(async(o,u,p,d)=>{
      const a=await window.sultan.loginsFor(o), b=await window.sultan.savedTabsList();
      return Array.from({length:d},(_,i)=>i+1).every(i=>a.some(x=>x.username===u+i&&x.password===p)&&b.some(x=>x.name==='Week saved '+i&&x.count===1));
    },origins[0],USER,SECRET,num);
    assert(await verify(),'every prior login and named tab set');
    const name='day-'+num+'.bin';
    await m.evaluate(u=>newTab(u),origins[0]+'/download/'+name);
    await wait(()=>m.evaluate(n=>[...downloadsList.values()].some(x=>x.name===n&&x.state==='completed'),name),'download complete');
    assert.equal(fs.statSync(path.join(downloads,name)).size,4096);
    await m.evaluate(async d=>{await saveSetting({uiSounds:d%2!==0});},num);
    const result=await m.evaluate(p=>window.sultan.backupExport(p),PW);assert(result?.ok,'backup acknowledged');assert(fs.statSync(backup).size>0,'backup written');
    for(let i=0;i<10;i++){
      m.evaluate(()=>window.sultan.lock()).catch(()=>{});
      const lock=await s.find('lock.html');
      await lock.evaluate(async p=>{await window.sultan.authState();document.getElementById('pw').value=p;document.getElementById('go').click();},PW).catch(()=>{});
      await wait(async()=>!(await s.browser.pages()).some(p=>p.url().includes('lock.html')),'lock closed');
      const previous=m;m=await s.find('index.html');s.main=m;
      if(m!==previous)m.on('pageerror',e=>s.errors.push(e.message));
      await m.waitForFunction(()=>typeof tabs!=='undefined'&&tabs.length&&mode==='real',{timeout:5000});
      locks++;
    }
    assert.equal(locks,10);assert(await verify(),'saved data after ten locks');
    await navigate(url);
    assert.equal(await m.evaluate(()=>current().view.executeJavaScript('localStorage.getItem("week-note")')),note,'local-site note survives locks');
    const stats=await m.evaluate(()=>window.sultan.controlStats());
    assert(Number.isFinite(stats?.memMB),'reported app memory available');
    assert.equal(s.errors.length,0,'renderer errors');
    assert(await s.quit(),'normal exit');s=null;
    const record={day:num,startMs:+startMs.toFixed(2),memoryMB:stats.memMB,locks,visits:30,files:sizes(profile)};
    fs.writeFileSync(path.join(root,'day-'+num+'.json'),JSON.stringify(record));console.log(JSON.stringify({day:num,startMs:record.startMs,memoryMB:record.memoryMB,locks,visits:30,totalBytes:Object.values(record.files).reduce((a,b)=>a+b,0),fileCount:Object.keys(record.files).length}));
  }finally{if(s)await s.kill().catch(()=>{});}
}
function summarize(root){
  const days=Array.from({length:7},(_,i)=>JSON.parse(fs.readFileSync(path.join(root,'day-'+(i+1)+'.json'),'utf8')));
  assert(days.every((d,i)=>d.day===i+1&&d.visits===30&&d.locks===10));
  const result={days:days.map(({files,...r})=>({...r,totalBytes:Object.values(files).reduce((a,b)=>a+b,0),fileCount:Object.keys(files).length})),monotonicFiles:growing(days)};
  fs.writeFileSync(path.join(root,'summary.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}
async function orchestrate(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-native-week-'));fs.writeFileSync(path.join(root,'marker'),'sultan-week-disposable');fs.mkdirSync(path.join(root,'downloads'));
  const f=await fixtures();
  try{
    for(let i=1;i<=8;i++){
      const code=await new Promise((resolve,reject)=>{
        const child=spawn(process.execPath,[__filename,'--part',String(i),root,JSON.stringify(f.origins)],{stdio:'inherit',detached:process.platform!=='win32'});
        const timer=setTimeout(()=>{if(process.platform==='win32'){try{execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});}catch{}}else{try{process.kill(-child.pid,'SIGKILL');}catch{}}},59000);
        child.once('error',e=>{clearTimeout(timer);reject(e);});child.once('exit',(c,s)=>{clearTimeout(timer);resolve(c??s);});
      });
      assert.equal(code,0,'part '+i+' failed or exceeded 59s; profile retained at '+root);
    }
    console.log('One profile, seven daily snapshots and growth report retained at '+root);
  }finally{f.close();}
}
(async()=>{if(process.argv.includes('--fixtures-only'))return selfCheck();if(process.argv[2]==='--part'){const n=Number(process.argv[3]),root=process.argv[4];assert(n>=1&&n<=8&&fs.readFileSync(path.join(root,'marker'),'utf8')==='sultan-week-disposable');return n===8?summarize(root):day(root,n,JSON.parse(process.argv[5]));}return orchestrate();})().catch(e=>{console.error(e.message);process.exitCode=1;});
