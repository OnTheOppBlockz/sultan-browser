'use strict';
// Node: node --test test/ad-20-local.js (fixture/list preprocessing, not browser results).
// Native: node test/ad-20-local.js --native (full checkout, Electron and puppeteer).
const http=require('node:http'), fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const assert=require('node:assert/strict'), {once}=require('node:events');
const listClean=require('../filter-lists');
const base='news.localhost', ad='ads.localhost', popup='redirect.localhost';
// (^* : the port stands between the name and the path here)
const cases=[
  {id:'script-third',rule:'||ads.localhost^*/res/script-third^$script,third-party',html:u=>'<script src="'+u(ad)+'/res/script-third"></script>',request:'blocked'},
  {id:'script-first',rule:'||news.localhost^*/res/script-first^$script',html:u=>'<script src="'+u(base)+'/res/script-first"></script>',request:'blocked'},
  {id:'image',rule:'||ads.localhost^*/res/image^$image',html:u=>'<img alt="ad" src="'+u(ad)+'/res/image">',request:'blocked'},
  {id:'frame',rule:'||ads.localhost^*/res/frame^$subdocument',html:u=>'<iframe src="'+u(ad)+'/res/frame"></iframe>',request:'blocked'},
  {id:'xhr',rule:'||ads.localhost^*/res/xhr^$xmlhttprequest',html:u=>'<script>fetch('+JSON.stringify(u(ad)+'/res/xhr')+').catch(()=>{})</script>',request:'blocked'},
  {id:'beacon',rule:'||ads.localhost^*/res/beacon^$ping',html:u=>'<script>navigator.sendBeacon('+JSON.stringify(u(ad)+'/res/beacon')+',"benign")</script>',request:'blocked'},
  {id:'websocket',rule:'||ads.localhost^*/res/websocket^$websocket',html:u=>'<script>new WebSocket('+JSON.stringify(u(ad).replace('http','ws')+'/res/websocket')+')</script>',request:'blocked'},
  {id:'media',rule:'||ads.localhost^*/res/media^$media',html:u=>'<video preload="auto" src="'+u(ad)+'/res/media"></video>',request:'blocked'},
  {id:'exception',rule:'||ads.localhost^*/res/exception^$script\n@@||ads.localhost^*/res/exception^$script,domain=news.localhost',html:u=>'<script src="'+u(ad)+'/res/exception"></script>',request:'allowed',expression:'window.adRan===true'},
  {id:'redirect',rule:'||ads.localhost^*/res/redirect^$script,redirect=noop.js',html:u=>'<script src="'+u(ad)+'/res/redirect"></script>',request:'blocked',expression:'window.substituted===true'},
  {id:'generic-box',rule:'##.fixture-generic-ad',html:()=>'<p class="fixture-generic-ad" id="ad">Ad</p>',expression:'getComputedStyle(document.querySelector("#ad")).display==="none"'},
  {id:'site-box',rule:'news.localhost##.fixture-site-ad',html:()=>'<p class="fixture-site-ad" id="ad">Ad</p>',expression:'getComputedStyle(document.querySelector("#ad")).display==="none"'},
  {id:'late-box',rule:'news.localhost##.fixture-late-ad',html:()=>'<script>setTimeout(()=>document.body.insertAdjacentHTML("beforeend",\'<p class="fixture-late-ad" id="ad">Ad</p>\'),750)</script>',expression:'!!document.querySelector("#ad")&&getComputedStyle(document.querySelector("#ad")).display==="none"'},
  {id:'sponsored-text',rule:'news.localhost##div:has-text(Sponsored sample)',html:()=>'<div id="ad">Sponsored sample</div>',expression:'getComputedStyle(document.querySelector("#ad")).display==="none"'},
  {id:'overlay',rule:'news.localhost##.fixture-cover:remove()',html:()=>'<div class="fixture-cover" id="ad">Disable blocker</div>',expression:'!document.querySelector("#ad")'},
  {id:'scroll-lock',rule:'news.localhost##.fixture-locked:style(overflow: auto !important)',html:()=>'<script>document.body.classList.add("fixture-locked");document.body.style.overflow="hidden"</script>',expression:'getComputedStyle(document.body).overflowY==="auto"'},
  {id:'timer-popup',rule:'||timer-popup.localhost^$popup',html:u=>'<script>setTimeout(()=>window.open('+JSON.stringify(u('timer-popup.localhost')+'/res/timer-popup')+'),500)</script>',request:'blocked',popup:true},
  {id:'click-popup',rule:'||click-popup.localhost^$popup',html:u=>'<button id="play" style="position:absolute;left:16px;top:16px;width:180px;height:80px">Play</button><script>play.onclick=()=>{window.played=true;window.open('+JSON.stringify(u('click-popup.localhost')+'/res/click-popup')+')}</script>',request:'blocked',popup:true,click:true,expression:'window.played===true'},
  {id:'popunder',rule:'||popunder.localhost^$popup,third-party',html:u=>'<button id="play" style="position:absolute;left:16px;top:16px;width:180px;height:80px">Play</button><script>play.onclick=()=>{window.played=true;window.open('+JSON.stringify(u('popunder.localhost')+'/res/popunder')+', "_blank","width=300,height=200");window.focus()}</script>',request:'blocked',popup:true,click:true,expression:'window.played===true'},
  {id:'top-redirect',rule:'',html:u=>'<script>setTimeout(()=>location.href='+JSON.stringify(u(popup)+'/res/top-redirect')+',1000)</script>',request:'blocked',popup:true}
];
const list=cases.map(c=>c.rule).filter(Boolean).join('\n');
function fixtures(){
  const requested=new Set();
  let port;
  const url=h=>'http://'+h+':'+port;
  const server=http.createServer((req,res)=>{
    const p=new URL(req.url,'http://127.0.0.1').pathname;
    requested.add(p);
    res.setHeader('Access-Control-Allow-Origin','*');
    res.setHeader('Cache-Control','no-store');
    if(p==='/list.txt') return res.end(list);
    if(p==='/control.js'){res.setHeader('Content-Type','text/javascript');return res.end('window.controlRan=true');}
    if(p.startsWith('/res/')){
      if(['script-third','script-first','exception','redirect'].includes(p.slice(5))){res.setHeader('Content-Type','text/javascript');return res.end('window.adRan=true');}
      if(p==='/res/image'){res.setHeader('Content-Type','image/gif');return res.end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64'));}
      if(p==='/res/media'){res.setHeader('Content-Type','video/mp4');return res.end(Buffer.alloc(16));}
      res.setHeader('Content-Type','text/html');return res.end('<title>Harmless fixture destination</title><p>Fixture only</p>');
    }
    const c=cases.find(c=>p==='/case/'+c.id);
    if(!c){res.writeHead(404);return res.end();}
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end('<!doctype html><title>'+c.id+'</title><body><main id="control" style="margin-top:110px">Legitimate content</main><script src="/control.js"></script>'+c.html(url)+'</body>');
  });
  server.on('upgrade',(req,socket)=>{requested.add(req.url);socket.destroy();});
  return {server,requested,url,async start(){server.listen(0,'127.0.0.1');await once(server,'listening');port=server.address().port;},async close(){server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
function native(){
  const {start,sleep}=require('./app');
  return (async()=>{
    const f=fixtures();await f.start();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-ad20-'));let s,failures=0;
    try{
      const resources=path.join(dir,'resources.json');
      fs.writeFileSync(resources,JSON.stringify({scriptlets:[],redirects:[{name:'noop.js',aliases:[],body:'window.substituted=true;',contentType:'application/javascript'}]}));
      s=await start(path.join(dir,'data'),{env:{SULTAN_FILTER_LISTS:f.url('lists.localhost')+'/list.txt',SULTAN_RESOURCES:resources}});
      const m=await s.unlock('test-only-ad20-123',true);await sleep(2500);
      const [part,parts]=(process.env.PART||'1/1').split('/').map(Number); // PART=1/4: every fourth page
      for(const c of cases.filter((_,i)=>i%parts===part-1)){
        try{
          f.requested.clear();
          const expected=f.url(base)+'/case/'+c.id;
          // Negative control: ensure a network fixture genuinely requests
          // its resource without ad blocking. Otherwise absence proves nothing.
          if(c.request && !c.popup){
            await m.evaluate(()=>saveSetting({adblock:false}));
            await m.evaluate(u=>{for(const t of tabs.slice(1))closeTab(t.id);newTab(u);},expected);
            await sleep(2200);
            const baseline=f.requested.has('/res/'+c.id);
            await m.evaluate(()=>saveSetting({adblock:true}));
            if(!baseline)throw Error('resource was never requested with blocker off; inconclusive');
            await sleep(700);
            f.requested.clear();
          }
          await m.evaluate(u=>{for(const t of tabs.slice(1))closeTab(t.id);newTab(u);},expected);
          await sleep(1800);
          const tabId=await m.evaluate(()=>current().id);
          const read=js=>m.evaluate(({id,js})=>{const t=tabs.find(t=>t.id===id);return t?.view.executeJavaScript(js);},{id:tabId,js});
          if(c.click){
            const r=await m.evaluate(id=>{const b=tabs.find(t=>t.id===id).view.getBoundingClientRect();return[b.x,b.y];},tabId);
            await m.mouse.click(r[0]+60,r[1]+50);
          }
          await sleep(2400);
          const control=await read('window.controlRan===true && !!document.querySelector("#control") && getComputedStyle(document.querySelector("#control")).display!=="none"').catch(()=>false);
          const req=f.requested.has('/res/'+c.id);
          const expr=c.expression?await read(c.expression).catch(()=>false):true;
          const url=await m.evaluate(id=>tabs.find(t=>t.id===id)?.view.getURL(),tabId);
          const popupTarget=c.popup&&s.browser.targets().some(t=>t.url().includes('/res/'+c.id));
          const pass=control===true&&f.requested.has('/control.js')&&(!c.request||req===(c.request==='allowed'))&&expr===true&&url===expected&&!popupTarget;
          console.log((pass?'PASS ':'FAIL ')+c.id+' '+JSON.stringify({control,requestObserved:req,expression:expr,url,popupTarget}));
          if(!pass)failures++;
        }catch(e){failures++;console.log('FAIL '+c.id+' '+e.message);}
      }
      if(s.errors.length){console.log('FAIL shell errors',s.errors);failures++;}
    }finally{if(s)await s.kill();await f.close();fs.rmSync(dir,{recursive:true,force:true});}
    process.exitCode=failures?1:0;
  })();
}
if(process.argv.includes('--native')) native().catch(e=>{console.error(e);process.exitCode=1;});
else{
  const test=require('node:test');
  let f;test.before(async()=>{f=fixtures();await f.start();});test.after(()=>f.close());
  for(const c of cases)test('local fixture and list preprocessing: '+c.id,async()=>{
    const direct=f.url('127.0.0.1')+'/case/'+c.id;
    const r=await fetch(direct);assert.equal(r.status,200);const body=await r.text();
    assert.ok(body.includes('<title>'+c.id+'</title>'));assert.ok(body.includes('Legitimate content'));assert.ok(body.includes(c.html(f.url)));
    if(c.rule)assert.equal(listClean.clean(c.rule),c.rule);
    assert.ok(c.request||c.expression);
  });
  test('actual list-work popup parser keeps the three popup rules distinct',()=>{
    const vm=require('node:vm');const mod={exports:{}};
    const source=fs.readFileSync(path.join(__dirname,'../list-work.js'),'utf8');
    // No real list engine is needed for this pure popup parser; load original
    // implementation and expose its private function only in this test VM.
    vm.runInNewContext(source+'\nmodule.exports.parsePopupRules=parsePopupRules;',{
      module:mod,process:{},require(name){if(name==='./site-lists')return {build(){}};if(name==='./filter-lists')return listClean;if(name==='./url-skip')return {};throw Error(name);}
    });
    const parsed=mod.exports.parsePopupRules([list]);
    assert.deepEqual([...parsed.block].sort(),['click-popup.localhost','timer-popup.localhost']);
    assert.deepEqual([...parsed.third],['popunder.localhost']);
    assert.equal(parsed.allow.size,0);
  });
  test('fixture list and benign control actually served',async()=>{
    assert.equal(await (await fetch(f.url('127.0.0.1')+'/list.txt')).text(),list);
    assert.equal(await (await fetch(f.url('127.0.0.1')+'/control.js')).text(),'window.controlRan=true');
    assert.equal(new Set(cases.map(c=>c.id)).size,20);
    assert.equal(await (await fetch(f.url('127.0.0.1')+'/res/exception')).text(),'window.adRan=true');
  });
}
