// JOBS-335 #2: 12 local pages. No real sites, network lists or production changes.
// node test/ad-holes-335.js --fixtures-only
// MODE=baseline|candidate PART=1..6 node test/ad-holes-335.js
// Each native part opens two pages (one ad, one loading content) in a disposable profile.
'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cases = [
  ['minimum','ad',250,'min-height:250px','article-top','Advertisement'],
  ['reserved','ad',300,'height:300px','leaderboard','Anzeige'],
  ['sticky','ad',600,'height:600px;position:sticky;top:8px','sidebar-rail','Advertisement'],
  ['grid','ad',320,'min-height:320px','grid-promo','Advertisement'],
  ['placeholder-en','ad',400,'min-height:400px','article-middle','Advertisement'],
  ['placeholder-de','ad',250,'min-height:250px','article-bottom','Anzeige'],
  ['picture','content',250,'min-height:250px','article-top','Picture loading'],
  ['map','content',300,'height:300px','leaderboard','Map loading'],
  ['video','content',600,'height:600px;position:sticky;top:8px','sidebar-rail','Video loading'],
  ['comments','content',320,'min-height:320px','grid-promo','Comments loading'],
  ['story','content',400,'min-height:400px','article-middle','Advertisement: the local newspaper business'],
  ['chart','content',250,'min-height:250px','article-bottom','Anzeige: reading the energy meter'],
].map(([name,kind,height,css,placement,label])=>({name,kind,height,css,placement,label}));
const isAd=c=>c.kind==='ad';
const slot=c=>'publisher-'+c.placement;
const wrapperSelector=c=>'#'+slot(c)+'[data-ad-unit="'+c.placement+'"]';
const baseline='! synthetic publisher child rule\nlocalhost##.local-ad-creative\n';
const candidate=baseline+'! synthetic publisher-specific outer slots\n'+cases.filter(isAd).map(c=>'localhost##'+wrapperSelector(c)).join('\n')+'\n';
const content={
 picture:'<img id="loaded-content" width="220" height="120" alt="Local landscape illustration" src="/picture.svg">',
 map:'<iframe id="loaded-content" title="Local street map" src="/map-frame" width="220" height="120"></iframe>',
 video:'<video id="loaded-content" width="220" height="120" controls muted playsinline></video>',
 comments:'<section id="loaded-content"><h2>Reader comments</h2><p>Thank you for the article.</p><textarea aria-label="Write a comment"></textarea></section>',
 story:'<article id="loaded-content"><h2>How advertisements finance local news</h2><p>Original example story.</p></article>',
 chart:'<figure id="loaded-content"><meter min="0" max="100" value="65">65%</meter><figcaption>Energy meter: 65%</figcaption></figure>',
};
function html(c){
 const ad=isAd(c);
 // Both groups share IDs/placement names, heights and layout patterns, deliberately.
 // Only publisher-confirmed ad wrappers have the exact ad-unit attribute.
 const box='<section id="'+slot(c)+'" '+(ad?'data-ad-unit="'+c.placement+'"':'aria-busy="true"')+' style="'+c.css+'"><p>'+c.label+'</p>'+
 (ad?'<div class="local-ad-creative">Synthetic creative</div>':'<div id="loading">Please wait</div>')+'</section>';
 const grid=c.name==='grid'||c.name==='comments';
 return '<!doctype html><meta charset="utf-8"><title>'+c.name+'</title><style>body{margin:8px;font:16px sans-serif}.layout{display:'+(grid?'grid':'block')+';grid-template-columns:1fr;gap:0}section{box-sizing:border-box;overflow-wrap:anywhere}p{margin:0}#next{padding:10px}</style>'+
 '<main><h1>Local newspaper article</h1><p>Content before the slot.</p><button id="load">Finish loading</button><div class="layout">'+box+
 '<article id="next"><h2>Next story</h2><button id="action">Read next</button></article></div></main><script>'+
 'document.getElementById("action").onclick=()=>document.body.dataset.clicked="yes";'+
 (ad?'':'document.getElementById("load").onclick=()=>setTimeout(()=>{const box=document.getElementById('+JSON.stringify(slot(c))+');box.querySelector("#loading").outerHTML='+JSON.stringify(content[c.name])+';box.setAttribute("aria-busy","false");'+
 (c.name==='video'?'const canvas=document.createElement("canvas");canvas.width=220;canvas.height=120;const g=canvas.getContext("2d");g.fillStyle="green";g.fillRect(0,0,220,120);document.getElementById("loaded-content").srcObject=canvas.captureStream(10);':'')+
 '},100);')+'</script>';
}
function serve(q,r){
 const p=new URL(q.url,'http://localhost').pathname;
 if(p==='/baseline'||p==='/candidate'){r.setHeader('content-type','text/plain');return r.end(p==='/baseline'?baseline:candidate)}
 if(p==='/picture.svg'){r.setHeader('content-type','image/svg+xml');return r.end('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="120"><rect width="220" height="120" fill="#2879a5"/><path d="M0 120 90 30 180 120Z" fill="#519a46"/></svg>')}
 if(p==='/map-frame'){r.setHeader('content-type','text/html');return r.end('<!doctype html><title>Local map</title><p>Main Street</p><p>Market Square</p>')}
 const c=cases.find(c=>p==='/'+c.name);
 if(!c){r.writeHead(404);return r.end('not found')}
 r.setHeader('content-type','text/html');r.end(html(c));
}
async function run(){
 const srv=http.createServer(serve);
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)});
 const home='http://localhost:'+srv.address().port;
 let root,s;
 try {
   // HTTP + fixture shape checks, independent of Electron/Ghostery availability.
   assert.equal(cases.length,12);assert.equal(cases.filter(isAd).length,6);
   for(const c of cases){
     const r=await fetch(home+'/'+c.name);assert.equal(r.status,200);
     const body=await r.text();assert.equal(body,html(c));
     assert.equal(body.includes('data-ad-unit="'+c.placement+'"'),isAd(c));
     assert.equal(body.includes('class="local-ad-creative"'),isAd(c));
     assert.equal(body.includes('aria-busy="true"'),!isAd(c));
     assert.equal(body.includes('id="loading"'),!isAd(c));
   }
   for(const url of ['/baseline','/candidate','/map-frame','/picture.svg']) assert.equal((await fetch(home+url)).status,200);
   assert.equal(candidate.split('\n').filter(l=>l.startsWith('localhost##')).length,7);
   console.log('12/12 HTTP fixture shapes + four supporting routes PASS; 6 candidate wrapper rules');
   if(process.argv.includes('--fixtures-only'))return;
   const mode=process.env.MODE||'candidate',part=Number(process.env.PART||1);
   assert(['baseline','candidate'].includes(mode));assert(Number.isInteger(part)&&part>=1&&part<=6);
   root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-holes-335-'));
   const resources=path.join(root,'resources.json');
   fs.writeFileSync(resources,JSON.stringify({scriptlets:[],redirects:[]}));
   const {start,sleep}=require('./app');
   s=await start(path.join(root,'data'),{env:{SULTAN_FILTER_LISTS:home+'/'+mode,SULTAN_RESOURCES:resources}});
   const m=await s.unlock('local-holes-335!',true);
   const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code,true),code);
   const wait=async(fn,label,max=6000)=>{const end=Date.now()+max;while(Date.now()<end){if(await Promise.resolve().then(fn).catch(()=>false))return;await sleep(100)}throw new Error('timeout '+label)};
   await wait(()=>fs.readdirSync(path.join(root,'data')).some(x=>/^adblock-engine.*\.bin$/.test(x)),'filter engine',15000);
   const click=async id=>{const r=await guest('document.getElementById('+JSON.stringify(id)+').getBoundingClientRect().toJSON()');assert(r.width>0&&r.height>0,id);const origin=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});await m.mouse.click(origin[0]+r.x+r.width/2,origin[1]+r.y+r.height/2)};
   for(const c of [cases[part-1],cases[part+5]]){
     const url=home+'/'+c.name;
     await m.evaluate(url=>{for(const t of [...tabs])if(tabs.length>1)closeTab(t.id);newTab(url)},url);
     await wait(()=>guest('document.readyState==="complete"&&document.title==='+JSON.stringify(c.name)),'loaded');await sleep(1200);
     const geo=()=>guest('(()=>{const e=document.getElementById('+JSON.stringify(slot(c))+');const r=e.getBoundingClientRect();return {height:r.height,display:getComputedStyle(e).display,next:document.getElementById("next").getBoundingClientRect().top,creative:document.querySelector(".local-ad-creative")?getComputedStyle(document.querySelector(".local-ad-creative")).display:null,afterLoad:!!document.getElementById("loaded-content")}})()');
     const before=await geo();
     if(isAd(c)){
       assert.equal(before.creative,'none','actual cosmetic rule did not run');
       if(mode==='candidate'){assert.equal(before.display,'none');assert.equal(before.height,0);}
       else assert(before.height>=c.height,'baseline hole not present');
     } else {
       assert(before.height>=c.height&&before.display!=='none'&&!before.afterLoad);
       await click('load');await wait(()=>guest('!!document.getElementById("loaded-content")'),'content loaded');
       const after=await geo();assert(after.height>=c.height&&after.display!=='none'&&after.afterLoad);
       assert(await guest('document.getElementById("loaded-content").getBoundingClientRect().height>0'));
     }
     await guest('document.getElementById("action").scrollIntoView({block:"center"})');
     await click('action');await wait(()=>guest('document.body.dataset.clicked==="yes"'),'next story action');
     console.log(JSON.stringify({mode,part,case:c.name,...before}));
   }
   assert.deepEqual(s.errors,[]);
 }finally{
   try{if(s)await s.kill()}finally{if(root)fs.rmSync(root,{recursive:true,force:true});await new Promise(ok=>srv.close(ok))}
 }
}
const watchdog=setTimeout(()=>{console.error('ad-hole part exceeded 57s');process.exit(1)},57000);
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>clearTimeout(watchdog));
