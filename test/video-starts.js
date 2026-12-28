// JOBS-326: native playback acceptance. PART=1..12 (two independent cases per shard).
// --fixtures-only validates HTTP topology and locally generated media, NOT playback.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
// Synthetic 64x48 blue VP8/Opus WebM, four seconds. Generated from lavfi color
// and very low amplitude sine, not from any existing video/audio. Keeping the
// bytes here lets the test create the local media on Windows without ffmpeg.
const MEDIA=Buffer.from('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','base64');
const MSE_SEGMENTS=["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"].map(s=>Buffer.from(s,'base64'));
const KINDS=['sound-consent','second-click','cover','ad-check','partner','cookie','age-prompt','source-change','fullscreen','nested-frame','blob','mse','playlist'];
const CASES=[
 ...KINDS.map((kind,i)=>({n:i+1,kind,variant:0})),
 ...['sound-consent','second-click','cover','ad-check','partner','cookie','source-change','fullscreen','blob','mse','playlist'].map((kind,i)=>({n:i+14,kind,variant:1}))
];
const LIST='! synthetic media tests only\n/ad-probe.js$script\n/ad-slot.webm$media\n';
const base=(host,port)=>'http://'+host+':'+port;
function urls(c,port){
 const host=c.n%2?'localhost':'127.0.0.1',other=host==='localhost'?'127.0.0.1':'localhost',a=base(host,port),b=base(other,port);
 return {source:a+'/case/'+c.n,player:b+'/player/'+c.n,nested:a+'/inner/'+c.n,media:b+'/clip.webm',local:a+'/clip.webm',prime:b+'/prime/'+c.n};
}
const esc=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const html=content=>'<!doctype html><meta charset="utf-8"><title>Local playback fixture</title><style>body{margin:0;font:16px sans-serif;background:#eef;color:#111}main{position:relative;width:320px;height:220px}video{position:absolute;width:320px;height:220px}#action{position:absolute;left:60px;top:80px;width:200px;height:60px;z-index:2}#message{position:absolute;left:0;top:220px;width:320px;background:white}iframe{display:block;width:320px;height:260px;border:0}</style>'+content;
function frame(url,c,origin){
 // The sampler only trusts the matching local child, exact origin and case.
 return html('<iframe id="action" style="position:static;width:320px;height:260px" src="'+esc(url)+'" allow="autoplay; fullscreen" allowfullscreen title="Local embedded player"></iframe><script>window.addEventListener("message",e=>{if(e.source!==document.querySelector("iframe").contentWindow||e.origin!=='+JSON.stringify(origin)+'||e.data?.type!=="local-video-state"||e.data.case!=='+c.n+')return;window.fixture=e.data;if(parent!==window)parent.postMessage(e.data,"*")})</script>');
}
function player(c,u){
 const embedded=['partner','cookie','nested-frame'].includes(c.kind);
 const mediaOrigin=new URL(embedded?u.player:u.source).origin;
 const clip=(c.kind==='partner'&&c.variant===1?u.local:mediaOrigin+'/clip.webm');
 const config={...c,clip,second:clip+'?version=2',ad:mediaOrigin+'/ad-slot.webm',probe:mediaOrigin+'/ad-probe.js',cookie:mediaOrigin+'/cookie/'+c.n};
 return html('<main><video id="v" playsinline loop preload="auto"></video><button id="action">Play</button></main><p id="message" role="status">Ready</p><script>('+String(function(C){
  const v=document.getElementById('v'),action=document.getElementById('action'),msg=document.getElementById('message');
  let clicks=0,progress=0,previous=0,stage='initial',error='',kind=C.kind,adPlayed=false,sourceChanged=false,changing=false,preparing=false;
  v.muted=C.variant===0;v.volume=.1;
  function show(s){msg.textContent=s;}
  function snapshot(){return {type:'local-video-state',case:C.n,clicks,progress,position:v.currentTime,paused:v.paused,ready:v.readyState,stage,error,message:msg.textContent,sourceChanged,adPlayed,visible:!!v.getClientRects().length&&getComputedStyle(v).visibility!=='hidden',fullscreen:!!document.fullscreenElement,src:v.currentSrc};}
  function publish(){const data=window.fixture=snapshot();if(parent!==window)parent.postMessage(data,'*');}
  function play(){v.play().then(()=>{show('Playing');publish();}).catch(e=>{error=e.name;show('Playback could not start: '+e.name);publish();});}
  function readySource(src){v.src=src;previous=0;progress=0;}
  async function localSource(){
   if(kind==='blob'){
    const result=await fetch(C.clip);if(!result.ok)throw Error('Local media request failed');
    readySource(URL.createObjectURL(await result.blob()));
   }else if(kind==='mse'){
    const type='video/webm; codecs="vp8"';
    if(!window.MediaSource||!MediaSource.isTypeSupported(type))throw Error('MediaSource type unavailable');
    const ms=new MediaSource();readySource(URL.createObjectURL(ms));
    await new Promise((ok,no)=>{ms.addEventListener('sourceopen',async()=>{try{const sb=ms.addSourceBuffer(type);
      for(let i=0;i<5;i++){
       const r=await fetch('/mse/'+i);if(!r.ok)throw Error('Local media segment request failed');
       const bytes=await r.arrayBuffer();
       await new Promise((resolve,reject)=>{
        const error=()=>{sb.removeEventListener('updateend',updated);reject(Error('SourceBuffer segment '+i+' error'));};
        const updated=()=>{sb.removeEventListener('error',error);resolve();};
        sb.addEventListener('error',error,{once:true});sb.addEventListener('updateend',updated,{once:true});sb.appendBuffer(bytes);
       });
      }
      ms.endOfStream();ok();}catch(e){no(e);}}, {once:true});});
   }else readySource(C.clip);
   stage='content';preparing=false;show('Ready');publish();
  }
  async function prepare(){
   if(kind==='ad-check'){
    stage='checking';show('Checking player availability');const probe=document.createElement('script');probe.src=C.probe;
    probe.onerror=()=>{stage='blocked-message';show('Playback unavailable: site detected a blocked resource');publish();};
    probe.onload=()=>localSource().catch(fail);document.head.append(probe);
   }else if(kind==='cookie'){
    try{const r=await fetch(C.cookie,{credentials:'include'});if((await r.text())!=='cookie-present'){stage='cookie-message';show('Playback requires the site cookie');publish();return;}await localSource();}catch(e){fail(e);}
   }else if(kind==='playlist'){
    stage='ad';v.loop=false;readySource(C.ad);show('Waiting for first playlist entry');publish();
    const next=()=>{if(stage!=='ad')return;stage='content';v.loop=true;readySource(C.clip);show('Next playlist entry');if(clicks)play();publish();};
    v.addEventListener('ended',next);v.addEventListener('error',next);
   }else await localSource();
  }
  function fail(e){preparing=false;error=String(e.message||e);stage='error';show(error);publish();}
  function start(){
   clicks++;
   if(kind==='sound-consent'&&clicks===1){v.muted=false;show('Enable sound, then press Play');action.textContent='Play with sound';publish();return;}
   if(kind==='second-click'&&clicks===1){show('Press again to start playback');action.textContent='Play again';publish();return;}
   if(kind==='cover'&&clicks===1){action.style.opacity='1';action.textContent='Play';show('Overlay dismissed; press Play');publish();return;}
   if(kind==='age-prompt'&&clicks===1){show('Synthetic age-question acknowledged; press Play');action.textContent='Play';publish();return;}
   if(['blocked-message','cookie-message','error','checking'].includes(stage)){publish();return;}
   if(kind==='fullscreen'){try{const p=v.requestFullscreen();if(p)p.catch(e=>{error=e.name;show('Fullscreen request: '+e.name);publish();});}catch(e){error=e.name;}}
   play();publish();
  }
  if(kind==='cover'){action.style.opacity='0';action.setAttribute('aria-label','Synthetic transparent layer');}
  if(kind==='sound-consent')action.textContent='Enable sound';
  if(kind==='age-prompt')action.textContent='Acknowledge test question';
  action.onclick=start;
  v.addEventListener('timeupdate',()=>{
   const at=v.currentTime;if(at>previous&&at-previous<1.5)progress+=at-previous;previous=at;
   if(stage==='ad'&&progress>.25)adPlayed=true;
   if(kind==='source-change'&&stage==='content'&&!changing&&progress>.55){
    changing=true;sourceChanged=true;stage='new-source';readySource(C.second);show('Source changed');play();
   }
   publish();
  });
  v.addEventListener('playing',publish);v.addEventListener('pause',publish);v.addEventListener('error',()=>{if(stage!=='ad'){error='media error '+v.error?.code;show(error);publish();}});
  document.addEventListener('fullscreenchange',publish);
  preparing=true;prepare().catch(fail);setInterval(publish,100);publish();
 })+')('+JSON.stringify(config)+')</script>');
}
function fixture(){
 let port;
 const hits=[];
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost'),p=u.pathname;hits.push({host:req.headers.host,path:p});
  if(p==='/list'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end(LIST);}
  if(p==='/clip.webm'||p==='/ad-slot.webm'){
   let from=0,to=MEDIA.length-1,code=200;const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
   if(range){from=+range[1];to=range[2]?Math.min(+range[2],to):to;if(from>to){res.writeHead(416,{'Content-Range':'bytes */'+MEDIA.length});return res.end();}code=206;}
   const b=MEDIA.subarray(from,to+1);res.writeHead(code,{'Content-Type':'video/webm','Content-Length':b.length,'Accept-Ranges':'bytes','Access-Control-Allow-Origin':'*','Cache-Control':'no-store',...(code===206?{'Content-Range':'bytes '+from+'-'+to+'/'+MEDIA.length}:{})});return res.end(b);
  }
  const seg=/^\/mse\/([0-4])$/.exec(p);if(seg){const bytes=MSE_SEGMENTS[+seg[1]];res.writeHead(200,{'Content-Type':'video/webm','Content-Length':bytes.length,'Cache-Control':'no-store'});return res.end(bytes);}
  if(p==='/ad-probe.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end('window.localResourceLoaded=true;');}
  const m=/^\/(case|player|inner|prime|cookie)\/(\d+)$/.exec(p),c=m&&CASES.find(x=>x.n===+m[2]);
  if(!c){res.writeHead(404);return res.end('Unknown fixture');}
  const urlsFor=urls(c,port);
  if(m[1]==='cookie'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end((req.headers.cookie||'').includes('fixture326=ok')?'cookie-present':'cookie-absent');}
  if(m[1]==='prime'){res.writeHead(200,{'Content-Type':'text/html','Set-Cookie':'fixture326=ok; Path=/; SameSite=None; Secure'});return res.end(html('<p id="primed">Local test cookie primed</p>'));}
  res.writeHead(200,{'Content-Type':'text/html; charset=UTF-8','Cache-Control':'no-store'});
  if(m[1]==='case'&&['partner','cookie','nested-frame'].includes(c.kind))return res.end(frame(urlsFor.player,c,new URL(urlsFor.player).origin));
  if(m[1]==='player'&&c.kind==='nested-frame')return res.end(frame(urlsFor.nested,c,new URL(urlsFor.nested).origin));
  return res.end(player(c,urlsFor));
 });
 return {hits,async listen(){await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});port=server.address().port;return port;},close(){server.closeAllConnections();server.close();}};
}
async function selfCheck(){
 assert.equal(CASES.length,24);assert.equal(new Set(CASES.map(c=>c.n)).size,24);assert.equal(MEDIA.subarray(0,4).toString('hex'),'1a45dfa3');
 const f=fixture(),port=await f.listen();
 try{for(const c of CASES){const u=urls(c,port);for(const v of Object.values(u)){assert(['localhost','127.0.0.1'].includes(new URL(v).hostname));const r=await fetch(v.replace('localhost','127.0.0.1'));assert.equal(r.status,200);assert((await r.arrayBuffer()).byteLength>0);}const page=player(c,u);assert(page.includes('local-video-state'));const script=page.match(/<script>([\s\S]*)<\/script>/)[1];new (require('node:vm').Script)(script);}
 assert.equal(MSE_SEGMENTS.length,5);assert.equal(MSE_SEGMENTS[0].subarray(0,4).toString('hex'),'1a45dfa3');
 for(let i=0;i<5;i++){const res=await fetch(base('127.0.0.1',port)+'/mse/'+i);assert(res.ok);const data=Buffer.from(await res.arrayBuffer());assert.deepEqual(data,MSE_SEGMENTS[i]);if(i>0)assert.equal(data.subarray(0,4).toString('hex'),'1f43b675');}
 const r=await fetch(base('127.0.0.1',port)+'/clip.webm',{headers:{Range:'bytes=0-31'}});assert.equal(r.status,206);assert.equal((await r.arrayBuffer()).byteLength,32);
 console.log('PASS 24 synthetic fixtures, local media header, HTTP routes, Range response, ordered WebM MSE segments and player script parse; native playback NOT RUN.');
 }finally{f.close();}
}
const part=Number(process.env.PART||0);
async function native(){
 const {start,sleep}=require('./app'),f=fixture(),port=await f.listen(),root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-video-starts-'));
 let s,fail=0;
 try{
  s=await start(path.join(root,'data'),{env:{SULTAN_FILTER_LISTS:base('localhost',port)+'/list',SULTAN_RESOURCES:path.join(__dirname,'local-test-resources.json')}});
  const m=await s.unlock('local-video-fixture-only',true);await sleep(2200);
  const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code,true),code);
  const wait=async(fn,ms)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn().catch(()=>false))return true;await sleep(90);}return false;};
  const go=async url=>{await m.evaluate(url=>{const t=newTab(url);for(const old of [...tabs])if(old.id!==t.id)closeTab(old.id);activate(t.id)},url);assert(await wait(async()=>await m.evaluate(()=>tabUrl(current()))===url&&await guest('document.readyState==="complete"'),3000),'fixture did not load');await sleep(700);};
  const state=()=>guest('window.fixture||null');
  async function click(){
   const r=await guest('document.getElementById("action").getBoundingClientRect().toJSON()');assert(r.width>0&&r.height>0);
   const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});
   // The inner play button is centred horizontally at y=110 in all frame levels.
   const dy=r.height>100?110:r.height/2;await m.mouse.click(x+r.x+r.width/2,y+r.y+dy);
  }
  for(const c of CASES.slice((part-1)*2,part*2)){
   const u=urls(c,port);let clicks=0,last=null;
   try{
    if(c.kind==='cookie'){await go(u.prime);await m.evaluate(on=>saveSetting({blockThirdPartyCookies:on}),c.variant===0);}
    const before=f.hits.length;await go(u.source);
    assert(await wait(async()=>!!(await state()),2500),'no local player state');
    await wait(async()=>!['initial','checking'].includes((await state())?.stage),2000);
    const played=async()=>{const v=await state();return v&&!v.paused&&(c.kind!=='source-change'||v.sourceChanged)&&v.stage!=='ad'&&v.progress>.35;};
    await click();clicks++;
    let playing=await wait(played,c.kind==='playlist'?6000:c.kind==='source-change'?3500:1700);
    if(!playing&&['sound-consent','second-click','cover','age-prompt'].includes(c.kind)){await click();clicks++;playing=await wait(played,2500);}
    last=await state();
    // A site may intentionally display a message rather than play. Measure
    // both instead of overriding its choice or assuming all routes must pass.
    const expectedBlocked=c.kind==='ad-check'||(c.kind==='cookie'&&c.variant===0);
    const ok=expectedBlocked?!playing&&['blocked-message','cookie-message'].includes(last?.stage):playing&&last?.visible&&(c.kind!=='playlist'||!last.adPlayed);
    if(!ok)fail++;
    console.log(JSON.stringify({n:c.n,kind:c.kind,variant:c.variant,playing,clicks,expectedBlocked,observed:last,adRequested:f.hits.slice(before).some(h=>h.path==='/ad-slot.webm'),result:ok?'PASS':'FAIL'}));
    if(c.kind==='fullscreen'){await m.keyboard.press('Escape');await sleep(400);}
   }catch(e){fail++;console.error(JSON.stringify({n:c.n,kind:c.kind,clicks,last,result:'ERROR',error:e.stack||String(e)}));}
   finally{if(c.kind==='cookie')await m.evaluate(()=>saveSetting({blockThirdPartyCookies:true}));}
  }
  if(s.errors.length){fail++;console.error('Renderer errors:',JSON.stringify(s.errors));}process.exitCode=fail?1:0;
 }finally{if(s)await s.kill().catch(()=>{});f.close();fs.rmSync(root,{recursive:true,force:true});}
}
if(process.argv.includes('--fixtures-only'))selfCheck().catch(e=>{console.error(e.stack);process.exitCode=1;});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e.stack);process.exitCode=1;});
else{assert(Number.isInteger(part)&&part>=1&&part<=12,'Set PART=1..12');const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL shard exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{}process.exitCode=1;},57000);child.on('exit',(code,signal)=>{clearTimeout(timer);process.exitCode||=code||(signal?1:0);});child.on('error',e=>{clearTimeout(timer);console.error(e.stack);process.exitCode=1;});}
