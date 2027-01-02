// Source-level comparison of actual handler sections against v3.3.0.
// SULTAN_344_RELEASE=/path/to/old/source node --test test/frame-start-model-344.js
// Also runs current handler expectations with no extra source checkout.
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),os=require('node:os');
const root=path.join(__dirname,'..'),old=process.env.SULTAN_344_RELEASE;
const source=(dir,name)=>fs.readFileSync(path.join(dir,name),'utf8');
function make(dir,legacy,mode,fp,allowed=true){
 const s=source(dir,'ad-blocking.js'),part=(a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
 const disguise=part(legacy?"ipcMain.on('sultan:fp'":'function disguiseFor','function isThirdParty');
 const scripts=part('const readable =','/* ---------- whole ad pages');
 const callbacks=new Map(),paused=mode==='paused'?['localhost']:[];
 const ctx={tabSleep:{sessionOf(){}},settings:{adblock:mode!=='off',fingerprintGuard:fp},fpSecret:Buffer.alloc(32,44),isPage:()=>allowed,spaces:{idOf:ses=>ses.space},siteOf:u=>new URL(u).hostname,blockingPausedFor:d=>paused.includes(new URL(d.url).hostname),blocker:{getCosmeticsFilters:({hostname})=>({scripts:['window.fixture='+JSON.stringify(hostname)]})}};
 vm.runInNewContext(disguise+'\n'+scripts,{ctx,crypto,os,vm,URL,ipcMain:{on:(n,f)=>callbacks.set(n,f)}});
 return (url,top,space)=>{
  const e={sender:{session:{space},getURL:()=>top},senderFrame:{top:{url:top}}};
  if(legacy){callbacks.get('sultan:fp')(e);const fp=e.returnValue;callbacks.get('sultan:scriptlets')(e,url);return JSON.parse(JSON.stringify({fp,code:e.returnValue}));}
  callbacks.get('sultan:begin')(e,url);return JSON.parse(JSON.stringify(e.returnValue));
 };
}
const top='http://localhost:3000/page',cases=[top,'http://localhost:3000/same','http://127.0.0.1:3000/cross','http://localhost:3000/later','about:srcdoc','blob:http://localhost:3000/fixture','about:blank'];
for(const mode of ['on','off','paused'])for(const fp of [true,false])test(mode+' fingerprint '+fp,()=>{
 const current=make(root,false,mode,fp),legacy=old&&make(old,true,mode,fp);
 for(const space of [0,1])for(const url of cases){
  // about:blank normally inherits from parent rather than asking either backend. The backend still safely returns no script.
  const got=current(url,top,space);
  assert.equal(!!got.fp,fp&&mode!=='paused');assert.equal(!!got.code,/^http/.test(url)&&mode!=='off'&&!(mode==='paused'&&url.includes('localhost')));
  if(got.fp)assert.deepEqual(got.fp,current(top,top,space).fp);
  if(legacy)assert.deepEqual(got,legacy(url,top,space),url+' tag parity');
 }
 if(fp&&mode!=='paused')assert.notEqual(current(top,top,0).fp.seed,current(top,top,1).fp.seed);
 assert.deepEqual(make(root,false,mode,fp,false)(top,top,0),{});
});
test('candidate preload asks once for supported document URLs',()=>{
 const s=source(root,'guest-preload.js'),fragment=s.slice(s.indexOf('let begin = {}'),s.indexOf('(function sultanFingerprint'));
 for(const url of cases){const calls=[];const location=new URL(url);vm.runInNewContext(fragment,{location,ipcRenderer:{sendSync:(...args)=>{calls.push(args);return {}}}});assert.equal(calls.length,url==='about:blank'?0:1);if(calls.length)assert.deepEqual(calls[0],['sultan:begin',url]);}
});
test('relocated video helper bodies preserve original behavior and top-frame guard',()=>{
 const candidate=source(root,'page-extras-preload.js'),start='/* ---------- remember speed and volume per site ---------- */',end='/* ---------- Sultan\'s own pages';
 const moved=candidate.slice(candidate.indexOf(start)).trim();
 assert(moved.includes('window.top === window'));assert(moved.includes("sendToHost('video-pref'"));assert(moved.includes("sendToHost('private-pos'"));
 if(old){const previous=source(old,'guest-preload.js');assert.equal(previous.slice(previous.indexOf(start),previous.indexOf(end)).trim().replaceAll('isTop()','window.top === window'),moved);}
});
