'use strict';
// Five sequential native parts on ONE disposable profile. PART=1 creates and prints its folder;
// PART=2..5 require SULTAN_337_DIR from part 1. Each process has a 57s hard deadline.
// This is a source-to-source migration test, not an installer or update-signature test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const net = require('node:net');
const crypto = require('node:crypto');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const ROOT = path.join(__dirname, '..');
const password = 'local-upgrade-test-only!';
// Create an ephemeral, loopback-only certificate per run. No key ships in the repository.
// On Windows, OpenSSL from Git for Windows is a fallback if it is not on PATH.
const tlsDir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-upgrade-tls-'));
let cert,key,spki;
function makeTls(){
  const args=['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=Sultan local upgrade fixture','-addext','subjectAltName=IP:127.0.0.1','-keyout',path.join(tlsDir,'key.pem'),'-out',path.join(tlsDir,'cert.pem')];
  let exe='openssl';
  try { execFileSync(exe,['version'],{stdio:'ignore',timeout:2000}); }
  catch { if(process.platform!=='win32')throw Error('OpenSSL must be available for the test fixture'); const gitExec=execFileSync('git',['--exec-path'],{encoding:'utf8',timeout:2000}).trim();exe=path.resolve(gitExec,'..','..','bin','openssl.exe'); }
  execFileSync(exe,args,{stdio:'ignore',timeout:5000});
  cert=fs.readFileSync(path.join(tlsDir,'cert.pem'));key=fs.readFileSync(path.join(tlsDir,'key.pem'));
  spki=crypto.createHash('sha256').update(new crypto.X509Certificate(cert).publicKey.export({type:'spki',format:'der'})).digest('base64');
  fs.rmSync(tlsDir,{recursive:true,force:true});
}
const part = Number(process.env.PART || 1);
assert(Number.isInteger(part) && part >= 1 && part <= 5);
let child, browser, server, watch;
let exitPromise;
const kill = () => {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') { try { execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore',timeout:3000}); } catch {} }
  else { try { process.kill(-child.pid,'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch {} } }
};
const timer = setTimeout(()=>{ console.error('FAIL 57-second deadline, part '+part); kill(); fs.rmSync(tlsDir,{recursive:true,force:true}); process.exit(1); },57000);
function fixture(req,res) {
  const match = /^\/login\/(shared|isolated)$/.exec(req.url);
  const cookie = (req.headers.cookie || '').match(/(?:^|;\s*)account=(shared|isolated)(?:;|$)/)?.[1] || '';
  if (match) res.setHeader('set-cookie',`account=${match[1]}; Max-Age=86400; Path=/; Secure; HttpOnly; SameSite=Lax`);
  if (!match && !['/read','/pin','/favorite','/race'].includes(req.url)) { res.writeHead(404); return res.end(); }
  res.setHeader('content-type','text/html; charset=utf-8'); res.setHeader('cache-control','no-store');
  res.end(`<!doctype html><meta charset="utf-8"><title>Local upgrade fixture</title><body data-cookie="${cookie}"><p>Local test only</p><script>${match ? `localStorage.setItem('account',${JSON.stringify(match[1])});` : ''}document.body.dataset.storage=localStorage.getItem('account')||'';document.body.dataset.ready='yes';</script></body>`);
}
async function listen(port=0) { server=https.createServer({key,cert},fixture); await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok);});return `https://127.0.0.1:${server.address().port}`; }
async function until(fn,label,ms=12000) { const end=Date.now()+ms; let last; do { try { const r=await fn(); if(r)return r; }catch(e){last=e;} await sleep(100); }while(Date.now()<end); throw new Error('Timed out: '+label+(last?' ('+last.message+')':'')); }
async function getDebugPort(){ const s=net.createServer(); await new Promise((ok,fail)=>{s.once('error',fail);s.listen(0,'127.0.0.1',ok);});const p=s.address().port;await new Promise(ok=>s.close(ok));return p; }
async function launch(program,profile){
  const port=await getDebugPort();const electron=require(path.join(ROOT,'node_modules','electron'));const puppeteer=require('puppeteer-core');
  child=spawn(electron,[program,...(process.getuid?.()===0?['--no-sandbox']:[]),'--disable-gpu','--remote-debugging-port='+port,'--user-data-dir='+profile,'--ignore-certificate-errors-spki-list='+spki],{detached:process.platform!=='win32',env:{...process.env,SULTAN_SKIP_TOUR:'1',SULTAN_FILTER_LISTS:'http://127.0.0.1:1/none',SULTAN_SITE_LISTS:'{}'},stdio:['ignore','ignore','pipe']});
  let errors='';child.stderr.on('data',d=>{errors=(errors+d).slice(-600);});child.on('error',e=>{errors=e.message;});exitPromise=new Promise(ok=>child.once('exit',ok));
  browser=await until(async()=>{if(child.exitCode!==null)throw new Error(errors);return puppeteer.connect({browserURL:'http://127.0.0.1:'+port,defaultViewport:null,protocolTimeout:8000});},'Electron debug port',16000);
}
async function windowOf(name){return until(async()=>(await browser.pages()).find(p=>p.url().includes('/'+name+'.html')),name);}
async function unlock(first=false){
  const p=await windowOf('lock');await sleep(1000);
  await p.evaluate(async(pw,first)=>{await window.sultan.authState();await new Promise(r=>setTimeout(r,150));document.getElementById('pw').value=pw;if(first)document.getElementById('pw2').value=pw;},password,first);
  await p.evaluate(()=>document.getElementById('go').click()).catch(()=>{});
  const shell=await windowOf('index');await shell.waitForFunction(()=>typeof interfaceReady!=='undefined'&&interfaceReady&&tabs.length>0,{timeout:10000});await sleep(1000);return shell;
}
async function quit(shell){shell.evaluate(()=>window.close()).catch(()=>{});assert(await Promise.race([exitPromise.then(()=>true),sleep(9000).then(()=>false)]),'Sultan must quit normally');browser.disconnect();browser=null;child=null;}
async function open(shell,url,ws=0){
  const id=await shell.evaluate((url,ws)=>newTab(url,{ws,quiet:true}).id,url,ws);
  const status=await until(()=>shell.evaluate(async(id,url)=>{const t=tabs.find(x=>x.id===id);if(!t?.view||t.view.getURL()!==url)return null;return t.view.executeJavaScript(`document.body?.dataset.ready==='yes'?({cookie:document.body.dataset.cookie,storage:document.body.dataset.storage}):null`).catch(()=>null);},id,url),'fixture '+url);
  await sleep(950);return status;
}
async function signed(shell,base,ws,account){assert.deepEqual(await open(shell,base+'/read',ws),{cookie:account,storage:account});}
async function checkKnown(shell,base,own=false){
  const data=await shell.evaluate(async()=>({init:await window.sultan.init(),logins:await window.sultan.loginsList()}));
  assert.equal(data.init.mode,'real');assert.equal(data.init.vaultProblem,false);
  assert(data.init.favorites.some(f=>f.url===base+'/favorite'&&f.title==='Upgrade favorite'));
  assert(data.logins.some(l=>l.origin===base&&l.username==='fixture-user'));
  assert(data.init.pinned.some(p=>p.url===base+'/pin'&&!p.ws));
  assert(data.init.workspaces.some(w=>w.id===1&&w.name==='Work'));assert(data.init.workspaces.some(w=>w.id===2&&w.name==='Play'));
  if(own){assert.equal(data.init.workspaces.find(w=>w.id===1).own,true);assert(data.init.pinned.some(p=>p.url===base+'/pin'&&p.ws===1));}
}
async function seedOld(shell,base){
  await shell.evaluate(async base=>{
    await window.sultan.setSettings({keepSignedIn:true,restoreTabs:true,autoUpdate:false,idleMinutes:0});
    const spaces=[{id:1,name:'Work'},{id:2,name:'Play'}]; if(!await window.sultan.workspacesSet(spaces))throw Error('workspace save failed');workspaces=spaces;drawWorkspaces();
    await window.sultan.vaultAdd({url:base+'/favorite',title:'Upgrade favorite'});
    await window.sultan.loginsSave({origin:base,username:'fixture-user',password:'only-a-test-login'});
    newTab(base+'/pin',{ws:0,restored:{title:'Upgrade pin'},pinned:true,quiet:true});
    if(!await window.sultan.pinsSet([{url:base+'/pin',title:'Upgrade pin'}]))throw Error('pin save failed');
  },base);
  await open(shell,base+'/login/shared');await signed(shell,base,0,'shared');await sleep(3600);
}
async function fixturesOnly(){
  const base=await listen(); const request=(route,cookie)=>new Promise((ok,fail)=>https.get(base+route,{ca:cert,headers:cookie?{cookie}:{}},r=>{let body='';r.on('data',d=>body+=d);r.on('end',()=>ok({status:r.statusCode,cookie:r.headers['set-cookie'],body}));}).on('error',fail));
  for(const name of ['shared','isolated']){const r=await request('/login/'+name);assert.equal(r.status,200);assert(r.cookie[0].includes('account='+name+';'));assert(r.body.includes(`setItem('account',"${name}")`));const read=await request('/read','account='+name);assert(read.body.includes('data-cookie="'+name+'"'));}
  for(const route of ['/pin','/favorite','/race'])assert.equal((await request(route)).status,200);
  assert.equal((await request('/unknown')).status,404);console.log('PASS loopback HTTPS certificate, both account routes, cookie/storage fixture, pin/favorite/race and 404; no Electron');
}
async function run(){
  makeTls();
  if(process.argv.includes('--fixtures-only'))return fixturesOnly();
  const requested=process.env.SULTAN_337_DIR;
  const folder=part===1?(requested?path.resolve(requested):fs.mkdtempSync(path.join(os.tmpdir(),'sultan-update-330-'))):requested&&path.resolve(requested);
  assert(folder,'Use SULTAN_337_DIR printed by part 1');
  const stateFile=path.join(folder,'upgrade-fixture.json'),profile=path.join(folder,'profile'),old=path.join(folder,'v320');
  let state;
  if(part===1){if(requested)fs.mkdirSync(folder);assert.equal(fs.readdirSync(folder).length,0,'fresh empty test folder required');fs.mkdirSync(profile);fs.mkdirSync(old);
    const tar=path.join(folder,'v320.tar');execFileSync('git',['archive','--format=tar','--output='+tar,'v3.2.0'],{cwd:ROOT,timeout:6000});execFileSync('tar',['-xf',tar,'-C',old],{timeout:8000});fs.unlinkSync(tar);
    assert.equal(JSON.parse(fs.readFileSync(path.join(old,'package.json'))).version,'3.2.0');fs.symlinkSync(path.join(ROOT,'node_modules'),path.join(old,'node_modules'),process.platform==='win32'?'junction':'dir');
    fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify({idleMinutes:0,autoUpdate:false,keepSignedIn:true,restoreTabs:true}));
    await listen();state={magic:'sultan-native-upgrade-337',port:server.address().port,finished:0};fs.writeFileSync(stateFile,JSON.stringify(state));console.log('SULTAN_337_DIR='+folder);
  }else{state=JSON.parse(fs.readFileSync(stateFile));assert.equal(state.magic,'sultan-native-upgrade-337');assert.equal(state.finished,part-1,'run parts in sequence; preserve the disposable profile');assert(fs.statSync(profile).isDirectory());await listen(state.port);}
  const base='https://127.0.0.1:'+state.port;await launch(part===1||part===5?old:ROOT,profile);let shell=await unlock(part===1);
  if(part===1){await seedOld(shell,base);await checkKnown(shell,base);await quit(shell);}
  if(part===2){await checkKnown(shell,base);await signed(shell,base,0,'shared');
    await shell.evaluate(async()=>{await setOwnSignIns(1,true);if(!workspaces.find(w=>w.id===1).own)throw Error('own sign-ins not enabled');});
    assert.deepEqual(await open(shell,base+'/read',1),{cookie:'',storage:''});await open(shell,base+'/login/isolated',1);await signed(shell,base,1,'isolated');await signed(shell,base,0,'shared');
    await shell.evaluate(async base=>{newTab(base+'/pin',{ws:1,restored:{title:'Isolated pin'},pinned:true,quiet:true});if(!await window.sultan.pinsSet([{url:base+'/pin',title:'Upgrade pin'},{url:base+'/pin',title:'Isolated pin',ws:1}]))throw Error('pin save failed');},base);
    await sleep(3600);await quit(shell);}
  if(part===3){await checkKnown(shell,base,true);await signed(shell,base,1,'isolated');await signed(shell,base,0,'shared');
    await shell.evaluate(()=>window.sultan.lock()).catch(()=>{});shell=await unlock();await signed(shell,base,1,'isolated');await signed(shell,base,0,'shared');
    // Observe the actual staging file while a real save is racing the power cut. A missed window is reported, not called a mid-write pass.
    let observed=false, staged=false;watch=fs.watch(profile,(_event,name)=>{if(String(name)==='vault.bin.tmp'&&!observed){staged=fs.existsSync(path.join(profile,'vault.bin.tmp'));observed=true;kill();}});
    await shell.evaluate(base=>{void window.sultan.vaultAdd({url:base+'/race',title:'May or may not survive interrupted save'});},base).catch(()=>{});
    await Promise.race([exitPromise,sleep(2500)]);if(!observed)kill();assert(await Promise.race([exitPromise.then(()=>true),sleep(3500).then(()=>false)]),'interrupted app did not exit');watch.close();watch=null;state.stagedAtCut=staged;console.log('Save race: staging file existed when observed:',staged,'(exact interruption point is not guaranteed)');if(!staged){console.error('INCONCLUSIVE save interruption: staging file was not observed still present; continue part 4 for restart checks');process.exitCode=1;}browser.disconnect();browser=null;child=null;}
  if(part===4){await checkKnown(shell,base,true);await signed(shell,base,1,'isolated');await signed(shell,base,0,'shared');await quit(shell);}
  if(part===5){await checkKnown(shell,base);await signed(shell,base,0,'shared');await quit(shell);console.log('Old reader preserves known records; newer isolated state after a later 3.2.0 save is not promised.');}
  state.finished=part;fs.writeFileSync(stateFile,JSON.stringify(state));console.log((process.exitCode?'INCONCLUSIVE':'PASS')+' native part '+part+'; profile retained at '+folder);
}
run().catch(e=>{console.error('FAIL',e.message);process.exitCode=1;}).finally(()=>{watch?.close();kill();browser?.disconnect();server?.close();fs.rmSync(tlsDir,{recursive:true,force:true});clearTimeout(timer);});
