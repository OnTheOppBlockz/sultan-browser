// Local, entirely invented sign-in/payment/confirmation fixtures; no real service or payment.
// PART=1..15, CHROMIUM and SULTAN_336_RESOURCES (authentic local resources.json).
// node test/native-scriptlet-flows-339.js --fixtures-only (server and HTML syntax only).
// One independent 57s shard, scripts on and off, same user-visible completion and server proof.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawn,spawnSync}=require('node:child_process');
const tasks=['password','signin-popup','otp','remember','signout','card-frame','bank-popup','bank-redirect','payment-poll','delayed-download','confirmed-download','question-frame','necessary-cookies','photo-upload','chat-poll'];
const rules=['no-fetch-if, url:/ad-beacon','no-xhr-if, url:/ad-xhr','nano-stb, fakeAdTimer, 10000, 0.001','aeld, click, fakeAdListener','no-window-open-if, /ad-window/','remove-cookie, /^fixture_ad$/','rmnt, script, fixtureAdText'].map(x=>'fixture339.test##+js('+x+')').join('\n');
function compile(){
 const G=require('@ghostery/adblocker'),resource=process.env.SULTAN_336_RESOURCES;assert(resource,'Set authentic resource file');const bytes=fs.readFileSync(resource,'utf8'),engine=G.FiltersEngine.parse(rules,{loadCosmeticFilters:true,loadNetworkFilters:false,loadExtendedSelectors:true});engine.updateResources(bytes,crypto.createHash('sha256').update(bytes).digest('hex'));
 const source=fs.readFileSync(path.join(__dirname,'..','ad-blocking.js'),'utf8'),start=source.indexOf('/* ---------- uBlock Origin\'s anti-ad scripts'),end=source.indexOf('/* ---------- whole ad pages',start);assert(start>=0&&end>start);let handler;const old=G.CosmeticFilter.prototype.getScript;let count=0;
 try{const get=engine.getCosmeticsFilters.bind(engine);engine.getCosmeticsFilters=o=>{const r=get(o);count=r.scripts?.length||0;return r};vm.runInNewContext(source.slice(start,end),{vm,require:n=>{assert.equal(n,'@ghostery/adblocker');return G},ipcMain:{on:(_,fn)=>handler=fn},ctx:{isPage:()=>true,settings:{adblock:true},blocker:engine,blockingPausedFor:()=>false,siteOf:()=> 'fixture339.test'},URL});const event={sender:{}};handler(event,'https://fixture339.test/');assert.equal(count,7,'all seven synthetic rules must resolve');assert.equal(typeof event.returnValue,'string');assert(event.returnValue.length>0);return event.returnValue;}finally{G.CosmeticFilter.prototype.getScript=old}
}
function page(kind,active){
 const tag=active?'<script src="/scripts.js"></script>':'';
 return '<!doctype html><meta charset="utf-8">'+tag+'<h1>Local '+kind+'</h1><label>Account <input id="account" value="invented"></label><label>Secret <input id="secret" type="password" value="not-a-real-password"></label><label>Picture <input type="file" id="image"></label><button id="begin">Continue</button><button id="confirm">Confirm</button><button id="ad-click">Synthetic ad control</button><div id="status"></div><script type="application/json" id="ordinary-data">{"viewer":"fixture"}</script><script type="application/json" id="ad-data">fixtureAdText</script><script>('+mainPage.toString()+')('+JSON.stringify(kind)+','+JSON.stringify(active)+')</script>';
}
function mainPage(kind,active){
 const $=id=>document.getElementById(id),status=$('status'),wait=ms=>new Promise(r=>setTimeout(r,ms)),mode=active?'1':'0';
 window.done=null;window.actions=[];let ordinary=0,adListener=0,adTimer=0;
 $('ad-click').addEventListener('click',function fakeAdListener(){adListener++});$('ad-click').addEventListener('click',()=>ordinary++);
 const finished=async(detail)=>{const r=await fetch('/finish?flow='+kind+'&detail='+encodeURIComponent(detail),{method:'POST'});const x=await r.json();status.textContent=x.detail;window.done=x;};
 window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.fixture339===kind)finished(e.data.detail)});
 const popup=()=>window.open('/popup?flow='+kind+'&active='+mode,'fixture-'+kind,'width=400,height=300');
 const frame=()=>{const f=document.createElement('iframe');f.id='flow-frame';f.src='/frame?flow='+kind+'&active='+mode;document.body.appendChild(f)};
 const download=()=>{const a=document.createElement('a');a.href='/download?flow='+kind;a.download='fictional.txt';a.click();return finished('download')};
 const poll=async()=>{let x;for(let i=0;i<5;i++){x=await (await fetch('/poll?flow='+kind+'&step='+i)).json();if(x.done)return finished(kind==='chat-poll'?'message received':'payment confirmed');await wait(1000)}throw Error('poll did not complete')};
 $('begin').addEventListener('click',async()=>{
  window.actions.push(kind);
  try{switch(kind){
   case 'password':await fetch('/login?remember=0',{method:'POST',body:JSON.stringify({account:$('account').value,secret:$('secret').value})});return finished('signed in');
   case 'remember':await fetch('/login?remember=1',{method:'POST',body:'invented'});return finished('remembered');
   case 'signout':await fetch('/login?remember=0',{method:'POST',body:'invented'});await fetch('/logout',{method:'POST'});return finished('signed out');
   case 'signin-popup':case 'bank-popup':return popup();
   case 'otp':for(let i=2;i>=0;i--){status.textContent=String(i);await wait(500)}return finished('code accepted');
   case 'card-frame':case 'question-frame':return frame();
   case 'bank-redirect':return location.assign('/redirect?flow='+kind+'&active='+mode);
   case 'payment-poll':case 'chat-poll':return poll();
   case 'delayed-download':await wait(5000);return download();
   case 'confirmed-download':status.textContent='Confirm local download';return;
   case 'necessary-cookies':document.cookie='necessary=yes; path=/';return finished('necessary only');
   case 'photo-upload':{const file=$('image').files[0];if(!file)throw Error('file missing');return await new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open('POST','/upload?flow='+kind);x.upload.onprogress=e=>{status.textContent='Upload progress';window.actions.push('progress')};x.onload=async()=>{await finished('photo accepted');ok()};x.onerror=no;x.send(file)})}
  }}catch(e){window.done={error:String(e)}}
 });
 $('confirm').addEventListener('click',()=>{if(kind==='confirmed-download')download()});
 window.control=async()=>{const fetchAnswer=await (await fetch('/ad-beacon')).text();const xhrAnswer=await new Promise(ok=>{const x=new XMLHttpRequest();x.open('GET','/ad-xhr');x.onload=()=>ok(x.responseText);x.onerror=()=>ok('');x.send()});setTimeout(function fakeAdTimer(){adTimer++},10000);await wait(900);$('ad-click').click();window.open('/ad-window','fixtureAdWindow');await wait(700);return{fetchAnswer,xhrAnswer,adTimer,adListener,ordinary,adCookie:document.cookie.includes('fixture_ad='),adText:$('ad-data').textContent,ordinaryText:$('ordinary-data').textContent}};
}
function childPage(flow,active,popup){return '<!doctype html>'+(active?'<script src="/scripts.js"></script>':'')+'<h1>Local '+flow+'</h1><label>Fictional data <input value="fixture"></label><button id="approve">Approve</button><script>document.getElementById("approve").onclick=()=>{'+(popup?'window.opener':'parent')+'.postMessage({fixture339:'+JSON.stringify(flow)+',detail:'+JSON.stringify(popup?(flow==='signin-popup'?'signed in popup':'bank approved'):flow==='card-frame'?'card confirmed':'question answered')+'},location.origin);'+(popup?'setTimeout(()=>window.close(),300)':'')+'};</script>'}
function fixture(code=''){
 const hits=[];const s=http.createServer((q,r)=>{const u=new URL(q.url,'http://fixture'),flow=u.searchParams.get('flow'),active=u.searchParams.get('active')==='1';const cookie=q.headers.cookie||'';const record={path:u.pathname,flow,cookie,detail:u.searchParams.get('detail')};hits.push(record);r.setHeader('Cache-Control','no-store');
  const html=x=>{r.setHeader('Content-Type','text/html');r.end(x)},json=x=>{r.setHeader('Content-Type','application/json');r.end(JSON.stringify(x))};
  if(u.pathname==='/scripts.js'){r.setHeader('Content-Type','application/javascript');return r.end(code)}
  if(u.pathname==='/'){r.setHeader('Set-Cookie','fixture_ad=1; Path=/');return html(page(flow||'password',active))}
  if(u.pathname==='/popup'||u.pathname==='/frame')return html(childPage(flow,active,u.pathname==='/popup'));
  if(u.pathname==='/redirect'){r.writeHead(302,{Location:'/return?flow='+flow+'&active='+(active?'1':'0')});return r.end()}
  if(u.pathname==='/return')return html('<!doctype html>'+(active?'<script src="/scripts.js"></script>':'')+'<div>Bank returned</div><script>fetch("/finish?flow=bank-redirect&detail=bank%20returned",{method:"POST"}).then(r=>r.json()).then(x=>window.done=x)</script>');
  if(u.pathname==='/login'){r.setHeader('Set-Cookie','fixture_login=1; Path=/; SameSite=Lax'+(u.searchParams.get('remember')==='1'?'; Max-Age=86400':''));return r.end('ok')}
  if(u.pathname==='/logout'){r.setHeader('Set-Cookie','fixture_login=; Path=/; Max-Age=0');return r.end('ok')}
  if(u.pathname==='/finish')return json({detail:record.detail,signed:cookie.includes('fixture_login=1'),necessary:cookie.includes('necessary=yes'),optional:cookie.includes('optional=')});
  if(u.pathname==='/poll')return json({done:Number(u.searchParams.get('step'))>=2});
  if(u.pathname==='/download'){r.setHeader('Content-Disposition','attachment; filename="fictional.txt"');return r.end('local file')}
  if(u.pathname==='/upload'){let bytes=0;q.on('data',d=>bytes+=d.length);q.on('end',()=>{record.bytes=bytes;json({bytes})});return}
  if(u.pathname==='/ad-beacon'||u.pathname==='/ad-xhr')return r.end('synthetic ad response');
  if(u.pathname==='/ad-window')return html('<script>window.close()</script>');
  r.statusCode=404;r.end('missing');
 });return {hits,async listen(){await new Promise((ok,no)=>{s.once('error',no);s.listen(0,'127.0.0.1',ok)});return s.address().port},close(){s.closeAllConnections();s.close()}};
}
async function selfcheck(){
 const f=fixture(),port=await f.listen(),url='http://127.0.0.1:'+port;try{for(const kind of tasks){const html=await (await fetch(url+'/?flow='+kind)).text();for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);assert(html.includes('Local '+kind));const finish=await (await fetch(url+'/finish?flow='+kind+'&detail=synthetic',{method:'POST'})).json();assert.equal(finish.detail,'synthetic')}
 for(const p of ['/frame?flow=card-frame','/popup?flow=signin-popup','/redirect?flow=bank-redirect'])assert((await fetch(url+p)).ok);assert.equal(await (await fetch(url+'/download')).text(),'local file');assert.equal((await (await fetch(url+'/upload',{method:'POST',body:'image'})).json()).bytes,5);console.log('PASS 15 local flow pages, script syntax, response/confirmation/transfer routes; browser not run.')}finally{f.close()}
}
async function native(){
 const part=Number(process.env.PART);assert(part>=1&&part<=tasks.length);const kind=tasks[part-1],chromium=process.env.CHROMIUM;assert(chromium,'Set CHROMIUM');const f=fixture(compile()),port=await f.listen(),url='http://127.0.0.1:'+port;
 const puppeteer=require('puppeteer-core'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'script-flow339-')),image=path.join(tmp,'invented.png');fs.writeFileSync(image,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR5sAAAAASUVORK5CYII=','base64'));let browser;
 const wait=ms=>new Promise(r=>setTimeout(r,ms));const poll=async fn=>{for(let i=0;i<60;i++){let x=await fn();if(x)return x;await wait(100)}throw Error('expected local event absent')};
 try{browser=await puppeteer.launch({executablePath:chromium,headless:true,args:['--disable-gpu','--disable-background-networking','--no-proxy-server',...(process.platform==='linux'&&process.getuid?.()===0?['--no-sandbox']:[])]});const results=[];
 for(const active of [0,1]){const downloadPath=path.join(tmp,'downloads-'+active);fs.mkdirSync(downloadPath);const context=await browser.createBrowserContext({downloadBehavior:{policy:'allow',downloadPath}});const p=await context.newPage();await p.setRequestInterception(true);p.on('request',req=>{const u=new URL(req.url());if(u.origin===url)req.continue().catch(()=>{});else req.abort().catch(()=>{})});const from=f.hits.length;
 await p.goto(url+'/?flow='+kind+'&active='+active);await wait(900);
 if(kind==='photo-upload'){const field=await p.$('#image');await field.uploadFile(image)}
 await p.click('#begin');await wait(500);
 if(['signin-popup','bank-popup'].includes(kind)){const child=await poll(async()=> (await context.pages()).find(x=>x!==p&&x.url().includes('/popup')));await child.waitForSelector('#approve');await wait(900);await child.click('#approve');await poll(async()=>!(await context.pages()).includes(child))}
 if(['card-frame','question-frame'].includes(kind)){const frame=await poll(()=>p.frames().find(x=>x.url().includes('/frame')));await frame.waitForSelector('#approve');await wait(900);await frame.click('#approve')}
 if(kind==='confirmed-download')await p.click('#confirm');
 await p.waitForFunction(()=>window.done,{timeout:15000});const done=await p.evaluate(()=>window.done);assert(!done.error,done.error);
 if(kind.includes('download')){await poll(()=>f.hits.slice(from).some(x=>x.path==='/download'));await poll(()=>fs.existsSync(path.join(downloadPath,'fictional.txt')));assert.equal(fs.readFileSync(path.join(downloadPath,'fictional.txt'),'utf8'),'local file')}
 if(kind==='photo-upload'){assert.equal(f.hits.slice(from).find(x=>x.path==='/upload')?.bytes,fs.statSync(image).size);assert((await p.evaluate(()=>window.actions)).includes('progress'),'upload progress event missing')}
 if(kind==='remember')assert((await p.cookies()).some(x=>x.name==='fixture_login'&&x.expires>0),'remember cookie must persist');
 if(kind==='signout')assert(!(await p.cookies()).some(x=>x.name==='fixture_login'),'signed out cookie cleared');
 if(kind==='necessary-cookies')assert(done.necessary&&!done.optional);
 const events=f.hits.slice(from).filter(x=>['/finish','/login','/logout','/popup','/frame','/redirect','/return','/poll','/download','/upload'].includes(x.path)).map(x=>[x.path,x.flow,x.detail,x.bytes??null]);assert(events.some(x=>x[0]==='/finish'),'server finish missing');
 // One part explicitly proves injection effects, rather than counting a no-op as preservation.
 if(part===1){const before=f.hits.length,c=await p.evaluate(()=>window.control()),network=f.hits.slice(before).map(x=>x.path);assert.equal(c.ordinary,1);assert.equal(c.ordinaryText,'{"viewer":"fixture"}');if(active){assert(!network.includes('/ad-beacon')&&!network.includes('/ad-xhr')&&!network.includes('/ad-window'),'targeted synthetic ad request escaped');assert.equal(c.adTimer,1);assert.equal(c.adListener,0);assert.equal(c.adCookie,false);assert.equal(c.adText,'')}else{assert(network.includes('/ad-beacon')&&network.includes('/ad-xhr')&&network.includes('/ad-window'));assert.equal(c.adTimer,0);assert.equal(c.adListener,1);assert.equal(c.adCookie,true);assert.equal(c.adText,'fixtureAdText')}}
 results.push({done,events});await context.close();}
 for(const r of results)r.events.sort((a,b)=>String(a)<String(b)?-1:1); // a download and the last report leave at the same moment: either may arrive first
 assert.deepEqual(results[1],results[0],'different result with scripts on');console.log(JSON.stringify({part,kind,result:'PASS',proof:results[1]}));
 }finally{if(browser)await browser.close();f.close();fs.rmSync(tmp,{recursive:true,force:true})}
}
if(process.argv.includes('--fixtures-only'))selfcheck().catch(e=>{console.error(e.stack);process.exitCode=1});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e.stack);process.exitCode=1});
else{const c=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL 57 second watchdog');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(c.pid),'/T','/F']);else try{process.kill(-c.pid,'SIGKILL')}catch{}process.exitCode=1},57000);c.on('exit',(n,s)=>{clearTimeout(timer);process.exitCode||=n||(s?1:0)});}
