// JOBS-335: run PART=1..16 node test/video-scriptlets-335.js, one case per <60s shard.
// SULTAN_335_RESOURCES points at an authentic resources.json (Ghostery's uBlock library).
// No public sites, no new dependencies and no production changes.
// --fixtures-only validates routes/rules/player syntax, not native playback.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {spawn,spawnSync}=require('node:child_process');
const MEDIA=Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAVKEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggU07AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAp3AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIlTYCc4+4CTicgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QE95DV4JCwgUC6gTCagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WIlTYCc4+4CThnyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAzLjAwMDAwMDAwMAAfQ7Z1Q4vngQCjwYEAAIBQAwCdASpAADAAAEcIhYWIhYSIAgICdaoD+AIHCNVnmY830gD+/00S//xYV/FhX8WFf/FhX/z8zu3F/OYAo5aBAFMA0QEAARAQABgAGFgv9AAIjAAAo5aBAKcA0QEAARAQABgAGFgv9AAIjAAAo5aBAPoA0QEAARAQABgAGFgv9AAIjAAAo5aBAU0A0QEAARAQABgAGFgv9AAIjAAAo5aBAaEA0QEAARAQABgAGFgv9AAIjAAAo5aBAfQA0QEAARAQABgAGFgv9AAIjAAAo5WBAkcAsQEAARAQFGAAYWC/0AAiMACjloECmwDRAQABEBAAGAAYWC/0AAiMAACjloEC7gDRAQABEBAAGAAYWC/0AAiMAACjloEDQQDRAQABEBAAGAAYWC/0AAiMAACjloEDlQDRAQABEBAAGAAYWC/0AAiMAACjloED6ADRAQABEBAAGAAYWC/0AAiMAACjloEEOwDRAQABEBAAGAAYWC/0AAiMAACjloEEjwDRAQABEBAAGAAYWC/0AAiMAACjloEE4gDRAQABEBAAGAAYWC/0AAiMAACjloEFNQDRAQABEBAAGAAYWC/0AAiMAACjloEFiQDRAQABEBAAGAAYWC/0AAiMAACjlYEF3ACxAQABEBAUYABhYL/QACIwAKOWgQYvANEBAAEQEAAYABhYL/QACIwAAKOWgQaDANEBAAEQEAAYABhYL/QACIwAAKOWgQbWANEBAAEQEAAYABhYL/QACIwAAKOWgQcpANEBAAEQEAAYABhYL/QACIwAAKOWgQd9ANEBAAEQEAAYABhYL/QACIwAAKOWgQfQANEBAAEQEAAYABhYL/QACIwAAKOWgQgjANEBAAEQEAAYABhYL/QACIwAAKOWgQh3ANEBAAEQEAAYABhYL/QACIwAAKOWgQjKANEBAAEQEAAYABhYL/QACIwAAKOWgQkdANEBAAEQEAAYABhYL/QACIwAAKOVgQlxALEBAAEQEBRgAGFgv9AAIjAAo5aBCcQA0QEAARAQABgAGFgv9AAIjAAAo5aBChcA0QEAARAQABgAGFgv9AAIjAAAo5aBCmsA0QEAARAQABgAGFgv9AAIjAAAo5aBCr4A0QEAARAQABgAGFgv9AAIjAAAo5aBCxEA0QEAARAQABgAGFgv9AAIjAAAo5aBC2UA0QEAARAQABgAGFgv9AAIjAAAHFO7a5G7j7OBALeK94EB8YIBo/CBAw==','base64');
const MEDIA2=Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAVSEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggU87AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAp3AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WI9vlzozGwD96cgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QE95DV4JCwgWC6gUCagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WI9vlzozGwD95nyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAzLjAwMDAwMDAwMAAfQ7Z1Q5PngQCjxoEAAIAwBACdASpgAEAAAEcIhYWIhYSIAgICdaoD+AP6AgbybNPqHDhw4cOHDhkA/v1u8//itYdZxf+K3//TZPFXjP/piwCjloEAUwDRAQABEBAAGAAYWC/0AAiFKACjloEApwDRAQABEBAAGAAYWC/0AAiFKACjloEA+gDRAQABEBAAGAAYWC/0AAiFKACjloEBTQDRAQABEBAAGAAYWC/0AAiFKACjloEBoQDRAQABEBAAGAAYWC/0AAiFKACjloEB9ADRAQABEBAAGAAYWC/0AAiFKACjloECRwDRAQABEBAUYABhYL/QACIUoACjloECmwDRAQABEBAAGAAYWC/0AAiFKACjloEC7gDRAQABEBAAGAAYWC/0AAiFKACjloEDQQDRAQABEBAAGAAYWC/0AAiFKACjloEDlQDRAQABEBAAGAAYWC/0AAiFKACjloED6ADRAQABEBAAGAAYWC/0AAiFKACjloEEOwDRAQABEBAAGAAYWC/0AAiFKACjloEEjwDRAQABEBAAGAAYWC/0AAiFKACjloEE4gDRAQABEBAAGAAYWC/0AAiFKACjloEFNQDRAQABEBAAGAAYWC/0AAiFKACjloEFiQDRAQABEBAAGAAYWC/0AAiFKACjloEF3ADRAQABEBAUYABhYL/QACIUoACjloEGLwDRAQABEBAAGAAYWC/0AAiFKACjloEGgwDRAQABEBAAGAAYWC/0AAiFKACjloEG1gDRAQABEBAAGAAYWC/0AAiFKACjloEHKQDRAQABEBAAGAAYWC/0AAiFKACjloEHfQDRAQABEBAAGAAYWC/0AAiFKACjloEH0ADRAQABEBAAGAAYWC/0AAiFKACjloEIIwDRAQABEBAAGAAYWC/0AAiFKACjloEIdwDRAQABEBAAGAAYWC/0AAiFKACjloEIygDRAQABEBAAGAAYWC/0AAiFKACjloEJHQDRAQABEBAAGAAYWC/0AAiFKACjloEJcQDRAQABEBAUYABhYL/QACIUoACjloEJxADRAQABEBAAGAAYWC/0AAiFKACjloEKFwDRAQABEBAAGAAYWC/0AAiFKACjloEKawDRAQABEBAAGAAYWC/0AAiFKACjloEKvgDRAQABEBAAGAAYWC/0AAiFKACjloELEQDRAQABEBAAGAAYWC/0AAiFKACjloELZQDRAQABEBAAGAAYWC/0AAiFKAAcU7trkbuPs4EAt4r3gQHxggGj8IED','base64');
const MSE_SEGMENTS=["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"].map(s=>Buffer.from(s,'base64'));
const KINDS=['plain','fetch-manifest','xhr-manifest','frame','nested-frame','cover','quality','next','fullscreen','subtitles','resume','cookie','json-state','blob','timer','listener'];
const RULES=[
 'set-constant, fixtureScript335, true',
 'prevent-setTimeout, fixtureAdTimer335',
 'prevent-addEventListener, click, fixtureAdListener335',
 'json-prune, fixtureAd335',
 'prevent-fetch, url:/ad-probe-335, emptyStr',
];
const HOSTS=['player335.localhost','frame335.localhost','inner335.localhost'];
const LIST='! Title: synthetic player scriptlet checks\n'+HOSTS.flatMap(h=>RULES.map(r=>h+'##+js('+r+')')).join('\n')+'\n';
const base=(host,port)=>'http://'+host+':'+port;
const html=content=>'<!doctype html><meta charset="utf-8"><title>Local playback checks</title><style>body{margin:0;font:15px sans-serif}main{position:relative;width:320px;height:220px}video{width:320px;height:180px;background:#111}button{position:absolute;top:80px;left:70px;width:180px;height:48px}iframe{display:block;width:340px;height:260px;border:0}</style>'+content;
function frame(url,id,origin){
 return html('<iframe id="action" src="'+url+'" allow="autoplay; fullscreen" allowfullscreen title="Local embedded player"></iframe><script>window.addEventListener("message",e=>{if(e.source!==document.querySelector("iframe").contentWindow||e.origin!=='+JSON.stringify(origin)+'||e.data?.fixture335!=='+id+')return;window.fixture=e.data;if(parent!==window)parent.postMessage(e.data,"*")})</script>');
}
function player(id,kind){
 return html('<main><video id="v" muted playsinline preload="auto"></video><button id="action">Play</button></main><p id="status">Loading</p><script>('+String(function(C){
  const v=document.querySelector('video'), btn=document.querySelector('button'), status=document.querySelector('#status');
  const marker=window.fixtureScript335===true; let timer=false, nuisanceClick=false, ordinaryClick=false, ready=false, error='', stage='initial', maxTime=0, changes=0, caption=false, resumed=false, cookie=false, json=false, adProbe=false, probeReady=false, fullscreenSeen=false;
  const parsed=JSON.parse('{"video":true,"fixtureAd335":true}');json=parsed.video===true&&!('fixtureAd335'in parsed);
  const clip='/clip.webm';
  const second='/second.webm';
  function publish(){const data=window.fixture={fixture335:C.id,marker,timer,nuisanceClick,ordinaryClick,json,adProbe,probeReady,ready,error,stage,maxTime,position:v.currentTime,paused:v.paused,visible:!!v.getClientRects().length,changes,caption,resumed,cookie,fullscreenSeen};if(parent!==window)parent.postMessage(data,'*');}
  function fail(e){error=String(e?.message||e);status.textContent=error;publish();}
  function fixtureAdTimer335(){timer=true;publish();}
  setTimeout(fixtureAdTimer335,50);
  function fixtureAdListener335(){nuisanceClick=true;}
  btn.addEventListener('click',fixtureAdListener335);
  fetch('/ad-probe-335').then(r=>r.text()).then(t=>{adProbe=t==='network';probeReady=true;publish();},()=>{probeReady=true;publish();});
  v.addEventListener('timeupdate',()=>{maxTime=Math.max(maxTime,v.currentTime);if(C.kind==='subtitles')caption=Array.from(v.textTracks).some(t=>t.activeCues?.length>0);publish();});
  document.addEventListener('fullscreenchange',()=>{fullscreenSeen||=!!document.fullscreenElement;publish();});
  function play(){v.play().catch(fail);}
  function setSource(url){return new Promise((ok,no)=>{const a=()=>{v.removeEventListener('error',b);ok();},b=()=>{v.removeEventListener('loadedmetadata',a);no(Error('media load error'));};v.addEventListener('loadedmetadata',a,{once:true});v.addEventListener('error',b,{once:true});v.src=url;});}
  async function prepare(){
   if(C.kind==='fetch-manifest'){
    const manifest=await (await fetch('/segments')).json();if(!Array.isArray(manifest.media))throw Error('missing segment playlist');
    const ms=new MediaSource();v.src=URL.createObjectURL(ms);
    await new Promise((ok,no)=>ms.addEventListener('sourceopen',async()=>{try{const sb=ms.addSourceBuffer('video/webm; codecs="vp8"');
      for(const src of manifest.media){const r=await fetch(src);if(!r.ok)throw Error('segment failed');const b=await r.arrayBuffer();await new Promise((a,z)=>{sb.addEventListener('updateend',a,{once:true});sb.addEventListener('error',z,{once:true});sb.appendBuffer(b);});}
      ms.endOfStream();ok();
    }catch(e){no(e)}},{once:true}));
   }else if(C.kind==='blob'){
    const manifest=await (await fetch('/manifest')).json();if(!manifest.video)throw Error('missing media manifest');
    const r=await fetch(manifest.video);if(!r.ok)throw Error('segment failed');await setSource(URL.createObjectURL(await r.blob()));
   }else if(C.kind==='xhr-manifest'){
    const manifest=await new Promise((ok,no)=>{const x=new XMLHttpRequest();x.open('GET','/manifest');x.onload=()=>{try{ok(JSON.parse(x.responseText))}catch(e){no(e)}};x.onerror=no;x.send()});await setSource(manifest.video);
   }else if(C.kind==='cookie'){cookie=(await (await fetch('/cookie')).text())==='present';if(!cookie)throw Error('content cookie lost');await setSource(clip);}
   else await setSource(clip);
   if(C.kind==='resume'){localStorage.setItem('content-resume-335','1');v.currentTime=Number(localStorage.getItem('content-resume-335'));resumed=v.currentTime>.8;}
   if(C.kind==='subtitles'){const track=document.createElement('track');track.kind='captions';track.label='Local captions';track.srclang='en';track.src='/captions.vtt';track.default=true;v.append(track);track.track.mode='showing';}
   if(C.kind==='next'){v.addEventListener('ended',async()=>{if(changes)return;try{changes++;maxTime=0;await setSource(second+'?episode=2');stage='second';play();}catch(e){fail(e)}});}
   stage='ready';ready=true;status.textContent='Ready';publish();
  }
  btn.addEventListener('click',async()=>{ordinaryClick=true;if(!ready)return;
   try{if(C.kind==='cover'&&stage==='ready'){stage='cover-dismissed';btn.textContent='Play now';publish();return;}
    if(C.kind==='quality'&&!changes){changes++;await setSource(second+'?quality=2');if(v.videoWidth!==96)throw Error('quality did not switch');maxTime=0;}
    if(C.kind==='fullscreen')await v.requestFullscreen();
    if(C.kind==='timer')await new Promise(ok=>setTimeout(ok,60));
    stage='playing';play();publish();
   }catch(e){fail(e);}
  });
  setInterval(publish,100);prepare().catch(fail);
 })+')('+JSON.stringify({id,kind})+')</script>');
}
function fixture(){
 let port;const hits=[];const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;hits.push(p);
  res.setHeader('Cache-Control','no-store');
  if(p==='/list'){res.setHeader('Content-Type','text/plain');return res.end(LIST);}
  if(p==='/ad-probe-335')return res.end('network');
  if(p==='/manifest'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({video:'/clip.webm',fixtureAd335:true}));}
  if(p==='/cookie')return res.end((req.headers.cookie||'').includes('content335=ok')?'present':'missing');
  if(p==='/captions.vtt'){res.setHeader('Content-Type','text/vtt');return res.end('WEBVTT\n\n00:00:00.000 --> 00:00:02.500\nLocal test caption\n');}
  if(p==='/segments'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({media:MSE_SEGMENTS.map((_,i)=>'/segment/'+i)}));}
  const seg=/^\/segment\/([0-4])$/.exec(p);if(seg){res.setHeader('Content-Type','video/webm');return res.end(MSE_SEGMENTS[+seg[1]]);}
  if(p==='/clip.webm'||p==='/second.webm'){const media=p==='/second.webm'?MEDIA2:MEDIA;let a=0,b=media.length-1,code=200;const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');if(m){a=+m[1];b=m[2]?Math.min(+m[2],b):b;if(a>b){res.writeHead(416);return res.end();}code=206;}
   const bytes=media.subarray(a,b+1);res.writeHead(code,{'Content-Type':'video/webm','Content-Length':bytes.length,'Accept-Ranges':'bytes',...(code===206?{'Content-Range':'bytes '+a+'-'+b+'/'+media.length}:{})});return res.end(bytes);}
  const m=/^\/(case|frame|inner)\/(\d+)$/.exec(p),id=m&&+m[2],kind=KINDS[id-1];if(!kind){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type','text/html');if(kind==='cookie')res.setHeader('Set-Cookie','content335=ok; Path=/; SameSite=Lax');
  if(m[1]==='case'&&['frame','nested-frame'].includes(kind))return res.end(frame(base(HOSTS[1],port)+'/frame/'+id,id,base(HOSTS[1],port)));
  if(m[1]==='frame'&&kind==='nested-frame')return res.end(frame(base(HOSTS[2],port)+'/inner/'+id,id,base(HOSTS[2],port)));
  return res.end(player(id,kind));
 });return {hits,async listen(){await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});port=server.address().port;return port;},close(){server.closeAllConnections();server.close();}};
}
function resources(){
 const file=process.env.SULTAN_335_RESOURCES;assert(file,'Set SULTAN_335_RESOURCES to the authentic uBlock resource library JSON');
 const bytes=fs.readFileSync(file);const data=JSON.parse(bytes.toString('utf8'));console.log('Resource digest: '+require('node:crypto').createHash('sha256').update(bytes).digest('hex'));const names=new Set(data.scriptlets.flatMap(x=>[x.name,...x.aliases]).map(x=>x.replace(/\.js$/,'')));
 for(const rule of RULES)assert(names.has(rule.split(',')[0]),'Resource missing: '+rule);
 assert(data.scriptlets.length>100,'Use the full authentic library, not stubs');return path.resolve(file);
}
async function selfCheck(){
 const f=fixture(),port=await f.listen();try{
 assert.equal(KINDS.length,16);assert.equal(new Set(KINDS).size,16);assert.equal(MEDIA.subarray(0,4).toString('hex'),'1a45dfa3');
 for(let i=1;i<=16;i++)for(const p of ['case','frame','inner']){const r=await fetch(base('127.0.0.1',port)+'/'+p+'/'+i);assert(r.ok);const txt=await r.text();for(const m of txt.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);}
 for(let i=0;i<5;i++){const r=await fetch(base('127.0.0.1',port)+'/segment/'+i);assert(r.ok);assert.deepEqual(Buffer.from(await r.arrayBuffer()),MSE_SEGMENTS[i]);}
 const check=await fetch(base('127.0.0.1',port)+'/list');assert.equal(await check.text(),LIST);
 const r=await fetch(base('127.0.0.1',port)+'/clip.webm',{headers:{Range:'bytes=0-31'}});assert.equal(r.status,206);assert.equal((await r.arrayBuffer()).byteLength,32);
 if(process.env.SULTAN_335_RESOURCES)resources();console.log('PASS 16 local fixture routes, player JS syntax, range, scriptlet names (if resource file supplied); native playback NOT RUN.');
 }finally{f.close();}
}
async function native(){
 const file=resources(),{start,sleep}=require('./app'),f=fixture(),port=await f.listen(),root=fs.mkdtempSync(path.join(os.tmpdir(),'video-scriptlets-335-'));
 let s;const id=Number(process.env.PART),kind=KINDS[id-1];
 try{
  // Preserve sandbox: the shared runner omits its legacy --no-sandbox flag when TEST_SANDBOX is set.
  if(process.platform==='win32')process.env.TEST_SANDBOX='1';s=await start(path.join(root,'data'),{env:{SULTAN_FILTER_LISTS:base('localhost',port)+'/list',SULTAN_RESOURCES:file}});
  const m=await s.unlock('local-fixture-335',true);
  const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code,true),code);
  const state=()=>guest('window.fixture||null');
  const wait=async(fn,ms)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn().catch(()=>false))return true;await sleep(100)}return false};
  const go=async(on)=>{await m.evaluate(on=>saveSetting({adblock:on}),on);await m.evaluate(url=>{const t=newTab(url);for(const old of [...tabs])if(old.id!==t.id)closeTab(old.id);activate(t.id)},base(HOSTS[0],port)+'/case/'+id+'?on='+on);};
  async function click(){const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});await m.mouse.click(x+160,y+104);}
  for(const on of [true,false]){
   let attempts=0,hitStart;while(true){hitStart=f.hits.length;await go(on);if(await wait(async()=>{let x=await state();return x?.fixture335===id&&x.ready&&x.probeReady&&x.marker===on},4500))break;if(++attempts>=2)throw Error('not ready or wrong injection state: '+JSON.stringify(await state()));}
   await sleep(900); // a page that has just opened takes no clicks yet
   await click();if(kind==='cover'){await sleep(500);await click();}
   const complete=x=>x&&!x.paused&&x.visible&&!x.error&&x.maxTime>(kind==='resume'?1.3:.35)&&x.ordinaryClick&&(kind!=='next'||x.changes===1&&x.stage==='second')&&(kind!=='quality'||x.changes===1)&&(kind!=='fullscreen'||x.fullscreenSeen)&&(kind!=='subtitles'||x.caption)&&(kind!=='resume'||x.resumed)&&(kind!=='cookie'||x.cookie);
   assert(await wait(async()=>complete(await state()),kind==='next'?6500:3500),'playback failed '+JSON.stringify(await state()));
   const x=await state();assert.equal(x.marker,on);assert.equal(x.timer,!on);assert.equal(x.nuisanceClick,!on);assert.equal(x.json,on);assert.equal(x.adProbe,!on);assert.equal(f.hits.slice(hitStart).includes('/ad-probe-335'),!on,'ad probe network request mismatch');
   console.log(JSON.stringify({id,kind,scripts:on,result:'PASS',state:x}));if(kind==='fullscreen'){await m.keyboard.press('Escape');await sleep(300);}
  }
  assert.equal(s.errors.length,0,JSON.stringify(s.errors));
 }finally{if(s)await s.kill().catch(()=>{});f.close();fs.rmSync(root,{recursive:true,force:true});}
}
if(process.argv.includes('--fixtures-only'))selfCheck().catch(e=>{console.error(e.stack);process.exitCode=1;});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e.stack);process.exitCode=1;});
else{const part=Number(process.env.PART);assert(Number.isInteger(part)&&part>=1&&part<=16,'Set PART=1..16');const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL shard exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{}process.exitCode=1},57000);child.on('exit',(c,s)=>{clearTimeout(timer);process.exitCode||=c||(s?1:0)});child.on('error',e=>{clearTimeout(timer);console.error(e.stack);process.exitCode=1});}
