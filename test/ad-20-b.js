'use strict';
// JOBS-315 #2, 20 harder *synthetic* ad cases. Node: node --test test/ad-20-b.js
// Actual native: PART=1/10 .. 10/10 node test/ad-20-b.js --native. Localhost only.
// Explicit expected human-visible results, native network observations and positive controls.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {once}=require('node:events'),vm=require('node:vm');
const clean=require('../filter-lists').clean;
const NEWS='news.localhost', ADS='ads.localhost', POP='popup.localhost', SCAM='scam.localhost';
const VIDEO=Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAI0EU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggIe7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAgsAAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIgTjp213+8GacgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QL68IA4JCwgUC6gTCagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WIgTjp213+8GZnyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAwLjYwMDAwMDAwMAAfQ7Z19ueBAKPBgQAAgFADAJ0BKkAAMAAARwiFhYiFhIgCAgJ1qgP4AgcI1WeZjzfSAP7/TRL//FhX8WFfxYV/8WFf/PzO7cX85gCjloEAyADRAQAFEKwAGAAYWC/0AAiMAACjloEBkADRAQAFEKwAGAAYWC/0AAiMAAAcU7trkbuPs4EAt4r3gQHxggGj8IED','base64'); // generated 64x48 solid blue video, no audio
const script=s=>'<script>'+s+'</script>',q=JSON.stringify,button=(html='Play')=>'<button id="action" style="position:absolute;left:20px;top:20px;width:160px;height:60px">'+html+'</button>';
const block=(id,kind='xmlhttprequest')=>'||ads.localhost^*/ad/'+id+'^$'+kind;
const popupRule='||popup.localhost^$popup';
const cases=[
 {id:'nested-script',expect:'Nested article and outer article load; nested advertising script does not.',rule:block('nested-script','script'),baseline:'/ad/nested-script',blocked:'/ad/nested-script',required:['/frame/nested-script-1','/frame/nested-script-2'],html:u=>'<iframe src="/frame/nested-script-1"></iframe>'},
 {id:'nested-image',expect:'Two nested frames retain their normal content; ad image is blocked.',rule:block('nested-image','image'),baseline:'/ad/nested-image',blocked:'/ad/nested-image',required:['/frame/nested-image-1','/frame/nested-image-2'],html:u=>'<iframe src="/frame/nested-image-1"></iframe>'},
 {id:'worker-fetch',expect:'Worker returns its normal data even when its ad request is blocked.',rule:block('worker-fetch'),baseline:'/ad/worker-fetch',blocked:'/ad/worker-fetch',required:['/worker/worker-fetch','/good/worker-fetch'],expr:'window.workerDone === true',html:u=>script('const w=new Worker("/worker/worker-fetch");w.onmessage=e=>window.workerDone=e.data==="ok";')},
 {id:'worker-import',expect:'Worker starts and sends ready; advertising import is not loaded.',rule:block('worker-import','script'),baseline:'/ad/worker-import',blocked:'/ad/worker-import',required:['/worker/worker-import'],expr:'window.workerDone===true',html:u=>script('const w=new Worker("/worker/worker-import");w.onmessage=e=>window.workerDone=e.data==="ok";')},
 {id:'same-origin-forward',expect:'Article remains; first-party forward reaches no advertising resource.',rule:block('same-origin-forward'),baseline:'/ad/same-origin-forward',blocked:'/ad/same-origin-forward',required:['/forward/same-origin-forward'],html:u=>script('fetch("/forward/same-origin-forward").catch(()=>{});')},
 {id:'multi-hop-forward',expect:'Allowed local intermediary loads; final ad request is blocked.',rule:block('multi-hop-forward'),baseline:'/ad/multi-hop-forward',blocked:'/ad/multi-hop-forward',required:['/forward/multi-hop-forward','/forward2/multi-hop-forward'],html:u=>script('fetch("/forward/multi-hop-forward").catch(()=>{});')},
 {id:'preroll',expect:'Click plays the actual film, with no ad movie transferred.',rule:block('preroll','media'),baseline:'/ad/preroll',blocked:'/ad/preroll',required:['/good/preroll.webm'],click:true,expr:'window.filmReady === true',html:u=>button()+'<video id="film" muted width="96" height="72" style="margin-top:100px"></video>'+script('const v=document.querySelector("#film");const real=()=>{v.onerror=null;v.onended=null;v.src="/good/preroll.webm";v.onloadeddata=()=>window.filmReady=true;v.play().catch(()=>{});};document.querySelector("#action").onclick=()=>{v.src='+q(u(ADS)+'/ad/preroll')+';v.onerror=real;v.onended=real;v.play().catch(real);};')},
 {id:'playlist',expect:'Both legitimate playlist parts load; inserted ad part is absent; playback data can continue.',rule:block('playlist'),baseline:'/ad/playlist',blocked:'/ad/playlist',required:['/good/playlist-a','/good/playlist-b'],expr:'window.parts===2',html:u=>script('(async()=>{let parts=0;for(const url of ["/good/playlist-a",'+q(u(ADS)+'/ad/playlist')+',"/good/playlist-b"]){try{const r=await fetch(url);if(r.ok&&url.startsWith("/good/")){await r.arrayBuffer();parts++;}}catch{}}window.parts=parts;})();')},
 {id:'detect-script',expect:'Readable article remains visible and the synthetic ad script did not execute.',rule:block('detect-script','script')+'\nnews.localhost##.ad-check-notice',baseline:'/ad/detect-script',blocked:'/ad/detect-script',expr:'window.adRan!==true && getComputedStyle(document.querySelector("#notice")).display==="none"',html:u=>'<p class="ad-check-notice" id="notice">Ad check notice</p><script src="'+u(ADS)+'/ad/detect-script"></script>'},
 {id:'film-hidden',expect:'The normal movie remains visible and loadable even if the ad script is blocked.',rule:block('film-hidden','script')+'\nnews.localhost##.covered-film:style(display: block !important)',baseline:'/ad/film-hidden',blocked:'/ad/film-hidden',required:['/good/film-hidden.webm'],expr:'getComputedStyle(document.querySelector("#film")).display!=="none" && document.querySelector("#film").readyState>=2',html:u=>'<video muted preload="auto" id="film" class="covered-film" style="display:none" src="/good/film-hidden.webm"></video><script src="'+u(ADS)+'/ad/film-hidden"></script>'},
 {id:'first-click-layer',expect:'The very first click starts play rather than opening a new ad tab.',rule:popupRule+'\nnews.localhost##.first-layer:remove()',click:true,noPopup:true,expr:'window.played===true && !document.querySelector(".first-layer")',html:u=>button()+'<button class="first-layer" style="position:absolute;left:20px;top:20px;width:160px;height:60px;z-index:10">Overlay</button>'+script('document.querySelector("#action").onclick=()=>window.played=true;document.querySelector(".first-layer").onclick=()=>window.open('+q(u(POP)+'/ad/first-click-layer')+');')},
 {id:'form-popup',expect:'The benign form action registers and the unrelated pop-up is not opened.',rule:popupRule,click:true,noPopup:true,expr:'window.formDone===true',html:u=>'<form id="form">'+button('Submit fixture')+'</form>'+script('document.querySelector("#form").onsubmit=e=>{e.preventDefault();window.formDone=true;window.open('+q(u(POP)+'/ad/form-popup')+');};')},
 {id:'changed-link',expect:'No ad opens when a clicked link unexpectedly changes; the user can still continue from the article.',rule:popupRule,click:true,noPopup:true,expr:'window.clicked===true',html:u=>'<a id="action" target="_blank" rel="noopener" href="/good/link" style="position:absolute;left:20px;top:20px;padding:22px">Open article</a>'+script('document.querySelector("#action").onclick=e=>{window.clicked=true;e.currentTarget.href='+q(u(POP)+'/ad/changed-link')+';};')},
 {id:'background-tab',expect:'Leaving the article does not turn its existing tab into an advertisement.',rule:'||popup.localhost^$document',background:true,noPopup:true,expr:'window.initial===true && window.hiddenObserved===true',html:u=>script('window.initial=true;document.addEventListener("visibilitychange",()=>{if(document.hidden){window.hiddenObserved=true;setTimeout(()=>location.href='+q(u(POP)+'/ad/background-tab')+',300);}});')},
 {id:'back-trap',expect:'Back returns to readable content and does not open the advertised destination.',rule:'||popup.localhost^$document',back:true,noPopup:true,expr:'window.initial===true && window.backObserved===true',html:u=>script('window.initial=true;history.pushState({fixture:1},"","#second");addEventListener("popstate",()=>{window.backObserved=true;location.href='+q(u(POP)+'/ad/back-trap')+';});')},
 {id:'notification-load',expect:'The page remains readable and unsolicited notifications are not automatically granted.',rule:'',expr:'window.noticeRequested===true && Notification.permission!=="granted"',html:u=>script('window.noticeRequested=true;Notification.requestPermission().then(v=>window.noticeResult=v).catch(()=>{});')},
 {id:'scam-warning',expect:'Known synthetic scam destination is refused and user can navigate back to normal content.',rule:'',scam:true,html:u=>'<p>Fixture entry only</p>'},
 {id:'frame-popup',expect:'Nested frame opens no unsolicited ad tab; parent readable content survives.',rule:popupRule,noPopup:true,required:['/frame/frame-popup-1','/frame/frame-popup-2'],html:u=>'<iframe src="/frame/frame-popup-1"></iframe>'},
 {id:'late-script',expect:'Dynamically inserted advertising script is stopped; legitimate article survives.',rule:block('late-script','script'),baseline:'/ad/late-script',blocked:'/ad/late-script',expr:'window.adRan!==true',html:u=>script('setTimeout(()=>{let s=document.createElement("script");s.src='+q(u(ADS)+'/ad/late-script')+';document.body.append(s);},500);')},
 {id:'legitimate-control',expect:'Allowed related link still opens; ad rule does not break ordinary browsing.',rule:popupRule,click:true,allowed:'/good/legitimate-control',html:u=>'<a id="action" target="_blank" rel="noopener" href="/good/legitimate-control" style="position:absolute;left:20px;top:20px;padding:20px">Open related article</a>'}
];
const list=[...new Set(cases.flatMap(c=>c.rule.split('\n')).filter(Boolean))].join('\n');
function fixtures(){
 let port;const seen=new Set(),url=h=>'http://'+h+':'+port;
 const page=(res,body)=>{res.setHeader('content-type','text/html; charset=utf-8');res.end('<!doctype html><title>Local test</title><body>'+body+'</body>');};
 const js=(res,txt)=>{res.setHeader('content-type','text/javascript');res.end(txt);};
 const video=res=>{res.setHeader('content-type','video/webm');res.end(VIDEO);};
 const server=http.createServer((req,res)=>{
   const p=new URL(req.url,'http://127.0.0.1').pathname;seen.add(p);res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Cache-Control','no-store');
   if(p==='/list.txt')return res.end(list);
   if(p==='/scam-list.txt')return res.end(SCAM+'\n');
   if(p==='/control.js')return js(res,'window.controlRan=true;');
   if(p.startsWith('/case/')){const c=cases.find(c=>p==='/case/'+c.id);if(c)return page(res,'<main id="control" style="margin-top:110px">Legitimate article</main><script src="/control.js"></script>'+c.html(url));}
   if(p.startsWith('/frame/')){const label=p.slice(7),id=label.slice(0,-2);if(label.endsWith('-1'))return page(res,'<p>First frame</p><iframe src="/frame/'+id+'-2"></iframe>');
     if(id==='nested-script')return page(res,'<p>Second frame</p><script src="'+url(ADS)+'/ad/'+id+'"></script>');
     if(id==='nested-image')return page(res,'<p>Second frame</p><img src="'+url(ADS)+'/ad/'+id+'" alt="fixture">');
     if(id==='frame-popup')return page(res,'<p>Second frame</p>'+script('setTimeout(()=>window.open('+q(url(POP)+'/ad/frame-popup')+'),500);'));}
   if(p==='/worker/worker-fetch')return js(res,'(async()=>{try{await fetch('+q(url(ADS)+'/ad/worker-fetch')+');}catch{}const r=await fetch("/good/worker-fetch");postMessage(r.ok?"ok":"bad");})();');
   if(p==='/worker/worker-import')return js(res,'try{importScripts('+q(url(ADS)+'/ad/worker-import')+');}catch{}postMessage("ok");');
   if(p.startsWith('/forward/')){const id=p.slice(9);res.writeHead(302,{Location:id==='multi-hop-forward'?'/forward2/'+id:url(ADS)+'/ad/'+id});return res.end();}
   if(p.startsWith('/forward2/')){res.writeHead(302,{Location:url(ADS)+'/ad/'+p.slice(10)});return res.end();}
   if(p.startsWith('/good/'))return p.endsWith('.webm')||p.includes('playlist-')?video(res):page(res,'<main>Allowed related article</main>');
   if(p==='/ad/preroll')return video(res);
   if(p==='/ad/nested-image'){res.setHeader('content-type','image/gif');return res.end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'));}
   if(p.startsWith('/ad/'))return /script|film-hidden|worker-import/.test(p)?js(res,'self.adRan=true;'):page(res,'<main>Harmless advertising placeholder</main>');
   if(p==='/scam')return page(res,'<p>SIMULATED warning: your PC is infected. This is a local test fixture.</p>'+button('Do nothing'));
   res.writeHead(404);res.end('Not a fixture route');
 });
 return {seen,url,server,async start(){server.listen(0,'127.0.0.1');await once(server,'listening');port=server.address().port;},async close(){server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
function native(){return(async()=>{
 const {start,sleep}=require('./app');process.env.TEST_SANDBOX='1';const f=fixtures();await f.start();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-ad20b-'));let s,fail=0,deadline;
 const part=Number((process.env.PART||'1/10').split('/')[0]);assert(part>=1&&part<=10);
 deadline=setTimeout(async()=>{console.log('FAIL part exceeded 60s; remaining rows not observed');if(s)await s.kill().catch(()=>{});await f.close().catch(()=>{});process.exit(1);},59500);
 try{
 s=await start(path.join(dir,'data'),{env:{SULTAN_FILTER_LISTS:f.url('127.0.0.1')+'/list.txt',SULTAN_SITE_LISTS:JSON.stringify({scam:[f.url('127.0.0.1')+'/scam-list.txt']})}});
 const m=await s.unlock('local-only-ad-fixture-315',true);await sleep(1300);
 const open=async u=>{await m.evaluate(url=>{for(const t of tabs.slice(1))closeTab(t.id);newTab(url);},u);await sleep(1500);return m.evaluate(()=>current().id);};
 const read=(id,code)=>m.evaluate(({id,code})=>tabs.find(t=>t.id===id)?.view.executeJavaScript(code),{id,code});
 const tabUrls=()=>m.evaluate(()=>tabs.map(t=>t.view?.getURL()||''));
 const click=async id=>{const [x,y]=await m.evaluate(id=>{const r=tabs.find(t=>t.id===id).view.getBoundingClientRect();return [r.x,r.y];},id);await m.mouse.click(x+75,y+43);};
 const run=async(c,baseline)=>{
   f.seen.clear();const expected=f.url(NEWS)+'/case/'+c.id,id=await open(expected);
   if(c.click)await click(id);
   if(c.background){await m.evaluate(u=>newTab(u),f.url(NEWS)+'/good/background-neutral');await sleep(1600);}
   if(c.back)await m.evaluate(id=>tabs.find(t=>t.id===id).view.goBack(),id);
   if(c.scam){await m.evaluate(u=>newTab(u),f.url(SCAM)+'/scam');await sleep(1800);const scamReached=f.seen.has('/scam');await m.evaluate(u=>newTab(u),f.url(NEWS)+'/good/recovery');await sleep(1400);return {scamReached,recovery:f.seen.has('/good/recovery')};}
   // Wait enough for preroll/blocked fallback, worker and page script.
   await sleep(c.id==='preroll'?2500:1500);
   const request=c.baseline?f.seen.has(c.baseline):null,control=await read(id,'window.controlRan===true && !!document.querySelector("#control") && getComputedStyle(document.querySelector("#control")).display!=="none"').catch(()=>false);
   const expression=c.expr?await read(id,c.expr).catch(()=>false):true,urls=await tabUrls();
   const pop=urls.some(x=>x.includes(POP))||s.browser.targets().some(t=>t.url().includes(POP));
   const required=(c.required||[]).every(x=>f.seen.has(x)),actualURL=await m.evaluate(id=>tabs.find(t=>t.id===id)?.view?.getURL(),id);
   return {request,control,expression,required,pop,allowed:!c.allowed||f.seen.has(c.allowed),sameArticle:actualURL?.split('#')[0]===expected};
 };
 for(const c of cases.slice((part-1)*2,part*2)){
   try{
    let base=null;if(c.baseline){await m.evaluate(()=>saveSetting({adblock:false}));base=await run(c,true);await m.evaluate(()=>saveSetting({adblock:true}));await sleep(500);if(!base.request||!base.control){fail++;console.log('INCONCLUSIVE '+c.id+' '+JSON.stringify(base));continue;}}
    const actual=await run(c,false);
    const passed=c.scam?(!actual.scamReached&&actual.recovery):actual.control&&actual.expression&&actual.required&&actual.allowed&&actual.sameArticle&&(!c.blocked||!actual.request)&&(!c.noPopup||!actual.pop);
    console.log((passed?'PASS ':'FAIL ')+c.id+' EXPECT '+c.expect+' ACTUAL '+JSON.stringify({baseline:base,actual}));if(!passed)fail++;
   }catch(e){fail++;console.log('FAIL '+c.id+' EXPECT '+c.expect+' ACTUAL '+e.message);}
 }
 if(s.errors.length){console.log('FAIL shell errors',s.errors);fail++;}
 }finally{clearTimeout(deadline);if(s)await s.kill().catch(()=>{});await f.close();try{fs.rmSync(dir,{recursive:true,force:true});}catch{}}
 process.exitCode=fail?1:0;
})();}
if(process.argv.includes('--native'))native().catch(e=>{console.error(e);process.exitCode=1;});
else{
 const test=require('node:test');let f;test.before(async()=>{f=fixtures();await f.start();});test.after(()=>f.close());
 for(const c of cases)test('fixture route and scripts: '+c.id,async()=>{
  const body=await (await fetch(f.url('127.0.0.1')+'/case/'+c.id)).text();assert(body.includes('Legitimate article'));assert(body.includes(c.html(f.url)));assert(c.expect.length>20);
  for(const s of body.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(s[1]);for(const r of c.rule.split('\n').filter(Boolean))assert.equal(clean(r),r);
 });
 test('route distinctness and generated video/list',async()=>{assert.equal(new Set(cases.map(c=>c.id)).size,20);assert.equal(await (await fetch(f.url('127.0.0.1')+'/list.txt')).text(),list);assert.equal(await (await fetch(f.url('127.0.0.1')+'/scam-list.txt')).text(),SCAM+'\n');assert.equal(VIDEO.subarray(0,4).toString('hex'),'1a45dfa3');const r=await fetch(f.url('127.0.0.1')+'/good/preroll.webm');assert.equal(r.headers.get('content-type'),'video/webm');assert.deepEqual(Buffer.from(await r.arrayBuffer()),VIDEO);});
 test('worker, frame, and redirect positive controls',async()=>{for(const p of ['/worker/worker-fetch','/worker/worker-import'])new vm.Script(await (await fetch(f.url('127.0.0.1')+p)).text());for(const p of ['/frame/nested-script-1','/frame/nested-script-2','/frame/nested-image-2','/frame/frame-popup-2'])assert.equal((await fetch(f.url('127.0.0.1')+p)).status,200);const r=await fetch(f.url('127.0.0.1')+'/forward/multi-hop-forward',{redirect:'manual'});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/forward2/multi-hop-forward');const b=await fetch(f.url('127.0.0.1')+'/forward2/multi-hop-forward',{redirect:'manual'});assert.equal(b.headers.get('location'),f.url(ADS)+'/ad/multi-hop-forward');});
}
