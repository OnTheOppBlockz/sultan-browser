// NOT RUN in actual Chromium/Electron: runtime binary and puppeteer-core unavailable.
'use strict';
// In a full draft checkout, copy into test/. PART=1..32
// CHROMIUM=/path/to/chrome node test/native-list-light-352.js. Synthetic local data.
// Lists: 500 rows, hover layer count, frame timings and pointer-invariant geometry.
const {spawn,spawnSync}=require('node:child_process');
if(!process.argv.includes('--child')){
 const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',detached:process.platform!=='win32'});
 const timer=setTimeout(()=>{if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{};process.exitCode=1;},57000);
 child.on('exit',(c,s)=>{clearTimeout(timer);process.exitCode||=c||(s?1:0)});child.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1});return;
}
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{pathToFileURL}=require('node:url'),pp=require('puppeteer-core');
const root=path.resolve(__dirname,'..'),base=pathToFileURL(root+'/').href;
const names=['Trace','Crimson','Magenta','Azure','Cyan','Toxic','Amber','Ice'],looks=['trace','trace light','dark','light'];
const part=Number(process.env.PART||1);assert(part>=1&&part<=32);assert(process.env.CHROMIUM);
const look=looks[Math.floor((part-1)/8)],accent=names[(part-1)%8],mode='lists';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-style-352-')),file=path.join(temp,'fixture.html');
const links=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/href="([^"]+\.css)"/g)].map(m=>'<link rel="stylesheet" href="'+base+m[1]+'">').join('');
const rows=Array.from({length:500},(_,i)=>'<div class="fav"><button class="open"><span class="txt">Fixture '+i+'</span></button></div>').join('');
const matrix='<div id="drawer-body" style="height:360px;overflow:auto">'+rows+'</div><div id="modal-body"><div class="login-row">Login fixture</div><div class="wn-card">Notes</div><div class="tour-card">Tour</div><div class="settings-results"><div class="row"><button>Setting</button></div></div></div><div id="quick-body"><button class="swatch sel">Accent</button><button class="wp">Wallpaper</button><button class="shader">Shade</button></div><div id="command-results"><div role="option">Palette</div></div><div class="gxmenu" style="position:static"><button class="gm-item">Menu</button></div>';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let b;
 try{
  b=await pp.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox','--disable-background-networking','--disable-sync','--no-default-browser-check','--no-first-run']});
  const p=await b.newPage();await p.setViewport({width:800,height:720});await p.setRequestInterception(true);
  p.on('request',r=>/^(file:|data:|about:)/.test(r.url())?r.continue():r.abort());
  if(mode==='lists'){
   fs.writeFileSync(file,'<!doctype html><html data-shell-theme="'+look+'" data-motion="full"><head>'+links+'</head><body style="display:block;overflow:auto">'+matrix+'<script src="'+base+'theme.js"></script></body></html>');
   await p.goto(pathToFileURL(file).href);
   await p.evaluate(n=>window.SultanTheme.apply(window.SultanTheme.ACCENTS.find(a=>a.name===n)),accent);await sleep(900);
   const target=await p.$('#drawer-body .fav');const before=await target.boundingBox();assert(before);
   await p.mouse.move(before.x+20,before.y+before.height/2);
   const res=await p.evaluate(()=>{
    const r=[...document.querySelectorAll('#drawer-body .fav')];return {count:r.length,layers:r.filter(e=>getComputedStyle(e,'::after').content!=='none').length,hit:getComputedStyle(r[0],'::after').pointerEvents,rect:r[0].getBoundingClientRect().toJSON()};
   });
   assert.equal(res.count,500);assert.equal(res.layers,1);assert.equal(res.hit,'none');
   for(const k of ['x','y','width','height'])assert(Math.abs(res.rect[k]-before[k])<1,k);
   const times=await p.evaluate(()=>new Promise(resolve=>{let last=performance.now(),a=[];const step=t=>{a.push(t-last);last=t;a.length<30?requestAnimationFrame(step):resolve(a)};requestAnimationFrame(step)}));
   await p.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
   assert(!await target.evaluate(e=>getComputedStyle(e,'::after').backgroundImage.includes('radial-gradient')));
   console.log(JSON.stringify({look,accent,...res,frameMs:times})); // observations, not a universal FPS guarantee

  }
 }finally{if(b)await b.close();fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
