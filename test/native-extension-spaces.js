'use strict';
// Run with node test/native-extension-spaces.js, using Sultan's Electron.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {start, sleep} = require('./app');
const dir = '123456789abc';
(async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-ext-spaces-'));
  const server = http.createServer((q,r) => {
    const u = new URL(q.url, 'http://localhost');
    if(u.pathname==='/login') r.setHeader('Set-Cookie','account='+u.searchParams.get('as')+'; Path=/');
    r.setHeader('Content-Type','text/html');
    r.end('<title>Fixture '+u.pathname+'</title><p>Local page</p>');
  });
  let app;
  const timer = setTimeout(() => { console.error('FAIL 58-second deadline'); app?.app.kill('SIGKILL'); process.exit(1); },58000);
  try {
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const base='http://127.0.0.1:'+server.address().port;
    const home=path.join(ud,'extensions'), root=path.join(home,dir);
    fs.mkdirSync(root,{recursive:true});
    fs.writeFileSync(path.join(ud,'settings.json'),JSON.stringify({extensions:true,idleMinutes:0,httpsOnly:false}));
    fs.writeFileSync(path.join(home,'list.json'),JSON.stringify({[dir]:{on:true}}));
    fs.writeFileSync(path.join(root,'manifest.json'),JSON.stringify({manifest_version:3,name:'Space fixture',version:'1.0',permissions:['tabs','webNavigation'],host_permissions:['<all_urls>'],options_page:'options.html'}));
    fs.writeFileSync(path.join(root,'options.html'),'<!doctype html><title>Space fixture</title><script src="options.js"></script>');
    fs.writeFileSync(path.join(root,'options.js'),`globalThis.events=[];
      for (const [area,names] of [[chrome.tabs,['onCreated','onUpdated','onActivated','onRemoved']],[chrome.webNavigation,['onBeforeNavigate','onCommitted','onCompleted']]])
        for (const name of names) area[name].addListener((...args)=>events.push([name,args]));
      globalThis.ready=true;`);
    if(process.platform==='linux' && process.getuid?.()===0) delete process.env.TEST_SANDBOX;
    app=await start(ud);
    const m=await app.unlock('extension-space-local!',true);
    await m.evaluate(async d=>{const list=await window.sultan.extList(); if(!list.some(x=>x.on&&x.dir===d))throw Error('Fixture not loaded'); await window.sultan.extSet(d,'options');},dir);
    const ext=await app.find('options.html',20);
    await ext.waitForFunction(()=>globalThis.ready,{timeout:5000});
    const open=async(url,ws)=>m.evaluate(({url,ws})=>{newTab(url,{ws});},{url,ws});
    const guest=async(url)=>m.evaluate(url=>{const t=tabs.find(t=>tabUrl(t)===url);return t&&{id:guestId(t),ws:t.ws,space:t.space};},url);
    await open(base+'/login?as=main',0); await sleep(900);
    await m.evaluate(async()=>{addWorkspace('Separate'); await setOwnSignIns(1,true); addWorkspace('Ordinary');});
    await sleep(400);
    await ext.evaluate(()=>events.length=0);
    await open(base+'/login?as=separate',1); await sleep(950);
    const privateTab=await guest(base+'/login?as=separate'); assert(privateTab?.id && privateTab.space===1);
    await m.evaluate(()=>current().view.executeJavaScript("document.title='Private title'; location.hash='private'")); await sleep(900);
    const privateEvents=await ext.evaluate(()=>events);
    // anywhere in what an extension hears, however deep
    const leaks=list=>{const x=JSON.stringify(list);return x.includes('Private title')||x.includes('as=separate')||x.includes('#private')||new RegExp('(?:Id|"id"|[\\[,:])"?:?'+privateTab.id+'(?=[,}\\]])').test(x);};
    assert(!leaks(privateEvents),JSON.stringify(privateEvents).slice(0,600));
    assert(!(await ext.evaluate(()=>chrome.tabs.query({}))).some(t=>t.id===privateTab.id||t.url?.includes('private')));
    console.log('PASS separate lifecycle and query');
    const requested=[base+'/first',base+'/second'];
    const results=await ext.evaluate(urls=>Promise.all(urls.map(url=>chrome.tabs.create({url,active:false}))),requested);
    assert.equal(new Set(results.map(t=>t.id)).size,2);
    for(let i=0;i<requested.length;i++){const t=await guest(requested[i]); assert.equal(t.id,results[i].id); assert.equal(t.space,0); assert.equal(t.ws,0);}
    assert.equal(await m.evaluate(()=>currentWs),1);
    const fore=await ext.evaluate(url=>chrome.tabs.create({url}),base+'/front');
    await sleep(950);
    const t=await guest(base+'/front'); assert.equal(t.id,fore.id); assert.equal(t.ws,0);
    assert.equal(await m.evaluate(()=>currentWs),0);
    assert.match(await m.evaluate(()=>current().view.executeJavaScript('document.cookie')),/account=main/);
    await m.evaluate(()=>switchWorkspace(2)); await sleep(900);
    const ordinary=await ext.evaluate(url=>chrome.tabs.create({url,active:false}),base+'/ordinary');
    const other=await guest(base+'/ordinary'); assert.equal(other.id,ordinary.id); assert.equal(other.ws,2); assert.equal(other.space,0);
    console.log('PASS exact concurrent responses, Main sign-ins and ordinary workspace');
    await m.evaluate(id=>{const t=tabs.find(t=>guestId(t)===id); if(t)closeTab(t.id,[]);},privateTab.id); await sleep(900);
    const events=await ext.evaluate(()=>globalThis.events);
    assert(!JSON.stringify(events).includes('Private title')&&!JSON.stringify(events).includes('as=separate'));
    assert(!events.some(([,a])=>a.some(v=>v===privateTab.id||v?.tabId===privateTab.id||v?.id===privateTab.id)));
    assert(events.some(([n,a])=>n==='onActivated'&&a[0]?.tabId===fore.id));
    console.log('PASS shared activation, separate removal silent');
  } finally { if(app) await app.kill().catch(()=>{}); server.close(); clearTimeout(timer); fs.rmSync(ud,{recursive:true,force:true}); }
})().catch(e=>{console.error(e);process.exitCode=1;});
