// NATIVE NOT RUN: local fixture checks are not playback acceptance.
// Local invented picture and test tone, no external sites. PART=1..4, 57 s watchdog.
// Fixture-only validates local routes, not playback. Hardware checks remain manual.
// Generated with ffmpeg testsrc2 + low-volume sine test signal, VP9/Opus; no copyrighted media.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,spawnSync}=require('node:child_process');
const clip=fs.readFileSync(path.join(__dirname,'film-346.webm'));
async function site(){
 let port;
 const html=(nested=false)=>`<!doctype html><meta charset=utf-8><title>Invented film</title><style>body{margin:0;background:#222;color:white}iframe{width:98vw;height:90vh;border:0}#wrap{width:100%;height:100vh;background:#111}video{width:100%;height:70vh}button,a{font:18px sans-serif;color:white;background:#555;margin:4px}</style>
 ${nested?' <iframe allowfullscreen allow="fullscreen" src="/inner"></iframe>':
 '<div id="wrap"><video id="v" preload="auto" crossorigin="anonymous" src="/media"><track kind="subtitles" srclang="en" label="Synthetic words" default></video><button id="play">Play</button><button id="full">Fullscreen</button><button id="question">Question</button><button id="permission">Permission</button><a id="download" href="/download" download>Download</a></div><script>const v=document.querySelector("video"),w=document.querySelector("#wrap"); let episode=1,dblclicks=0,trustedDouble=false,toggleError="",events=[];const record=(type,extra={})=>{events.push({type,full:!!document.fullscreenElement,active:navigator.userActivation?.isActive,...extra});if(events.length>24)events.shift()};document.addEventListener("fullscreenchange",()=>record("fullscreenchange"));document.addEventListener("fullscreenerror",()=>record("fullscreenerror"));v.addEventListener("click",e=>record("video-click",{detail:e.detail,trusted:e.isTrusted})); v.querySelector("track").src="http://localhost:'+port+'/captions"; const toggle=()=>document.fullscreenElement?document.exitFullscreen():w.requestFullscreen(); document.querySelector("#play").onclick=()=>v.play();document.querySelector("#full").onclick=toggle;v.ondblclick=async e=>{dblclicks++;trustedDouble=e.isTrusted;record("video-dblclick",{detail:e.detail,trusted:e.isTrusted});toggleError="";try{await toggle();record("toggle-resolved")}catch(err){toggleError=String(err);record("toggle-rejected",{error:toggleError})}};document.addEventListener("keydown",e=>{if(e.key.toLowerCase()==="f")toggle()});document.querySelector("#question").onclick=()=>alert("Invented film question");document.querySelector("#permission").onclick=()=>Notification.requestPermission();v.onended=()=>{episode++;v.src="/media?episode="+episode;v.play()};window.film=()=>({time:v.currentTime,paused:v.paused,duration:v.duration,full:!!document.fullscreenElement,ready:v.readyState,frames:v.getVideoPlaybackQuality().totalVideoFrames,audio:v.webkitAudioDecodedByteCount||0,width:v.videoWidth,muted:v.muted,volume:v.volume,episode,dblclicks,trustedDouble,toggleError,events:events.slice(),cues:v.textTracks[0].cues?.length||0});</script>'}`;
 const server=http.createServer((q,r)=>{
  const p=new URL(q.url,'http://127.0.0.1').pathname;
  if(p==='/media') {let start=0,end=clip.length-1;const m=/^bytes=(\d+)-(\d*)$/.exec(q.headers.range||'');if(m){start=+m[1];end=m[2]?Math.min(+m[2],end):end;if(start>end){r.writeHead(416,{'Content-Range':'bytes */'+clip.length});return r.end()}}const b=clip.subarray(start,end+1);r.writeHead(m?206:200,{'Content-Type':'video/webm','Accept-Ranges':'bytes','Content-Length':b.length,...(m?{'Content-Range':`bytes ${start}-${end}/${clip.length}`}:{})});return r.end(b)}
  if(p==='/captions'){r.writeHead(200,{'Content-Type':'text/vtt','Access-Control-Allow-Origin':'*'});return r.end('WEBVTT\n\n00:00:00.000 --> 00:00:16.000\nInvented caption\n')}
  if(p==='/download'){r.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="film-test.txt"'});return r.end('synthetic download')}
  if(p==='/list')return r.end('! local only\n');
  r.setHeader('Content-Type','text/html');
  if(p==='/nested')return r.end(html(true));if(p==='/inner')return r.end(html(true).replace('src="/inner"','src="/player"'));if(p==='/empty')return r.end('<title>Other tab</title>Other tab');
  return r.end(html());
 });
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});port=server.address().port;
 return {base:'http://127.0.0.1:'+port,close(){server.closeAllConnections();server.close()}};
}
async function selfcheck(){const f=await site();try{
 assert.equal(clip.subarray(0,4).toString('hex'),'1a45dfa3');
 const m=await fetch(f.base+'/media',{headers:{Range:'bytes=10-99'}});assert.equal(m.status,206);assert.deepEqual(Buffer.from(await m.arrayBuffer()),clip.subarray(10,100));
 const player=await(await fetch(f.base+'/player')).text();assert.match(player,/video-dblclick/);assert.match(player,/fullscreenerror/);assert.match(player,/toggle-rejected/);assert.match(await(await fetch(f.base+'/nested')).text(),/src="\/inner"/);assert.match(await(await fetch(f.base+'/inner')).text(),/src="\/player"/);
 const c=await fetch(f.base.replace('127.0.0.1','localhost')+'/captions');assert.equal(c.headers.get('access-control-allow-origin'),'*');assert.match(await c.text(),/Invented caption/);
 assert.equal(await(await fetch(f.base+'/download')).text(),'synthetic download');console.log('PASS invented media, ranges, nested frames, cross-host VTT and download routes (not native)');
}finally{f.close()}}
async function native(){
 const f=await site(),root=fs.mkdtempSync(path.join(os.tmpdir(),'film346-')),folder=path.join(root,'downloads');fs.mkdirSync(folder);
 const profile=path.join(root,'profile');fs.mkdirSync(profile);fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify({idleMinutes:0,downloadFolder:folder,downloadAsk:false,virusCheck:false}));
 if(process.platform==='linux'&&process.getuid?.()===0)delete process.env.TEST_SANDBOX;
 const {start,sleep}=require('./app');let s,m;const part=Number(process.env.PART);
 try{
 s=await start(profile);m=await s.unlock('local-film-346!',true);
 const wait=async(fn,ms=9000)=>{for(const end=Date.now()+ms;Date.now()<end;){const v=await fn().catch(()=>null);if(v)return v;await sleep(100)}throw Error('fixture condition timed out: '+fn)};
 const target=f.base+(part===4?'/nested':'/player');
 await m.evaluate(u=>newTab(u),target);
 const script=(expression)=>m.evaluate(expr=>current().view.executeJavaScript(expr),expression);
 const prefix='(()=>{let d=document,x=0,y=0;while(d.querySelector("iframe")){const f=d.querySelector("iframe"),r=f.getBoundingClientRect();x+=r.x;y+=r.y;d=f.contentDocument;}';
 const state=()=>script(prefix+'return d.defaultView.film?.()})()');
 const click=async(sel,count=1)=>{const a=await m.evaluate(async ({sel,prefix})=>{const box=current().view.getBoundingClientRect(),r=await current().view.executeJavaScript(prefix+'const r=d.querySelector('+JSON.stringify(sel)+').getBoundingClientRect();return [x+r.x+r.width/2,y+r.y+r.height/2]})()');return[box.x+r[0],box.y+r[1]]},{sel,prefix});assert(a.every(Number.isFinite),'valid shell-relative pointer coordinates');await m.mouse.move(...a);if(count===2){for(const clickCount of [1,2]){await m.mouse.down({clickCount});await m.mouse.up({clickCount})}}else await m.mouse.click(...a,{clickCount:1})};
 await wait(async()=>{const v=await state();return v?.ready>=2&&v.width>0});await sleep(900);await click('#play');
 const advancing=async()=>{const a=await wait(async()=>{const v=await state();return v&&!v.paused&&v.time>0.15?v:null});await sleep(550);const b=await state();assert((b.episode>a.episode||b.time>a.time)&&!b.paused);if(b.episode===a.episode)assert(b.frames>=a.frames);assert.equal(b.muted,false);return b};
 const fullscreen=async()=>{await wait(async()=> (await state())?.full);await advancing()};
 const press=key=>{if(process.platform==='win32')spawnSync('powershell',['-NoProfile','-Command',"Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('"+({Escape:'{ESC}',Enter:'{ENTER}'}[key]||key)+"')"]);else spawnSync('xdotool',['key',key==='Enter'?'Return':key])}; // real keys: a page in full screen gets them, not Sultan's window
 const leave=async()=>{press('Escape');await wait(async()=>!(await state())?.full);await advancing()};
 const base=await advancing();
 if(part===1){await click('#full');await fullscreen();await click('#full');await wait(async()=>!(await state())?.full);await advancing();const beforeDouble=(await state()).dblclicks;await click('video',2);await wait(async()=> (await state()).dblclicks===beforeDouble+1);assert((await state()).trustedDouble,'must deliver a trusted double click');try{await fullscreen()}catch(e){throw Error('Trusted double click delivered; fullscreen failed: '+JSON.stringify(await state()),{cause:e})}await leave();await click('video');press('f');await fullscreen();await leave();}
 if(part===2){await m.evaluate(u=>{const id=current().id;newTab(u);const other=current();activate(id);startSplit(other);},f.base+'/empty');await advancing();await m.evaluate(()=>toggleTheater());await wait(()=>m.evaluate(()=>current().theater===true));const before=await m.evaluate(()=>({split:[...splitPair],panel:panelName,theater:current().theater}));await click('video',2);await fullscreen();await leave();assert.deepEqual(await m.evaluate(()=>({split:[...splitPair],panel:panelName,theater:current().theater})),before);}
 if(part===3){await click('#full');await fullscreen();click('#question').catch(()=>{});await wait(()=>m.evaluate(()=>!!document.querySelector('#talk-ok')));await sleep(400);press('Enter');await wait(()=>m.evaluate(()=>!document.querySelector('#talk-ok')));await advancing();await click('#permission');await wait(()=>m.evaluate(()=>permQueue.length>0));await m.evaluate(()=>document.getElementById('permbar-block').click());await advancing();await click('#download');await wait(()=>m.evaluate(()=>[...downloadsList.values()].some(d=>d.state==='completed'&&d.name==='film-test.txt')));await advancing();await m.evaluate(()=>window.sultan.lock()).catch(()=>{});await s.find('lock.html');console.log('Lock reached; playback intentionally ends when the session is destroyed; no resume claim');}
 if(part===4){await wait(async()=> (await state()).cues>0);await click('#full');await fullscreen();await leave();await script(prefix+'const v=d.querySelector("video");if(!Number.isFinite(v.duration)||v.duration<=0)throw Error("unknown duration");v.currentTime=Math.max(0,v.duration-0.25);return true})()');await wait(async()=> (await state()).episode>=2);await advancing();}
 if(part!==3){const last=await state();assert(last.episode>base.episode||last.time>=base.time);console.log(JSON.stringify({part,base,last,errors:s.errors}));}assert.deepEqual(s.errors,[]);
 }finally{if(s)await s.kill().catch(()=>{});f.close();fs.rmSync(root,{recursive:true,force:true})}
}
if(process.argv.includes('--fixtures-only'))selfcheck().catch(e=>{console.error(e);process.exitCode=1});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e);process.exitCode=1});
else{assert([1,2,3,4].includes(Number(process.env.PART)),'PART=1..4');const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:process.env,detached:process.platform!=='win32'});const timer=setTimeout(()=>{if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{};console.error('57-second deadline exceeded');process.exitCode=1},57000);child.on('exit',(n,s)=>{clearTimeout(timer);process.exitCode||=n||(s?1:0)})}
