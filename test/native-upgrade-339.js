'use strict';
// Native forward-only migration. Run PART=1,2,3 in order for each SULTAN_START_VERSION.
// Use a NEW disposable folder per tag. --fixtures-only never launches Electron.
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
const newPassword = 'local-new-pc-only!';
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
let timer;
function deadline(){timer=setTimeout(()=>{console.error('FAIL 57-second deadline, part '+part);kill();process.exit(1);},57000);}
function fixture(req,res) {
  const match = /^\/login\/(shared|isolated)$/.exec(req.url);
  const cookie = (req.headers.cookie || '').match(/(?:^|;\s*)account=(shared|isolated)(?:;|$)/)?.[1] || '';
  if (match) res.setHeader('set-cookie',`account=${match[1]}; Max-Age=86400; Path=/; Secure; HttpOnly; SameSite=Lax`);
  if(req.url==='/fixture-list.txt'){res.setHeader('content-type','text/plain');return res.end('||synthetic-ad.invalid^\n');}
  if (!match && !['/read','/pin','/favorite','/race'].includes(req.url)) { res.writeHead(404); return res.end(); }
  res.setHeader('content-type','text/html; charset=utf-8'); res.setHeader('cache-control','no-store');
  res.end(`<!doctype html><meta charset="utf-8"><title>Local upgrade fixture</title><body data-cookie="${cookie}"><p>Local test only</p><script>${match ? `localStorage.setItem('account',${JSON.stringify(match[1])});` : ''}document.body.dataset.storage=localStorage.getItem('account')||'';document.body.dataset.ready='yes';</script></body>`);
}
async function listen(port=0) { server=https.createServer({key,cert},fixture); await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok);});return `https://127.0.0.1:${server.address().port}`; }
async function until(fn,label,ms=12000) { const end=Date.now()+ms; let last; do { try { const r=await fn(); if(r)return r; }catch(e){last=e;} await sleep(100); }while(Date.now()<end); throw new Error('Timed out: '+label+(last?' ('+last.message+')':'')); }
async function getDebugPort(){ const s=net.createServer(); await new Promise((ok,fail)=>{s.once('error',fail);s.listen(0,'127.0.0.1',ok);});const p=s.address().port;await new Promise(ok=>s.close(ok));return p; }
async function launch(program,profile,env={}){
  const port=await getDebugPort();const electron=require(path.join(ROOT,'node_modules','electron'));const puppeteer=require('puppeteer-core');
  child=spawn(electron,[program,...(process.getuid?.()===0?['--no-sandbox']:[]),'--disable-gpu','--remote-debugging-port='+port,'--user-data-dir='+profile,'--ignore-certificate-errors-spki-list='+spki],{detached:process.platform!=='win32',env:{...process.env,SULTAN_SKIP_TOUR:'1',SULTAN_FILTER_LISTS:'http://127.0.0.1:1/none',SULTAN_SITE_LISTS:'{}',...env},stdio:['ignore','ignore','pipe']});
  let errors='';child.stderr.on('data',d=>{errors=(errors+d).slice(-600);});child.on('error',e=>{errors=e.message;});exitPromise=new Promise(ok=>child.once('exit',ok));
  browser=await until(async()=>{if(child.exitCode!==null)throw new Error(errors);return puppeteer.connect({browserURL:'http://127.0.0.1:'+port,defaultViewport:null,protocolTimeout:8000});},'Electron debug port',16000);
}
async function windowOf(name){return until(async()=>(await browser.pages()).find(p=>p.url().includes('/'+name+'.html')),name);}
async function unlock(first=false,pw=password){
  const p=await windowOf('lock');await sleep(1000);
  await p.evaluate(async(pw,first)=>{await window.sultan.authState();await new Promise(r=>setTimeout(r,150));document.getElementById('pw').value=pw;if(first)document.getElementById('pw2').value=pw;},pw,first);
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
// Real disposable profile reads, never against a user's profile. Compare the encrypted payload
// as well as native shell observations, since logins:list deliberately hides the password.
const tags = {'v2.8.5':false,'v3.1.0':false,'v3.1.3':false,'v3.1.7':true,'v3.1.9': true, 'v3.3.0': true, 'v3.3.1': true, 'v3.4.0': true, 'v3.4.1': true, 'v3.4.2': true};
const chosenSettings={startPage:'sultan',keepSignedIn:true,keepHistory:true,restoreTabs:true,autoUpdate:false,idleMinutes:0,dialPictures:false,compactTabs:true,pageFilter:'mono',uiDensity:'compact'};
const chosenKey='CommandOrControl+Alt+F9';
const readJSON=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const writeJSON=(file,data)=>fs.writeFileSync(file,JSON.stringify(data));
function profileData(profile,pw=password){
  const {deriveVaultKey,unwrapKey}=require(path.join(ROOT,'password'));
  const auth=readJSON(path.join(profile,'auth.json')),derived=deriveVaultKey(pw,auth),key=auth.wrap?unwrapKey(auth.wrap,derived):derived;
  assert(key,'fixture vault key must unwrap');const bytes=fs.readFileSync(path.join(profile,'vault.bin'));
  const decipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(12,28));
  try{return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'));}finally{key.fill(0);derived.fill(0);}
}
function initProfile(profile){fs.mkdirSync(profile);writeJSON(path.join(profile,'settings.json'),{idleMinutes:0,autoUpdate:false,startPage:'sultan',dialPictures:false});}
function fixtureMedia(folder){const f=path.join(folder,'fixture.mp4'); // Original silent 16x16 black frame (H.264 MP4), generated with ffmpeg. Test transfer, not playback.
  fs.writeFileSync(f,Buffer.from('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMUbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAGQAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAj90cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAGQAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAABkAAAAAAABAAAAAAG3bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAABABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABYm1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAASJzdGJsAAAAvnN0c2QAAAAAAAAAAQAAAK5hdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANGF2Y0MBZAAK/+EAF2dkAAqs2V7ARAAAAwAEAAADAFA8SJZYAQAGaOvjyyLA/fj4AAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAN2QAAAAAAAAABhzdHRzAAAAAAAAAAEAAAABAAAEAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAALFAAAAAQAAABRzdGNvAAAAAAAAAAEAAANEAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2MS43LjEwMwAAAAhmcmVlAAACzW1kYXQAAAKuBgX//6rcRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY0IHIzMTA4IDMxZTE5ZjkgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDIzIC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MyBkZWJsb2NrPTE6MDowIGFuYWx5c2U9MHgzOjB4MTEzIG1lPWhleCBzdWJtZT03IHBzeT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MTYgY2hyb21hX21lPTEgdHJlbGxpcz0xIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25lPTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9MSBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTMgYl9weXJhbWlkPTIgYl9hZGFwdD0xIGJfYmlhcz0wIGRpcmVjdD0xIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49MTAgc2NlbmVjdXQ9NDAgaW50cmFfcmVmcmVzaD0wIHJjX2xvb2thaGVhZD00MCByYz1jcmYgbWJ0cmVlPTEgY3JmPTIzLjAgcWNvbXA9MC42MCBxcG1pbj0wIHFwbWF4PTY5IHFwc3RlcD00IGlwX3JhdGlvPTEuNDAgYXE9MToxLjAwAIAAAAAPZYiEADf//vbw/gU2VgTB','base64'));return f;
}
async function seed(shell,base,hasSaved,extra=false){
  await shell.evaluate(async(base,patch,key,hasSaved,extra)=>{
    const api=window.sultan,need=(ok,label)=>{if(!ok)throw Error('seed '+label);};
    settings=await api.setSettings(patch);for(const [k,v] of Object.entries(patch))need(settings[k]===v,k);
    need((await api.setKey('panicKey',key))?.ok,'shortcut');
    // Same local appearance preference as the Settings control (works across the old look choices).
    visual.shellTheme='light';localStorage.setItem('sultan-shellTheme','light');
    document.documentElement.dataset.shellTheme='light';
    const ws=[{id:1,name:'Work',...(extra?{own:true}:{})},{id:2,name:'Play'}];
    need(await api.workspacesSet(ws),'workspace');workspaces=ws;drawWorkspaces();
    await api.vaultAdd({url:base+'/favorite',title:'Upgrade favorite'});
    await api.loginsSave({origin:base,username:'fixture-user',password:'only-a-test-login'});
    const rule='||synthetic-ad.invalid^';const filters=await api.saveFilters({lists:extra?base+'/fixture-list.txt':'',rules:rule});need(filters?.rules?.includes(rule),'own rule');
    if(extra)need(filters.lists.includes(base+'/fixture-list.txt'),'custom list');
    need((typeof api.savedTabsSave==='function')===hasSaved,'saved tabs capability');
    if(hasSaved)need(await api.savedTabsSave({name:'Test group',tabs:[{url:base+'/favorite',title:'Saved fixture'}]},false)==='saved','saved tabs');
    const t=newTab(base+'/pin',{ws:0,restored:{title:'Upgrade pin'},pinned:true,quiet:true});
    if(extra)newTab(base+'/pin',{ws:1,restored:{title:'Own pin'},pinned:true,quiet:true});
    need(await api.pinsSet([{url:base+'/pin',title:'Upgrade pin'},...(extra?[{url:base+'/pin',title:'Own pin',ws:1}]:[])]),'pins');
    need((await api.videosImport())?.added===1,'private media');
    if(extra){const first=await api.changeBookmark({op:'folder',title:'Fixture folder'});need(first.ok,'favorite folder');const folder=first.favorites.find(x=>x.type==='folder'&&x.title==='Fixture folder');const nested=await api.changeBookmark({op:'folder',title:'Nested fixture',folderId:folder.id});need(nested.ok,'nested folder');const sub=nested.favorites.find(x=>x.type==='folder'&&x.title==='Nested fixture');await api.vaultAdd({url:base+'/race',title:'Nested favorite',folderId:sub.id});await api.laterAdd({url:base+'/favorite',title:'Watch fixture'});await api.videoPrefSet('fixture.invalid',{rate:1.75,volume:0.25,zoom:1.5});
      need(await api.panelsSet([{url:base+'/favorite',title:'Panel fixture'}]),'sidebar site');
      need((await api.autofillSave('address',{id:'fixture1',name:'Synthetic Test',street:'Imaginary street',city:'Test City'})).ok,'address');
      need((await api.autofillSave('card',{id:'fixture2',name:'Synthetic Test',number:'4111111111111111',expMonth:4,expYear:2099})).ok,'test card');
      need(await api.wallpaperSet('data:image/jpeg;base64,AA=='),'wallpaper marker');
    }
  },base,chosenSettings,chosenKey,hasSaved,extra);
  await open(shell,base+'/login/shared');await signed(shell,base,0,'shared');
  if(extra){await open(shell,base+'/login/isolated',1);await signed(shell,base,1,'isolated');}
  await sleep(3600);
}
function checkSeed(data,base,hasSaved,extra=false){
  assert(data.favorites.some(f=>f.url===base+'/favorite'&&f.title==='Upgrade favorite'),'favorite seed');
  assert(data.logins.some(l=>l.origin===base&&l.username==='fixture-user'&&l.password==='only-a-test-login'),'login seed including password');
  assert(data.history.some(h=>h.url===base+'/login/shared'),'history seed');
  assert(data.pinnedTabs.some(t=>t.url===base+'/pin'&&!t.ws),'pin seed');
  assert(data.workspaces.some(w=>w.id===1&&w.name==='Work')&&data.workspaces.some(w=>w.id===2&&w.name==='Play'),'workspace seeds');
  assert(data.ownRules.includes('||synthetic-ad.invalid^'),'rule seed');
  assert.equal(!!data.savedTabs?.some(s=>s.name==='Test group'&&s.tabs[0].url===base+'/favorite'),hasSaved,'saved tab seed');
  assert(data.privateVideos.some(v=>v.title==='fixture'&&v.size>0),'video seed');
  if(extra){assert(data.favorites.some(f=>f.url===base+'/race'&&f.folderId),'nested favorite');assert(data.workspaces.some(w=>w.own&&w.name==='Work'));assert(data.pinnedTabs.some(p=>p.ws===1));assert(data.watchLater.length);assert(data.videoPrefs['fixture.invalid']);assert(data.autofill.addresses.length&&data.autofill.cards.length);assert(data.sidePanels.length);assert(data.wallpaper);}
}
async function checkShell(shell,base,hasSaved,expectOld=true){
  const d=await shell.evaluate(async()=>({init:await window.sultan.init(),look:visual.shellTheme,stored:localStorage.getItem('sultan-shellTheme'),logins:await window.sultan.loginsList(),filters:await window.sultan.filters(),videos:await window.sultan.videosList(),saved:window.sultan.savedTabsList?await window.sultan.savedTabsList():[]}));
  assert.equal(d.init.mode,'real');assert.equal(d.init.vaultProblem,false);
  assert(d.init.favorites.some(f=>f.url===base+'/favorite'&&f.title==='Upgrade favorite'));
  assert(d.logins.some(l=>l.origin===base&&l.username==='fixture-user'));
  assert(d.init.history.some(h=>h.url===base+'/login/shared'));
  assert(d.init.pinned.some(p=>p.url===base+'/pin'&&!p.ws));
  assert(d.init.workspaces.some(w=>w.id===1&&w.name==='Work'));
  assert(d.filters.rules.includes('||synthetic-ad.invalid^'));
  assert(d.videos.some(v=>v.title==='fixture'));
  assert.equal(d.saved.some(s=>s.name==='Test group'),hasSaved);
  if(expectOld){for(const [k,v] of Object.entries(chosenSettings))assert.equal(d.init.settings[k],v,k);assert.equal(d.init.settings.panicKey,chosenKey);assert.equal(d.look,'light');assert.equal(d.stored,'light');}
}
// Preservation oracle: every old record remains. History may grow when the local fixture is revisited;
// compare an earlier non-revisited URL and its metadata. Tabs may legitimately gain newer visits.
function compareUpgrade(before,after,hasSaved,base){
  for(const k of ['favorites','logins','pinnedTabs','workspaces','ownRules','privateVideos'])assert.deepEqual(after[k],before[k],k);
  if(hasSaved)assert.deepEqual(after.savedTabs,before.savedTabs,'saved tabs');else assert.deepEqual(after.savedTabs,[],'new feature starts empty');
  const known=before.history.find(h=>h.url===base+'/login/shared');assert(known,'old history control');
  assert.deepEqual(after.history.find(h=>h.url===known.url),known,'old historical visit');
}
async function fixturesOnly(){
  const base=await listen(); const request=(route,cookie)=>new Promise((ok,fail)=>https.get(base+route,{ca:cert,headers:cookie?{cookie}:{}},r=>{let body='';r.on('data',d=>body+=d);r.on('end',()=>ok({status:r.statusCode,cookie:r.headers['set-cookie'],body}));}).on('error',fail));
  for(const name of ['shared','isolated']){const r=await request('/login/'+name);assert.equal(r.status,200);assert(r.cookie[0].includes('account='+name+';'));assert(r.body.includes(`setItem('account',"${name}")`));assert((await request('/read','account='+name)).body.includes('data-cookie="'+name+'"'));}
  assert.equal((await request('/fixture-list.txt')).body,'||synthetic-ad.invalid^\n');
  const b={favorites:[{url:'a'}],logins:[{password:'b'}],pinnedTabs:[],workspaces:[],ownRules:[],privateVideos:[],savedTabs:[{name:'x'}],history:[{url:base+'/login/shared',at:10}]};compareUpgrade(b,structuredClone(b),true,base);
  for(const field of ['favorites','logins','savedTabs','history']){const bad=structuredClone(b);bad[field]=[];assert.throws(()=>compareUpgrade(b,bad,true,base),undefined,field+' missing must fail');}
  console.log('PASS HTTPS fixture, custom list, cookie/storage controls, and four loss mutations (no Electron)');
}
async function run(){
  makeTls();if(process.argv.includes('--fixtures-only'))return fixturesOnly();
  const tag=process.env.SULTAN_START_VERSION;assert(Object.hasOwn(tags,tag),'SULTAN_START_VERSION=one of '+Object.keys(tags).join(', '));assert(part<=3,'only PART=1..3');
  const requested=process.env.SULTAN_339_DIR, folder=part===1?(requested?path.resolve(requested):fs.mkdtempSync(path.join(os.tmpdir(),'sultan-339-'))):requested&&path.resolve(requested);
  assert(folder,'use SULTAN_339_DIR printed by part 1');
  const stateFile=path.join(folder,'state.json'),profile=path.join(folder,'profile'),old=path.join(folder,'old'),media=path.join(folder,'fixture.mp4');let state;
  if(part===1){if(requested)fs.mkdirSync(folder);assert.equal(fs.readdirSync(folder).length,0,'fresh test directory');initProfile(profile);fs.mkdirSync(old);fixtureMedia(folder);fs.mkdirSync(path.join(folder,'out'));
    const tar=path.join(folder,'old.tar');execFileSync('git',['archive','--format=tar','--output='+tar,tag],{cwd:ROOT,timeout:6000});execFileSync('tar',['-xf',tar,'-C',old],{timeout:8000});fs.unlinkSync(tar);
    assert.equal(readJSON(path.join(old,'package.json')).version,tag.slice(1));fs.symlinkSync(path.join(ROOT,'node_modules'),path.join(old,'node_modules'),process.platform==='win32'?'junction':'dir');
    await listen();state={magic:'sultan-upgrade-339',tag,port:server.address().port,finished:0};writeJSON(stateFile,state);console.log('SULTAN_339_DIR='+folder);
  }else{state=readJSON(stateFile);assert.equal(state.magic,'sultan-upgrade-339');assert.equal(state.tag,tag);assert.equal(state.finished,part-1);await listen(state.port);}
  const base='https://127.0.0.1:'+state.port;await launch(part===1?old:ROOT,profile,{SULTAN_DIALOG_PATH:media,SULTAN_DOWNLOAD_DIR:path.join(folder,'out')});let shell=await unlock(part===1);
  if(part===1){await seed(shell,base,tags[tag]);await quit(shell);const before=profileData(profile);checkSeed(before,base,tags[tag]);writeJSON(path.join(folder,'before.json'),before);}
  else{await checkShell(shell,base,tags[tag]);await signed(shell,base,0,'shared');
    const out=path.join(folder,'out','fixture.mp4');if(fs.existsSync(out))fs.unlinkSync(out);
    const result=await shell.evaluate(async()=>{const v=(await window.sultan.videosList()).find(v=>v.title==='fixture');return window.sultan.videosExport(v.id);});assert(result.ok,'export encrypted fixture');assert.deepEqual(fs.readFileSync(out),fs.readFileSync(media),'private media bytes');
    if(part===3){await shell.evaluate(()=>window.sultan.lock()).catch(()=>{});shell=await unlock();await checkShell(shell,base,tags[tag]);await signed(shell,base,0,'shared');}
    await quit(shell);compareUpgrade(readJSON(path.join(folder,'before.json')),profileData(profile),tags[tag],base);
  }
  state.finished=part;writeJSON(stateFile,state);console.log('PASS '+tag+' part '+part+'; synthetic profile retained at '+folder);
}
function cleanup(){kill();browser?.disconnect();server?.close();fs.rmSync(tlsDir,{recursive:true,force:true});clearTimeout(timer);}
if(require.main===module){deadline();run().catch(e=>{console.error('FAIL',e.message);process.exitCode=1;}).finally(cleanup);}
module.exports={ROOT,password,newPassword,part,deadline,cleanup,makeTls,listen,launch,unlock,quit,open,signed,seed,checkSeed,checkShell,profileData,initProfile,fixtureMedia,readJSON,writeJSON,until,sleep,fixturesOnly};
