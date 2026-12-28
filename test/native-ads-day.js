// node test/native-ads-day.js [--fixtures-only] [--quick]
// Five phases, ten minutes total by default; loopback only, disposable profile.
// PART=1..5 selects an independent phase (two-minute minimum). --quick skips dwell.
// Native assertions deliberately fail rather than claim success for inaccessible controls.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const clip=fs.readFileSync(path.join(__dirname,'clip.webm'));
const part=Number(process.env.PART||0),quick=process.argv.includes('--quick');
assert(Number.isInteger(part)&&part>=0&&part<=5);
let port,requests=[];
function serve(q,r){
 const url=new URL(q.url,'http://localhost'),p=url.pathname;
 const other='http://127.0.0.1:'+port;
 requests.push({host:q.headers.host,path:p});
 if(p==='/list'){r.setHeader('content-type','text/plain');return r.end('! local only\n$popup,third-party,domain=localhost\n/apop/zone/*$doc,popup\nlocalhost,127.0.0.1#?#.promo:has-text(Sponsored)\n')}
 if(p==='/clip.webm'){r.writeHead(200,{'content-type':'video/webm','content-length':clip.length});return r.end(clip)}
 if(p==='/download'){const content=Buffer.from('local synthetic download');r.writeHead(200,{'content-type':'application/octet-stream','content-disposition':'attachment; filename="ads-day.txt"','content-length':content.length});return r.end(content)}
 r.setHeader('content-type','text/html');
 if(p==='/film'||p==='/episode2')return r.end(`<!doctype html><title>Local film</title><style>body{margin:8px;font:16px sans-serif}#player{position:relative;width:300px;height:168px}video{width:100%;height:100%}#cover{position:absolute;inset:0;display:block}button,a{display:inline-block;margin:4px}</style>
 <div id="player"><video id="v" src="/clip.webm" muted loop playsinline controls></video><a id="cover" href="${other}/landing" target="_blank" rel="noopener" aria-label="Synthetic overlay"></a></div>
 <button id="play" onclick="document.getElementById('cover')?.remove();document.getElementById('v').play()">Play film</button>
 <a id="next" href="/episode2">Next episode</a><a id="real" href="${other}/real">Real external link</a><a id="download" href="/download">Download</a>
 <button id="signin" onclick="window.open('/signin','fixture-signin','width=360,height=420')">Sign in</button>
 <div class="promo">Sponsored</div><div class="promo">A review</div>`);
 if(p==='/signin')return r.end('<!doctype html><title>Local sign in</title><button onclick="window.close()">Finish local sign in</button>');
 return r.end('<!doctype html><title>Local destination</title><p>'+p.replace(/[^\w/-]/g,'')+'</p>');
}
async function run(){
 const srv=http.createServer(serve);await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)});port=srv.address().port;
 const home='http://localhost:'+port,other='http://127.0.0.1:'+port;
 let root,s,m;
 try{
  assert.match(await(await fetch(home+'/list')).text(),/domain=localhost/);
  const html=await(await fetch(home+'/film')).text();for(const id of ['v','cover','play','next','real','download','signin'])assert(html.includes('id="'+id+'"'));
  assert.equal(await(await fetch(home+'/download')).text(),'local synthetic download');
  assert.equal((await(await fetch(home+'/clip.webm')).arrayBuffer()).byteLength,clip.length);
  if(process.argv.includes('--fixtures-only')){console.log('PASS local HTTP fixture; five native phases NOT RUN');return}
  const {start,sleep}=require('./app');
  root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-ads-day-'));
  s=await start(path.join(root,'data'),{env:{SULTAN_FILTER_LISTS:home+'/list',SULTAN_RESOURCES:path.join(__dirname,'local-test-resources.json')}});
  const password='local-ads-day-123!';
  m=await s.unlock(password,true);
  await sleep(2500);
  const results=[];
  const wait=async(fn,label,max=15000)=>{const end=Date.now()+max;while(Date.now()<end){if(await fn().catch(()=>false))return;await sleep(100)}throw new Error('timeout '+label)};
  const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code,true),code);
  const urls=()=>m.evaluate(()=>tabs.map(t=>tabUrl(t)));
  const open=async(url=home+'/film')=>{await m.evaluate(url=>{for(const t of [...tabs])if(tabs.length>1)closeTab(t.id);newTab(url)},url);await wait(()=>m.evaluate(url=>tabUrl(current())===url,url),'open fixture');await wait(()=>guest('document.readyState==="complete"'),'loaded');};
  const click=async(id)=>{await sleep(700); /* a person needs a moment too, and a new page takes no clicks right away */ const r=await guest('document.getElementById('+JSON.stringify(id)+').getBoundingClientRect().toJSON()');assert(r.width>0&&r.height>0);const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});await m.mouse.click(x+r.x+r.width/2,y+r.y+r.height/2)};
  const currentUrl=()=>m.evaluate(()=>tabUrl(current()));
  const playing=()=>guest('!document.querySelector("video")?.paused && document.querySelector("video")?.readyState>=2');
  const paused=()=>m.evaluate(()=>window.sultan.adblockSiteGet('localhost'));
  const toggle=async(wanted)=>{await m.click('#url-lock');await wait(()=>m.evaluate(()=>{const p=document.querySelector('#site-info input[type=checkbox]');return !!p&&!p.disabled}),'site control');await m.evaluate(()=>document.querySelector('#site-info input[type=checkbox]').click());await wait(async()=>!!(await paused())===wanted,'site setting');await wait(()=>guest('document.readyState==="complete"'),'reload');};
  const checkBlocked=async()=>{const before=(await urls()).length;await click('cover');await wait(()=>m.evaluate(()=>lastBlockedPopup.includes('/landing')),'blocked popup notice');assert.equal((await urls()).length,before);assert.equal(await currentUrl(),home+'/film');};
  const phase=async(n,label,fn)=>{if(part&&n!==part)return;const start=Date.now();try{await fn();if(!quick)await sleep(Math.max(0,120000-(Date.now()-start)));results.push({n,label,result:'PASS',elapsedMs:Date.now()-start})}catch(e){results.push({n,label,result:'FAIL',error:require('./error-detail').errorDetail(e),elapsedMs:Date.now()-start});}console.log(JSON.stringify(results.at(-1)))};
  await phase(1,'blocked overlay, cosmetic hides only ad, film and episode playable',async()=>{
   await open();await wait(()=>guest('[...document.querySelectorAll(".promo")].map(e=>getComputedStyle(e).display).join()==="none,block"'),'cosmetic rule');
   await checkBlocked();await click('play');await wait(playing,'film plays');await click('next');await wait(async()=>await currentUrl()===home+'/episode2','next episode');await click('play');await wait(playing,'second episode plays');
  });
  await phase(2,'ordinary external link and download remain reachable',async()=>{
   await open();await click('real');await wait(async()=>await currentUrl()===other+'/real','external navigation');
   await open();await click('download');await wait(()=>m.evaluate(()=>[...downloadsList.values()].some(d=>d.filename==='ads-day.txt'||String(d.name||'').includes('ads-day.txt'))),'download appears');
  });
  await phase(3,'same-site sign-in window remains reachable',async()=>{
   await open();await click('signin');await wait(async()=> (await s.browser.pages()).some(p=>p.url()===home+'/signin'),'sign-in window');
   const sign=await s.find('/signin');await sign.click('button');await wait(async()=>!(await s.browser.pages()).some(p=>p.url()===home+'/signin'),'sign-in closes');
  });
  await phase(4,'site-scoped pause and resume',async()=>{
   await open();if(await paused())await toggle(false);await toggle(true);await open();await click('cover');
   await wait(async()=> (await urls()).includes(other+'/landing'),'paused link opened');await open();await toggle(false);await open();await checkBlocked();
   assert.equal(await m.evaluate(()=>settings.adblock),true,'global setting untouched');
  });
  await phase(5,'Alt+O ordinary local popup and lock clears transient UI',async()=>{
   await open();if(await paused())await toggle(false);await checkBlocked();await m.evaluate(()=>current().view.focus());
   await m.evaluate(()=>{HOTKEYS['open-blocked']()})
   await wait(async()=> (await urls()).includes(other+'/landing'),'local destination opened');
   await open();await toggle(true);await m.evaluate(()=>window.sultan.lock()).catch(()=>{});await s.find('lock.html');
   m=await s.unlock(password,false);assert.equal(await m.evaluate(()=>lastBlockedPopup),'','stale popup not carried across lock');
   assert.equal(!!(await paused()),true,'explicit site pause remembered');await open();await toggle(false);
  });
  console.log(JSON.stringify({results,rendererErrors:s.errors,requestCount:requests.length},null,2));
  assert(results.every(x=>x.result==='PASS')&&s.errors.length===0,'native phases or renderer errors failed');
 }finally{if(s)await s.kill().catch(()=>{});srv.closeAllConnections();srv.close();if(root)fs.rmSync(root,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);process.exitCode=1});
