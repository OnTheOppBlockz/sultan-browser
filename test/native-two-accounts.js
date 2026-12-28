// JOBS-336. PART=1..5, one independent <60s process per part. Local synthetic accounts only.
// For native use SULTAN_336_TLS_CERT and SULTAN_336_TLS_KEY: a LOCAL test certificate trusted
// by the test machine for app336.test and auth.app336.test. No certificate bypass, no public visits.
// --fixtures-only checks routes and server-side evidence, not Electron/session isolation.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),https=require('node:https'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const PASS='local-two-accounts-336';
function fixtures(tls){
 const hits=[];let port,failB=false,secure=!!tls;
 const origin=(host='app336.test')=>(secure?'https':'http')+'://'+host+':'+port;
 const app=(q,r)=>{
  const u=new URL(q.url,'http://fixture'),who=(/\bwho=(A|B)\b/.exec(q.headers.cookie||'')||[])[1]||'none';
  hits.push({path:u.pathname,query:u.search,who,host:q.headers.host});
  r.setHeader('Cache-Control','no-store');
  if(u.pathname==='/list')return r.end('! local only\n/ad.js$script\n');
  if(u.pathname==='/who'){r.setHeader('Content-Type','application/json');return r.end(JSON.stringify({who}));}
  if(u.pathname==='/worker.js'){r.setHeader('Content-Type','application/javascript');return r.end(`self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('message',e=>e.waitUntil((async()=>{const cache=await caches.open('fixture336');if(e.data.set)await cache.put('/worker-marker',new Response(e.data.set));const value=await cache.match('/worker-marker');const who=await (await fetch('/who')).json();e.ports[0].postMessage({marker:value?await value.text():null,who:who.who});})()));`);}
  if(u.pathname==='/same.bin'){
   if(who==='B'&&failB){r.writeHead(200,{'Content-Disposition':'attachment; filename="same.bin"','Content-Length':40000});r.write('B');return setTimeout(()=>r.destroy(),100);}
   r.writeHead(200,{'Content-Disposition':'attachment; filename="same.bin"','Content-Type':'application/octet-stream'});return r.end(who);
  }
  if(u.pathname==='/slow'){r.writeHead(200,{'Content-Type':'text/html'});r.write('<title>Slow</title>');return setTimeout(()=>r.end('<p>Done</p>'),4000);}
  if(u.pathname==='/auth'){r.setHeader('Content-Type','text/html');return r.end('<title>Local sign in</title><script>window.opener?.postMessage({fixture336:true,who:'+JSON.stringify(who)+'},'+JSON.stringify(origin())+');setTimeout(()=>window.close(),300)</script>');}
  const login=u.pathname==='/login'&&['A','B'].includes(u.searchParams.get('u'))?u.searchParams.get('u'):null;
  if(login)r.setHeader('Set-Cookie','who='+login+'; Domain=.app336.test; Path=/; Max-Age=86400; SameSite=Lax'+(secure?'; Secure':''));
  r.setHeader('Content-Type','text/html');
  r.end('<!doctype html><title>'+ (login||who)+'</title><style>body{margin:0}a,button{display:block;height:35px;width:200px}</style><a id="tab" href="/tab" target="_blank">New tab</a><a id="middle" href="/middle">Middle click</a><button id="win" onclick="window.open(\'/window\',\'localwin\',\'width=400,height=300\')">New window</button><button id="auth" onclick="window.open(\''+origin('auth.app336.test')+'/auth\',\'localAuth\',\'width=520,height=680\')">Sign-in window</button><a id="download" href="/same.bin" download>Download</a><script>window.addEventListener("message",e=>{if(e.origin==='+JSON.stringify(origin('auth.app336.test'))+'&&e.data?.fixture336)window.authResult=e.data.who});window.identity=async function(set){const who=(await (await fetch("/who")).json()).who;if(set)localStorage.setItem("fixture336",set);const db=await new Promise((ok,no)=>{const a=indexedDB.open("fixture336",1);a.onupgradeneeded=()=>a.result.createObjectStore("accounts");a.onsuccess=()=>ok(a.result);a.onerror=no});if(set)await new Promise((ok,no)=>{const t=db.transaction("accounts","readwrite");t.objectStore("accounts").put(set,"marker");t.oncomplete=ok;t.onerror=no});const idb=await new Promise((ok,no)=>{const a=db.transaction("accounts").objectStore("accounts").get("marker");a.onsuccess=()=>ok(a.result||null);a.onerror=no});db.close();let worker=null;if(navigator.serviceWorker){const reg=await navigator.serviceWorker.register("/worker.js");await navigator.serviceWorker.ready;const ch=new MessageChannel();worker=await new Promise((ok,no)=>{const timer=setTimeout(()=>no(Error("worker timeout")),2500);ch.port1.onmessage=e=>{clearTimeout(timer);ok(e.data)};(reg.active||navigator.serviceWorker.controller).postMessage({set},[ch.port2])});}return{who,local:localStorage.getItem("fixture336"),idb,worker}}</script>');
 };
 const s=tls?https.createServer(tls,app):http.createServer(app);
 return {hits,origin,setFail(v){failB=v},async listen(){await new Promise((ok,no)=>{s.once('error',no);s.listen(0,'127.0.0.1',ok)});port=s.address().port;return port;},close(){s.closeAllConnections();s.close();}};
}
async function selfCheck(){
 const f=fixtures(),port=await f.listen(),url='http://127.0.0.1:'+port;
 try{for(const who of ['A','B']){let r=await fetch(url+'/login?u='+who);assert.match(r.headers.get('set-cookie'),new RegExp('who='+who));for(const p of ['/who','/tab','/window','/middle','/auth','/same.bin','/worker.js']){r=await fetch(url+p,{headers:{cookie:'who='+who}});assert(r.ok);assert.equal(f.hits.at(-1).who,who);if(p==='/same.bin')assert.equal(await r.text(),who);else await r.text()}}
  f.setFail(true);const r=await fetch(url+'/same.bin',{headers:{cookie:'who=B'}});await assert.rejects(r.text());f.setFail(false);assert.equal(await (await fetch(url+'/same.bin',{headers:{cookie:'who=B'}})).text(),'B');
  console.log('PASS synthetic server identities, cookie headers, links, service worker route, download failure/recovery. Native NOT RUN.');
 }finally{f.close()}
}
async function native(){
 const {start,sleep}=require('./app');const part=Number(process.env.PART);
 const cert=process.env.SULTAN_336_TLS_CERT,key=process.env.SULTAN_336_TLS_KEY;
 assert(cert&&key,'Provide local, test-trusted TLS certificate and key; no security bypass');
 const f=fixtures({cert:fs.readFileSync(cert),key:fs.readFileSync(key)});await f.listen();
 const ud=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-accounts336-')),dl=path.join(ud,'dl'),resources=path.join(ud,'resources.json');fs.mkdirSync(dl);fs.writeFileSync(resources,'{"scriptlets":[],"redirects":[]}');
 if(process.platform==='win32')process.env.TEST_SANDBOX='1';const opts={env:{SULTAN_FILTER_LISTS:f.origin()+'/list',SULTAN_RESOURCES:resources,SULTAN_SITE_LISTS:'{}',SULTAN_DOWNLOAD_DIR:dl},args:['--no-proxy-server',...(process.env.SULTAN_336_TRUST_ANY?['--ignore-certificate-errors']:[]),'--host-resolver-rules=MAP app336.test 127.0.0.1, MAP auth.app336.test 127.0.0.1']};
 let s,m;
 try{
  s=await start(ud,opts);m=await s.unlock(PASS,true);await m.evaluate(()=>saveSetting({restoreTabs:true,keepSignedIn:true}));
  const wait=async(fn,ms=4000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn().catch(()=>false))return true;await sleep(100)}return false};
  const go=async(p)=>{await m.evaluate(u=>newTab(u),f.origin()+p);assert(await wait(async()=>await m.evaluate(()=>current().view.getURL())===f.origin()+p),'navigation did not arrive '+p);await sleep(900)};
  const guest=js=>m.evaluate(js=>current().view.executeJavaScript(js),js);
  const switchWs=async(id)=>{await m.evaluate(id=>switchWorkspace(id),id);await sleep(900)};
  const expected=async(who,set,strict=true)=>{const x=await guest('window.identity('+JSON.stringify(set)+')');assert.equal(x.who,who,'WRONG SERVER ACCOUNT');for(const v of [x.local,x.idb,x.worker?.marker]){if(strict)assert.equal(v,who,'storage identity mismatch');else assert(v===null||v===who,'foreign storage identity')}assert.equal(x.worker?.who,who,'WRONG SERVICE WORKER ACCOUNT');console.log(JSON.stringify({part,who,identity:x}));};
  const assertHit=async(p,who,from)=>{assert(await wait(async()=>f.hits.slice(from).some(x=>x.path===p)),'missing '+p);const a=f.hits.slice(from).filter(x=>x.path===p);assert(a.every(x=>x.who===who),'WRONG SERVER ACCOUNT '+JSON.stringify(a));console.log(JSON.stringify({part,path:p,who,requests:a.length}));};
  const click=async(sel,button='left')=>{await sleep(900);const xy=await m.evaluate(async sel=>{const r=current().view.getBoundingClientRect(),b=await current().view.executeJavaScript('document.querySelector('+JSON.stringify(sel)+').getBoundingClientRect().toJSON()');return[r.x+b.x+b.width/2,r.y+b.y+b.height/2]},sel);await m.mouse.click(...xy,{button});await sleep(500)};
  await go('/login?u=A');await expected('A','A');
  await m.evaluate(async()=>{addWorkspace('Second');await setOwnSignIns(1,true);switchWorkspace(1)});await sleep(900);await go('/login?u=B');await expected('B','B');
  if(part===1){
   for(const [id,who] of [[0,'A'],[1,'B']]){await switchWs(id);for(const [sel,p,button] of [['#tab','/tab','left'],['#window','/window','left'],['#middle','/middle','middle'],['#auth','/auth','left']]){
     await go('/page');const n=f.hits.length;await click(sel==='#window'?'#win':sel,button);await assertHit(p,who,n);
     if(p==='/auth'){assert(await wait(async()=>await guest('window.authResult')===who),'auth completion did not reach opener');}
     if(p==='/window'){const w=(await s.browser.pages()).find(x=>x.url().endsWith('/window'));if(w)await w.close();}
   }}
  }else if(part===2){
   await m.evaluate(()=>{window.fixtureDownloads336=[];window.sultan.onDownload(d=>window.fixtureDownloads336.push(d))});
   await switchWs(0);await go('/page');let n=f.hits.length;await click('#download');await assertHit('/same.bin','A',n);assert(await wait(async()=>fs.readdirSync(dl).some(x=>fs.readFileSync(path.join(dl,x),'utf8')==='A')),'main download missing');
   await switchWs(1);await go('/page');n=f.hits.length;await click('#download');await assertHit('/same.bin','B',n);assert(await wait(async()=>fs.readdirSync(dl).some(x=>fs.readFileSync(path.join(dl,x),'utf8')==='B')),'space download missing');
   for(const name of fs.readdirSync(dl)){const file=path.join(dl,name);if(fs.readFileSync(file,'utf8')==='B')fs.unlinkSync(file)}
   f.setFail(true);n=f.hits.length;await click('#download');await assertHit('/same.bin','B',n);
   // a broken connection only pauses a download, so that it can go on; here it is given up and then tried again
   const last=()=>m.evaluate(()=>window.fixtureDownloads336.at(-1));assert(await wait(async()=>(await last()).paused),'the broken download did not stop');await m.evaluate(id=>window.sultan.downloadAction(id,'cancel'),(await last()).id);
   assert(await wait(async()=>await m.evaluate(()=>window.fixtureDownloads336.some(d=>d.retryable&&['cancelled','failed','interrupted'].includes(d.state))),8000),'retryable B download not observed');
   const id=await m.evaluate(()=>window.fixtureDownloads336.findLast(d=>d.retryable&&['cancelled','failed','interrupted'].includes(d.state)).id);
   f.setFail(false);await switchWs(0);n=f.hits.length;await m.evaluate(id=>window.sultan.downloadAction(id,'retry'),id);await assertHit('/same.bin','B',n);assert(await wait(async()=>fs.readdirSync(dl).some(x=>fs.readFileSync(path.join(dl,x),'utf8')==='B')),'space retry did not save B bytes');
  }else if(part===3){
   await switchWs(0);await go('/move');let n=f.hits.length;await m.evaluate(()=>{moveToWs([current()],1);applyWsVisibility();drawWorkspaces()});await assertHit('/move','B',n);await expected('B',null);
   await go('/closed');await m.evaluate(()=>closeTab(current().id));await sleep(500);await switchWs(0);n=f.hits.length;await m.evaluate(()=>reopenClosed(closedTabs.at(-1).id));await assertHit('/closed','B',n);await expected('B',null);
   const url=f.origin()+'/saved';await m.evaluate(async url=>{const r=await window.sultan.savedTabsSave({name:'fixture 336',tabs:[{url,title:'Local',active:true}]},false);if(!r)throw Error('save failed')},url);
   for(const [id,who] of [[0,'A'],[1,'B']]){await switchWs(id);n=f.hits.length;await m.evaluate(async()=>{const set=await window.sultan.savedTabsOpen('fixture 336');openSavedSet(set)});await assertHit('/saved',who,n);await expected(who,null)}
  }else if(part===4){
   await sleep(5000);let n=f.hits.length;await m.evaluate(url=>newTab(url),f.origin()+'/slow');await assertHit('/slow','B',n);await m.evaluate(()=>window.sultan.lock());await sleep(1600);m=await s.unlock(PASS);for(const [id,who] of [[0,'A'],[1,'B']]){await switchWs(id);await go('/page');await expected(who,null,false);}
  }else if(part===5){
   await sleep(5500);assert(await s.quit(),'app did not quit cleanly');s=await start(ud,opts);m=await s.unlock(PASS);for(const [id,who] of [[0,'A'],[1,'B']]){await switchWs(id);await go('/page');await expected(who,null,false);}
  }
  assert.equal(s.errors.length,0,JSON.stringify(s.errors));console.log('PASS native part '+part);
 }finally{if(s)await s.kill().catch(()=>{});f.close();fs.rmSync(ud,{recursive:true,force:true})}
}
if(process.argv.includes('--fixtures-only'))selfCheck().catch(e=>{console.error(e.stack);process.exitCode=1});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e.stack);process.exitCode=1});
else{const p=Number(process.env.PART);assert(Number.isInteger(p)&&p>=1&&p<=5,'PART=1..5');const c=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL shard exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(c.pid),'/T','/F']);else try{process.kill(-c.pid,'SIGKILL')}catch{}process.exitCode=1},57000);c.on('exit',(code,signal)=>{clearTimeout(timer);process.exitCode||=code||(signal?1:0)});c.on('error',e=>{clearTimeout(timer);console.error(e.stack);process.exitCode=1});}
