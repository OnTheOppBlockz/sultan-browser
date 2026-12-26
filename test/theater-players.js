'use strict';
// Node model: node test/theater-players.js. Native: add --native on an installed checkout.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'ui-video-tools.js'),'utf8').replace(/\r\n/g,'\n');
const code=vm.runInNewContext(source.slice(0,source.indexOf('async function runInVideoFrame'))+source.slice(source.indexOf('const THEATER_JS'),source.indexOf('// the theater button'))+'\nTHEATER_JS()');
const video=(id='v',style='width:640px;height:360px')=>'<video id="'+id+'" style="'+style+'"></video>';
const pages={
 plain:video(),frame:'<iframe style="width:640px;height:360px" src="/plain"></iframe>',
 nested:'<iframe style="width:700px;height:405px" src="/frame"></iframe>',
 component:'<div id="host"></div><script>host.attachShadow({mode:"open"}).innerHTML='+JSON.stringify(video())+'</script>',
 two:video('small','width:160px;height:90px')+video('v'),
 live:video()+'<script>Object.defineProperty(v,"duration",{value:Infinity})</script>',
 vertical:video('v','width:300px;height:530px'),
 replacing:video()+'<script>window.replacePlayer=()=>{const n=document.createElement("video");n.id="v";n.setAttribute("style","width:640px;height:360px");v.replaceWith(n)}</script>',
 custom:'<div style="width:640px;height:390px">'+video()+'<button>Play</button></div>',
 late:'<div id="mount"></div><script>setTimeout(()=>mount.innerHTML='+JSON.stringify(video())+',200)</script>'
};
function model(){
 const ev=new Map(),observers=new Set();
 class Item {
  constructor(tag,w=640,h=360){this.tagName=tag.toUpperCase();this.width=w;this.height=h;this.clientWidth=w;this.clientHeight=h;this.nodeType=1;this.children=[];this.attrs=new Map();this.classes=new Set();this.classList={add:(...n)=>n.forEach(x=>this.classes.add(x)),remove:(...n)=>n.forEach(x=>this.classes.delete(x))};this.style={setProperty:()=>{}};this.paused=true;this.ended=false;this.readyState=1;this.controls=false;}
  get isConnected(){return this===doc || !!this.parentElement?.isConnected}
  getBoundingClientRect(){return {width:this.width,height:this.height}}
  getRootNode(){return doc}
  appendChild(n){n.parentElement=this;this.children.push(n);return n}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null}
  getAttribute(k){return this.attrs.get(k)??null} setAttribute(k,v){this.attrs.set(k,v)} removeAttribute(k){this.attrs.delete(k)}
  contains(n){return this===n||this.children.some(c=>c.contains(n))}
  querySelectorAll(sel){const all=this.children.flatMap(n=>[n,...n.querySelectorAll('*')]);if(sel==='*')return all;if(sel==='video')return all.filter(n=>n.tagName==='VIDEO');if(sel==='iframe')return all.filter(n=>n.tagName==='IFRAME');if(sel==='video.__sultan_tv')return all.filter(n=>n.tagName==='VIDEO'&&n.classes.has('__sultan_tv'));return all.filter(n=>n.classes.has('__sultan_t')||n.classes.has('__sultan_ta'))}
 }
 const doc=new Item('document',1280,720);doc.documentElement=doc.appendChild(new Item('html',1280,720));doc.body=doc.documentElement.appendChild(new Item('body',1280,720));doc.adoptedStyleSheets=[];doc.createElement=t=>new Item(t);doc.getElementById=id=>doc.querySelectorAll('*').find(n=>n.id===id);
 class Observer{constructor(fn){this.fn=fn}observe(){observers.add(this)}disconnect(){observers.delete(this)}}
 const win={},ctx={document:doc,window:win,CSSStyleSheet:class{replaceSync(){}},getComputedStyle:()=>({visibility:'visible'}),MutationObserver:Observer,addEventListener:(k,fn)=>ev.set(k,fn),removeEventListener:(k,fn)=>{if(ev.get(k)===fn)ev.delete(k)}};
 const a=doc.body.appendChild(new Item('video'));
 return {doc,win,ev,observers,a,Item,run:()=>vm.runInNewContext(code,ctx),mutate:()=>[...observers].forEach(o=>o.fn([]))};
}
function checks(){
 assert.equal(Object.keys(pages).length,10);
 const m=model();let failures=0;
 const check=(name,fn)=>{try{fn();console.log('PASS '+name)}catch(e){failures++;console.log('FAIL '+name+': '+e.message)}};
 check('enter adds one theater marker',()=>{assert.match(m.run(),/mode on/);assert(m.doc.getElementById('__sultan_theater'));assert(m.a.classes.has('__sultan_t'))});
 let signals=0;m.win.__sultanTheaterOff=()=>signals++;
 const b=new m.Item('video');m.a.remove();m.doc.body.appendChild(b);m.mutate();
 check('new element takes over without leaving theater',()=>{assert(b.classes.has('__sultan_t'));assert(m.doc.getElementById('__sultan_theater'));assert.equal(signals,0)});
 check('detached previous element restored',()=>{assert.equal(m.a.classes.size,0);assert.equal(m.a.controls,false)});
 check('one active observer and one escape handler',()=>{assert.equal(m.observers.size,1);assert.equal(m.ev.size,1)});
 m.ev.get('keydown')({key:'Escape',stopPropagation(){}});
 check('escape clears markers, sheets, controls and observer',()=>{assert.equal(m.doc.getElementById('__sultan_theater'),undefined);assert.equal(m.doc.adoptedStyleSheets.length,0);assert.equal(b.classes.size,0);assert.equal(b.controls,false);assert.equal(m.observers.size,0);assert.equal(m.ev.size,0);assert.equal(signals,1)});
 check('enter/exit again',()=>{assert.match(m.run(),/mode on/);assert.match(m.run(),/mode off/);assert.equal(m.doc.adoptedStyleSheets.length,0);assert.equal(m.observers.size,0)});
 console.log('10 local page definitions; '+(6-failures)+'/6 source-model checks. Native results not implied.');
 return failures;
}
async function native(){
 const http=require('node:http'),os=require('node:os');const {start,sleep,step,done}=require('./app');
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-theater-'));
 const server=http.createServer((req,res)=>{res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset=utf-8><title>Player fixture</title><style>body{margin:0}video,iframe{display:block;background:gray}</style>'+(pages[req.url.slice(1)]||''))});
 let s;
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'localhost',resolve)});
  s=await start(profile);const m=await s.unlock('local-theater-test-123',true);
  const guest=js=>m.evaluate(js=>current().view.executeJavaScript(js),js);
  const scan='(()=>{const walk=d=>{let out=[{marker:!!d.getElementById("__sultan_theater"),target:[...d.querySelectorAll(".__sultan_t")].map(e=>e.id||e.tagName)}];for(const f of d.querySelectorAll("iframe"))try{out.push(...walk(f.contentDocument))}catch{}return out};return walk(document)})()';
  for(const name of Object.keys(pages)){
   await step(name+' / enter and leave',async()=>{
    await m.evaluate(u=>{newTab(u)},'http://localhost:'+server.address().port+'/'+name);await sleep(1600);
    await m.evaluate(()=>toggleTheater());await sleep(500);
    let st=await guest(scan);
    if(!st.some(x=>x.marker)||((name==='frame'||name==='nested')&&!st.slice(1).some(x=>x.marker)))return 'missing theater marker';
    if(name==='two'&&!st[0].target.includes('v'))return 'wrong player';
    if(name==='replacing'){await guest('replacePlayer()');await sleep(500);st=await guest(scan);if(!st[0].target.includes('v'))return 'replacement not expanded'}
    await guest('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');await sleep(500);
    if((await guest(scan)).some(x=>x.marker))return 'marker left after Escape';
    return true;
   });
  }
 }finally{if(s)await s.kill();server.closeAllConnections();server.close();fs.rmSync(profile,{recursive:true,force:true})}
 done();
}
const failed=checks();if(process.argv.includes('--native'))native().catch(e=>{console.error(e.message);process.exitCode=1});else if(failed)process.exitCode=1;
