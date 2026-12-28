// Local generic-provider migration acceptance. Never downloads or starts a real installer.
// node test/native-update-website-339.cjs --fixtures-only
// PART=1..6 node test/native-update-website-339.cjs (Electron + display; xvfb-run -a on Linux).
// Each independent part has a 57-second watchdog; every case retries the same updater.
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),vm=require('node:vm'),assert=require('node:assert/strict'),{spawn,spawnSync}=require('node:child_process');
const {sign,problem}=require('../update-check');
const makeKey=()=>{const k=crypto.generateKeyPairSync('ed25519');return {private:k.privateKey,public:k.publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64')}};
const goodVersion='999.9.9',oldVersion='0.0.1';
const digest=b=>crypto.createHash('sha512').update(b).digest('base64');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-update339-'));
const cases=[['normal','server-down','slow'],['cut','size','wrong-signature'],['unsigned','older-version'],['manifest-first','installer-first'],['html-error','redirect'],['moved']];
async function site(){
 const key=makeKey(),wrong=makeKey(),good=Buffer.from('invented installer 339\n'.repeat(4096)),older=Buffer.from('invented old installer\n'),local=path.join(root,'payload');
 const info=async(version,bytes,by=key,declared=bytes.length)=>{fs.writeFileSync(local,bytes);const signature=by?await sign(local,version,by.private):null;return {version,bytes,signature,declared,sha512:digest(bytes),name:'S-'+version+'.exe'}};
 const normal=await info(goodVersion,good),old=await info(oldVersion,older),bad=await info(goodVersion,good,wrong),unsigned=await info(goodVersion,good,null),size=await info(goodVersion,good,key,good.length+37);
 const yaml=x=>'version: '+x.version+'\nfiles:\n  - url: '+x.name+'\n    sha512: '+x.sha512+'\n    size: '+x.declared+'\npath: '+x.name+'\nsha512: '+x.sha512+'\nreleaseDate: "2026-12-28T00:00:00.000Z"\n'+(x.signature?'sultanSignature: '+x.signature+'\n':'');
 let mode='normal',base,alternate,bodyRequests=0;const logs=[];
 function handler(q,r,other){const p=new URL(q.url,'http://fixture').pathname;logs.push({other,p,mode});r.setHeader('Cache-Control','no-store');
  if(mode==='server-down'&&!other){r.destroy();return}
  if((mode==='redirect'||mode==='moved')&&!other){r.writeHead(302,{Location:alternate+p});return r.end()}
  if(p.endsWith('.yml')){
   if(mode==='html-error'){r.setHeader('Content-Type','text/html');return r.end('<html><title>Temporary outage</title></html>')}
   const x=mode==='wrong-signature'?bad:mode==='unsigned'?unsigned:mode==='older-version'||mode==='installer-first'?old:mode==='size'?size:normal;
   r.setHeader('Content-Type','text/yaml');if(mode==='slow')return setTimeout(()=>r.end(yaml(x)),4500);return r.end(yaml(x));
  }
  bodyRequests++;
  if(mode==='manifest-first'||(mode==='installer-first'&&p.endsWith(old.name))){r.writeHead(404);return r.end('not available')}
  if(mode==='cut'){r.writeHead(200,{'Content-Length':normal.bytes.length});r.write(normal.bytes.subarray(0,1000));return setTimeout(()=>r.destroy(),80)}
  const x=p.endsWith(old.name)?old:normal;r.writeHead(200,{'Content-Length':x.bytes.length,'Content-Type':'application/octet-stream'});return r.end(x.bytes);
 }
 const first=http.createServer((q,r)=>handler(q,r,false)),second=http.createServer((q,r)=>handler(q,r,true));
 for(const [s,h] of [[first,'127.0.0.1'],[second,'127.0.0.1']])await new Promise((ok,no)=>{s.once('error',no);s.listen(0,h,ok)});
 base='http://127.0.0.1:'+first.address().port;alternate='http://localhost:'+second.address().port;
 return {base,alternate,key,normal,old,bad,unsigned,size,yaml,logs,get bodyRequests(){return bodyRequests},set(m){mode=m},close(){for(const s of [first,second]){s.closeAllConnections();s.close()}}};
}
async function selfcheck(){
 const f=await site();try{
  const request=(suffix='/latest.yml',url=f.base)=>fetch(url+suffix).catch(e=>{e.message+=' '+url+suffix+' '+e.cause;throw e});const p=path.join(root,'signed');
  for(const [mode,expect] of [['normal',''],['wrong-signature','wrong signature'],['unsigned','not signed'],['size','']]){
   f.set(mode);const y=await (await request()).text();const x=mode==='wrong-signature'?f.bad:mode==='unsigned'?f.unsigned:mode==='size'?f.size:f.normal;assert.equal(y,f.yaml(x));fs.writeFileSync(p,Buffer.from(await (await request('/'+x.name)).arrayBuffer()));assert.equal(await problem(p,{version:x.version,sultanSignature:x.signature},[f.key.public]),expect);
  }
  f.set('server-down');await assert.rejects(request());f.set('cut');const cut=await request('/'+f.normal.name);await assert.rejects(cut.arrayBuffer());
  f.set('slow');assert.equal(await (await request()).text(),f.yaml(f.normal));
  f.set('manifest-first');assert.equal((await request('/'+f.normal.name)).status,404);
  f.set('installer-first');assert.equal(await (await request()).text(),f.yaml(f.old));assert.equal((await request('/'+f.normal.name)).status,200);
  f.set('older-version');assert.equal(await (await request()).text(),f.yaml(f.old));
  f.set('html-error');assert.match(await (await request()).text(),/<html>/);
  for(const name of ['redirect','moved']){f.set(name);const r=await request();assert(r.url.startsWith(f.alternate));assert.equal(await r.text(),f.yaml(f.normal))}
  f.set('normal');assert.equal(await (await request()).text(),f.yaml(f.normal));console.log('PASS 13 local provider fault shapes, real signature helper, recovery route; no Electron run.');
 }finally{f.close();fs.rmSync(root,{recursive:true,force:true})}
}
async function native(){
 const {app}=require('electron');app.setPath('userData',path.join(root,'userData'));const watchdog=setTimeout(()=>{console.error('FAIL 57 second watchdog');app.exit(1)},57000);
 await app.whenReady();const part=Number(process.env.PART);assert(part>=1&&part<=cases.length);const {NsisUpdater}=require('electron-updater');const f=await site();let index=0;
 try{for(const scenario of cases[part-1]){
  f.set(scenario==='moved'?'older-version':scenario);const u=new NsisUpdater({provider:'generic',url:f.base});u.logger=null;u.forceDevUpdateConfig=true;u.disableDifferentialDownload=true;
  const cfg=path.join(root,'config-'+index+'.yml');fs.writeFileSync(cfg,'provider: generic\nurl: '+f.base+'\nupdaterCacheDirName: '+path.basename(root)+'-'+index+++'\n');u.updateConfigPath=cfg;
  // Actual production updates.js, with the local real generic updater and throwaway public key.
  // Synthetic shell/IPC only; the updater itself and signature guard are real.
  const calls=new Map(),notices=[],errors=[],seen=[];let attempted=0;u.doInstall=()=>{attempted++;return false};u.on('error',e=>errors.push(String(e.message)));u.on('update-downloaded',i=>seen.push(i));
  const installed=app.getVersion();let download=null;const check=u.checkForUpdates.bind(u);u.checkForUpdates=async()=>{const r=await check();download=r?.downloadPromise||null;download?.catch(()=>{});return r};
  // Sultan asks its places in turn: here the last of them is the local one, the others do not exist
  const feed=u.setFeedURL.bind(u),asked=[];u.setFeedURL=(o)=>{asked.push(o.provider);feed({provider:'generic',url:o.provider==='github'?f.base:'http://127.0.0.1:9'})};
  const source=fs.readFileSync(path.join(__dirname,'..','updates.js'),'utf8'),mod={exports:{}};
  const req=n=>n==='electron'?{app:{isPackaged:true,getVersion:()=>app.getVersion()},ipcMain:{handle:(name,fn)=>calls.set(name,fn)}}:n==='electron-updater'?{autoUpdater:u}:n==='./package.json'?{updateKeys:[f.key.public]}:n==='./update-check'?require('../update-check'):n==='fs'?fs:assert.fail('unexpected import '+n);
  vm.runInNewContext(source,{module:mod,require:req,process:{env:{},versions:process.versions},setTimeout:()=>0,setInterval:()=>0,setImmediate});const ctx={settings:{autoUpdate:true},fromUI:()=>true,mode:'real',vaultKey:Buffer.from('fixture'),mainWin:{isDestroyed:()=>false,webContents:{send:(...a)=>notices.push(a)}},userFile:n=>path.join(root,n),downloadsRunning:()=>false};
  mod.exports(ctx).setupUpdater();
  const attempt=async()=>{const before=seen.length;const status=await calls.get('update:check')({});if(download)await download.catch(()=>{});for(let n=0;n<40&&seen.length>before&&!calls.get('update:state')({});n++)await sleep(50);return {status,ready:calls.get('update:state')({}),errors:errors.length,notices:notices.length,downloaded:seen.at(-1)?.downloadedFile||null}};
  const first=await attempt();const mayAccept=['normal','slow','redirect','size'].includes(scenario);
  if(!mayAccept){assert.equal(first.ready,null,scenario+' unexpected ready');assert.equal(notices.length,0);assert.equal(u.install(true,false),false,'unverified install guard');}
  else if(first.ready){assert.equal(first.ready,goodVersion);assert.equal(await problem(first.downloaded,{version:goodVersion,sultanSignature:f.normal.signature},[f.key.public]),'');}
  else if(scenario!=='size')assert.fail(scenario+' did not find signed installer: '+JSON.stringify(first)+errors.join(' | ').slice(0,300));
  assert.equal(attempted,0,'must not run installer');assert.equal(app.getVersion(),installed,'installed version unchanged');
  // If first offer succeeded, it should remain ready. Otherwise same updater retries on recovery.
  f.set(scenario==='moved'?'moved':'normal');
  download=null;const second=await attempt();assert.equal(second.ready,goodVersion,scenario+' recovery failed');assert.equal(attempted,0);console.log(JSON.stringify({scenario,first:{status:first.status,ready:first.ready,errors:first.errors,notices:first.notices},retry:{status:second.status,ready:second.ready,errors:second.errors,notices:second.notices},installedUnchanged:true}));
  // Disable auto-install on test process shutdown, even though no windows/installers exist.
  u.autoInstallOnAppQuit=false;
 }}finally{f.close();clearTimeout(watchdog);fs.rmSync(root,{recursive:true,force:true});for(let i=0;i<index;i++)fs.rmSync(path.join(app.getPath('cache'),path.basename(root)+'-'+i),{recursive:true,force:true});}
 app.exit(0);
}
if(process.argv.includes('--fixtures-only'))selfcheck().catch(e=>{console.error(e.stack);process.exitCode=1});
else if(process.versions.electron)native().catch(e=>{console.error(e.stack);require('electron').app.exit(1)});
else{const part=Number(process.env.PART);assert(part>=1&&part<=cases.length,'PART=1..6');const exe=require('electron'),c=spawn(exe,[...(process.platform==='linux'&&process.getuid?.()===0?['--no-sandbox']:[]),__filename],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL shard exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(c.pid),'/T','/F']);else try{process.kill(-c.pid,'SIGKILL')}catch{}process.exitCode=1},57000);c.on('exit',(n,s)=>{clearTimeout(timer);process.exitCode||=n||(s?1:0)});}
