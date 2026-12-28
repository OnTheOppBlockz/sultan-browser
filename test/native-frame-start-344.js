// PART=1..6 node test/native-frame-start-344.js (one settings combination per process).
// SULTAN_344_RELEASE=/absolute/v3.3.0 source folder runs the identical case on that edition.
// Compare normalized JSON result across editions; raw randomized canvas values are not compared.
// --fixtures-only validates HTTP and page scripts without Electron. No public-site visits.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {spawn,spawnSync}=require('node:child_process');
const modes=['on','off','paused'].flatMap(ad=>[true,false].map(fp=>({ad,fp})));
const names=['top','same','cross','later','srcdoc','blob','empty'];
const readout=`function readout(w){const c=w.document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');x.fillStyle='#2671b2';x.fillRect(0,0,64,64);const pixels=Array.from(x.getImageData(0,0,64,64).data);let h=2166136261;for(const b of pixels)h=Math.imul(h^b,16777619)>>>0;return {canvas:h,cores:w.navigator.hardwareConcurrency,mem:w.navigator.deviceMemory??null,mark:w.__fixture344||'',count:w.__fixture344Count||0}};`;
const frame=(name)=>'<!doctype html><meta charset=utf-8><title>Frame '+name+'</title><script>'+readout+';const value={id:'+JSON.stringify(name)+',...readout(window)};window.frame344=value;if(parent!==window)parent.postMessage({fixture344:value},"*");if(opener)opener.postMessage({fixture344:value},"*");</script>';
const library={scriptlets:['a','b'].map(n=>({name:'fixture-'+n+'.js',aliases:[],body:'function fixture'+n.toUpperCase()+'(){window.__fixture344='+JSON.stringify(n)+';window.__fixture344Count=(window.__fixture344Count||0)+1}',dependencies:[],requiresTrust:false})),redirects:[]};
async function site(){
 let port;
 const srv=http.createServer((q,r)=>{
   const p=new URL(q.url,'http://127.0.0.1').pathname;
   if(p==='/list'){r.setHeader('content-type','text/plain');return r.end('! local only\nlocalhost##+js(fixture-a)\n127.0.0.1##+js(fixture-b)\n');}
   r.setHeader('content-type','text/html');
   if(p!=='/page')return r.end(frame(p.slice(1)));
   const same='http://localhost:'+port,cross='http://127.0.0.1:'+port;
   const code=readout+`;window.results344={top:{id:'top',...readout(window)}};window.addEventListener('message',e=>{if(e.data?.fixture344)results344[e.data.fixture344.id]=e.data.fixture344});
   function add(id,src,doc){const f=document.createElement('iframe');f.id=id;if(doc)f.srcdoc=doc;else if(src)f.src=src;document.body.appendChild(f);return f}
   add('same',${JSON.stringify(same+'/same')});add('cross',${JSON.stringify(cross+'/cross')});add('srcdoc',null,${JSON.stringify(frame('srcdoc'))});
   add('blob',URL.createObjectURL(new Blob([${JSON.stringify(frame('blob'))}],{type:'text/html'})));
   const empty=add('empty');results344.empty={id:'empty',...readout(empty.contentWindow)};
   setTimeout(()=>add('later',${JSON.stringify(same+'/later')}),300);`;
   // Split embedded closing script tags only inside quoted JS strings (not the outer closing tag).
   r.end('<!doctype html><meta charset=utf-8><title>Frame matrix</title><button id="popup" onclick="window.open(\'/popup\',\'fixture344\',\'width=400,height=380\')">Open window</button><script>'+code.replace(/<\/script/gi,'<\\/script')+'</script>');
 });
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)});port=srv.address().port;
 return {base:'http://localhost:'+port,other:'http://127.0.0.1:'+port,close(){srv.closeAllConnections();srv.close()}};
}
async function selfcheck(){
 const f=await site();try{
  assert.equal(modes.length,6);assert.equal(names.length,7);
  const html=await(await fetch(f.base+'/page')).text();assert(html.includes('results344'));
  for(const p of ['same','cross','later','popup']){const doc=await(await fetch(f.base+'/'+p)).text();assert(doc.includes('frame344'));new vm.Script(doc.match(/<script>([\s\S]*)<\/script>/)[1]);}
  new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
  assert.match(await(await fetch(f.base+'/list')).text(),/127\.0\.0\.1##\+js\(fixture-b\)/);
  assert.equal(library.scriptlets.length,2);console.log('PASS six settings combinations, seven frame shapes, popup and local script/library syntax; native not run');
 }finally{f.close()}
}
async function native(){
 if(process.platform==='linux'&&process.getuid?.()===0)delete process.env.TEST_SANDBOX;
 const part=Number(process.env.PART),mode=modes[part-1];assert(mode,'PART=1..6');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-frame344-')),f=await site();
 const {start,sleep}=require('./app');let s;
 const lib=path.join(root,'resources.json');fs.writeFileSync(lib,JSON.stringify(library));
 try{
  const program=process.env.SULTAN_344_RELEASE;
  if(program)assert.equal(JSON.parse(fs.readFileSync(path.join(program,'package.json'))).version,'3.3.0');
  s=await start(path.join(root,'profile'),{...(program?{program}:{}),env:{SULTAN_FILTER_LISTS:f.base+'/list',SULTAN_RESOURCES:lib}});
  const m=await s.unlock('local-frame-test-344!',true);
  const guest=js=>m.evaluate(js=>current().view.executeJavaScript(js),js);
  const wait=async(fn,ms=8000)=>{for(const end=Date.now()+ms;Date.now()<end;){const v=await fn().catch(()=>null);if(v)return v;await sleep(100)}throw Error('fixture timed out')};
  // Positive injection control before testing off/paused; no false pass from an unready library.
  await m.evaluate(()=>saveSetting({adblock:true,fingerprintGuard:false}));
  let ready=false;
  for(let i=0;i<8&&!ready;i++){await m.evaluate(u=>{const t=newTab(u);for(const x of [...tabs])if(t.id!==x.id)closeTab(x.id);},f.base+'/same');await sleep(900);ready=!!(await guest('window.frame344?.mark==="a"').catch(()=>false));}
  assert(ready,'fixture scriptlet must run before settings matrix');
  await m.evaluate(async ({mode})=>{await saveSetting({adblock:mode.ad!=='off',fingerprintGuard:mode.fp});if(mode.ad==='paused'){await window.sultan.adblockSite('localhost',true);if(!await window.sultan.adblockSiteGet('localhost'))throw Error('site pause absent')}},{mode});
  const collect=async(ws)=>{await m.evaluate(({url,ws})=>{const t=newTab(url,{ws});for(const x of [...tabs])if(x.id!==t.id)closeTab(x.id);activate(t.id)}, {url:f.base+'/page',ws});
   const r=await wait(async()=>{const r=await guest('window.results344');return r&&names.every(n=>r[n])?r:null});
   const summary={};
   for(const n of names){const v=r[n];const marker=['top','same','later'].includes(n)?(mode.ad==='on'?'a':''):n==='cross'?(mode.ad==='off'?'':'b'):'';
    assert.equal(v.mark,marker,n+' document-start marker');assert.equal(v.count,marker?1:0,n+' marker count');assert.equal(v.canvas,r.top.canvas,n+' same surrounding-page canvas');assert.equal(v.cores,r.top.cores,n+' same surrounding-page cores');assert.equal(v.mem,r.top.mem,n+' same surrounding-page memory');summary[n]={mark:v.mark,count:v.count,canvasMatches:true,coresMatch:true,memoryMatches:true};}
   // Compare on/off/paused with a native unprotected control later in the same workspace.
   return {summary,top:r.top};
  };
  const shared=await collect(0);
  // A real user click after document settles opens the same-site popup; do not programmatically bypass popup policy.
  await sleep(900);const xy=await m.evaluate(async()=>{const box=current().view.getBoundingClientRect(),b=await current().view.executeJavaScript('document.querySelector("#popup").getBoundingClientRect().toJSON()');return[box.x+b.x+b.width/2,box.y+b.y+b.height/2]});await m.mouse.click(...xy);
  const popup=await wait(async()=>{const p=(await s.browser.pages()).find(x=>x.url()===f.base+'/popup');if(p)return p.evaluate(()=>window.frame344);return m.evaluate(()=>{const t=tabs.find(x=>tabUrl(x).endsWith('/popup'));return t&&t.view.executeJavaScript('window.frame344')})});
  assert.equal(popup.mark,mode.ad==='on'?'a':'');assert.equal(popup.count,popup.mark?1:0);assert.equal(popup.canvas,shared.top.canvas);
  await m.evaluate(async()=>{addWorkspace('Separate');await setOwnSignIns(1,true);switchWorkspace(1)});await sleep(900);
  const isolated=await collect(1);
  // Fingerprinting on and not paused: independent sign-in spaces must have different canvas noise.
  if(mode.fp&&mode.ad!=='paused')assert.notEqual(isolated.top.canvas,shared.top.canvas,'separate space must have a different disguise');
  else assert.equal(isolated.top.canvas,shared.top.canvas,'unmodified canvas in both spaces');
  const before=isolated.top;
  await m.evaluate(()=>saveSetting({fingerprintGuard:false}));const control=await collect(1);
  assert.equal(before.canvas===control.top.canvas,!(mode.fp&&mode.ad!=='paused'),'native fingerprint on/off control');
  assert.equal(s.errors.length,0,JSON.stringify(s.errors));
  console.log(JSON.stringify({part,edition:program?'3.3.0':'candidate',mode,shared:shared.summary,isolated:isolated.summary,popup:{mark:popup.mark,count:popup.count,canvasMatches:true},controlChanged:before.canvas!==control.top.canvas}));
 }finally{if(s)await s.kill().catch(()=>{});f.close();fs.rmSync(root,{recursive:true,force:true})}
}
if(process.argv.includes('--fixtures-only'))selfcheck().catch(e=>{console.error(e.stack);process.exitCode=1});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e.stack);process.exitCode=1});
else{assert(modes[Number(process.env.PART)-1],'PART=1..6');const c=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:process.env,detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL 57-second deadline');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(c.pid),'/T','/F']);else try{process.kill(-c.pid,'SIGKILL')}catch{};process.exitCode=1},57000);c.on('exit',(n,s)=>{clearTimeout(timer);process.exitCode||=n||(s?1:0)});}
