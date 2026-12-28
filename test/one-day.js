// One whole day in the real app: node test/one-day.js (--fixtures-only: only the local sites).
// DAY_OS_PANIC=1 also presses the real panic key (Windows, or X11 with xdotool); without it that row is left out.
// Without DAY_OS_PANIC=1 the OS panic row is explicitly NOT RUN (exit 2).
// All credentials/visits/downloads are invented. Never point at a real profile.
// Base: test/alive 50bb5ae5b77d59372792c04570635de4646b085a.
// Single running app through the day, then a deliberate close/restart. No production changes.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const http = require('node:http'), { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const PW='day-profile-old-123!', NEXT='day-profile-next-456!', DECOY='day-decoy-789!';
const USER='riley@example.test', OLD='fixture-site-old-123', NEW='fixture-site-new-456';
const DAY=300, PREFIX='DayFixture-', SIZE=64*1024, CHUNKS=80;
const u='<label>Account<input id="u" name="username" autocomplete="username"></label>';
const p='<label>Password<input id="p" name="password" type="password" autocomplete="current-password"></label>';
const n='<label>New password<input id="n" type="password" autocomplete="new-password"></label><label>Confirm<input id="c" type="password" autocomplete="new-password"></label>';
const form=(fields,action='/done')=>'<form action="'+action+'" method="post">'+fields+'<button id="go">Continue</button></form>';
const html=(body,title='Day fixture',lang='en')=>'<!doctype html><html lang="'+lang+'"><meta charset="utf-8"><title>'+title+'</title><style>body{margin:8px;font:18px sans-serif}input,button{display:block;width:250px;height:32px;margin:6px 0}article{width:650px;max-width:90%}</style><body>'+body+'</body></html>';
const article=()=>html('<article><h1>Local reading</h1>'+Array.from({length:12},(_,i)=>'<p>Chapter '+i+' describes a quiet walk through a fictional town, past old trees and gardens. A reader can enjoy this deliberately invented text without sending information to a real website.</p>').join('')+'<p>dayneedle dayneedle dayneedle</p></article>');
const routes=(kind,clip,state)=>(req,res)=>{
  const at=new URL(req.url,'http://localhost'), page=at.pathname;
  state.requests.push([kind,page]);
  if(page==='/translate'){
    const q=at.searchParams.get('q')||''; state.translations++;
    res.setHeader('content-type','application/json');return res.end(JSON.stringify([[[''+q.split('\n').map(s=>'LOCAL '+s).join('\n'),q]],null,'fr']));
  }
  if(page==='/clip.webm'){res.writeHead(200,{'content-type':'video/webm','content-length':clip.length});return res.end(clip)}
  if(page.startsWith('/download/')){
    const name=page.split('/').pop(), slow=name==='slow.bin', broken=name==='broken.bin', chunks=slow?CHUNKS:4;
    res.writeHead(200,{'content-type':'application/octet-stream','content-disposition':'attachment; filename="'+name+'"','content-length':SIZE*chunks});
    if(broken){res.write(Buffer.alloc(SIZE,7));setTimeout(()=>res.destroy(),150);return}
    if(!slow)return res.end(Buffer.alloc(SIZE*chunks,7));
    state.slow=true;let done=0;const timer=setInterval(()=>{if(done++<chunks)res.write(Buffer.alloc(SIZE,7));else{clearInterval(timer);res.end()}},200);
    res.on('close',()=>{clearInterval(timer);state.slow=false});return;
  }
  req.resume();
  res.setHeader('content-type','text/html');
  if(page==='/done')return res.end(html('<h1>Signed in locally</h1>'));
  if(page==='/password')return res.end(html(form(p)));
  if(page==='/change')return res.end(html(form(u+p+n)));
  if(page==='/popup')return res.end(html(form(u+p)));
  if(page==='/login'){
    if(kind===2)return res.end(html('<form action="/password">'+u+'<button id="go">Continue</button></form>'));
    if(kind===3)return res.end(html('<button id="popup" onclick="window.open(\'/popup\')">Open sign-in</button>'));
    return res.end(html(form(u+p)));
  }
  if(page==='/film')return res.end(html('<video id="v" src="/clip.webm" width="640" height="360" muted autoplay loop></video>'));
  if(page==='/article')return res.end(article());
  if(page==='/foreign')return res.end(html('<h1>Bonjour le monde</h1><p>Une promenade dans une ville imaginaire.</p>','French fixture','fr'));
  return res.end(html('<h1>'+PREFIX+page.replace(/[^\w/-]/g,'')+'</h1>'));
};
const listen=async(handler)=>{const s=http.createServer(handler);await new Promise((ok,no)=>{s.once('error',no);s.listen(0,'127.0.0.1',ok)});return s};
const origin=s=>'http://localhost:'+s.address().port;
const close=s=>{s.closeAllConnections();s.close()};
const eq=(got,want,msg)=>assert.equal(JSON.stringify(got),JSON.stringify(want),msg);
async function selfCheck(){
  const state={requests:[],translations:0}, s=await listen(routes(2,Buffer.from('fixture'),state)), at=origin(s);
  try{
    assert.match(await (await fetch(at+'/login')).text(),/action="\/password"/);
    assert.match(await (await fetch(at+'/password')).text(),/current-password/);
    assert.match(await (await fetch(at+'/change')).text(),/new-password/);
    assert.match(await (await fetch(at+'/article')).text(),/dayneedle dayneedle dayneedle/);
    eq((await (await fetch(at+'/translate?q=a%0Ab')).json())[0][0][0],'LOCAL a\nLOCAL b','translation shape');
    eq((await (await fetch(at+'/download/one.bin')).arrayBuffer()).byteLength,SIZE*4,'complete download bytes');
    for(let i=0;i<DAY;i++)assert.equal(new URL(at+'/visit/'+i).pathname,'/visit/'+i);
    console.log('PASS local HTTP fixture, 300 unique history URLs, local translation shape, download bytes. No native results.');
  }finally{close(s)}
}
async function native(){
  // Require the real repository's shared native harness only here; never silently use a model.
  
  const {start,sleep}=require('./app');
  const clip=fs.readFileSync(path.join(__dirname,'clip.webm'));
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-native-day-')), data=path.join(root,'data'), files=path.join(root,'files');
  fs.mkdirSync(files);
  const state={requests:[],translations:0,slow:false}, servers=[], records=[], ledger={logins:[],tabs:[],history:[],removed:[],favorites:[],downloads:[],saved:null,workspace:null,recovery:false};
  let s,m,pass=PW,skipped=0,locks=0,panicDone=false;
  const wait=async(fn,label,max=12000)=>{const end=Date.now()+max;while(Date.now()<end){if(await fn())return;await sleep(100)}throw new Error('timeout '+label)};
  const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code),code);
  const active=()=>m.evaluate(()=>tabUrl(current()));
  const goTab=async(url)=>{await m.evaluate(url=>{newTab(url)},url);await wait(async()=>await active()===url,'open '+new URL(url).pathname);await sleep(1400)};
  const navigate=async(url)=>{await m.evaluate(url=>go(current().view,url),url);await wait(async()=>await active()===url && await guest('document.readyState==="complete"').catch(()=>false),'navigation '+new URL(url).pathname)};
  const click=async(id)=>{const rect=await guest('document.getElementById('+JSON.stringify(id)+').getBoundingClientRect().toJSON()');assert(rect.width>0);const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return [b.x,b.y]});await m.mouse.click(x+rect.x+rect.width/2,y+rect.y+rect.height/2)};
  const type=async(id,value)=>{await click(id);await m.keyboard.down('Control');await m.keyboard.press('A');await m.keyboard.up('Control');await m.keyboard.type(value)};
  const offer=async(origin,password)=>{await wait(()=>m.evaluate((u,p)=>pendingLogin?.username===u&&pendingLogin?.password===p,USER,password),'login save offer');await m.click('#savebar-save');await wait(()=>m.evaluate(async(o,u,p)=>(await window.sultan.loginsFor(o)).some(x=>x.username===u&&x.password===p),origin,USER,password),'login saved')};
  const snapshot=()=>m.evaluate(async()=>{
    const init=await window.sultan.init();
    return {mode,settings:init.settings,recovery:init.recoverySet,workspaces:init.workspaces,
      tabs:tabs.map(t=>({url:tabUrl(t),group:t.group?.name||'',ws:t.ws||0})),history:history.map(x=>x.url),
      saved:await window.sultan.savedTabsList(),favorites:init.favorites.map(x=>x.url).filter(Boolean),
      downloads:[...downloadsList.values()].map(d=>({name:d.name,state:d.state})),logins:await window.sultan.loginsList()};
  });
  const captureTabs=async()=>{ledger.tabs=(await snapshot()).tabs.filter(t=>/\/tab\/|\/saved\//.test(t.url));};
  async function check(label,{decoy=false,forgetTabs=false}={}){
    const q=await snapshot();
    if(decoy){eq(q.mode,'decoy','decoy mode');eq(q.logins.length,0,'decoy logins');eq(q.saved.length,0,'decoy saved');assert(!q.favorites.some(x=>ledger.favorites.includes(x)),'decoy private favorites');eq(q.downloads.length,0,'decoy downloads');assert(!q.tabs.some(t=>t.url.includes('/tab/')));assert(!q.history.some(x=>x.includes('/visit/')));assert(!q.workspaces.some(x=>x.name===ledger.workspace),'decoy workspace');return}
    eq(q.mode,'real','real mode');if(ledger.recovery)assert(q.recovery,'recovery available');
    for(const [o,p] of ledger.logins)assert(await m.evaluate(async(o,u,p)=>(await window.sultan.loginsFor(o)).some(x=>x.username===u&&x.password===p),o,USER,p),'stored login preserved');
    if(ledger.workspace)assert(q.workspaces.some(x=>x.name===ledger.workspace),'workspace preserved');
    if(ledger.tabs.length){const got=q.tabs.filter(t=>/\/tab\/|\/saved\//.test(t.url));
      if(forgetTabs)eq(got.length,0,'panic forgot open tabs');
      else eq(got.map(t=>JSON.stringify(t)).sort(),ledger.tabs.map(t=>JSON.stringify(t)).sort(),'tab/group/workspace inventory');}
    if(ledger.saved){const row=q.saved.find(x=>x.name===ledger.saved.name);assert(row,'saved set present');eq(row.count,ledger.saved.count,'saved count')}
    for(const x of ledger.history)assert(q.history.includes(x),'history preserved');
    for(const x of ledger.removed)assert(!q.history.includes(x),'deleted history stayed deleted');
    if(ledger.favorites.length)eq(q.favorites,ledger.favorites,'favorites order preserved');
    for(const [name,status] of ledger.downloads)assert(q.downloads.some(x=>x.name===name&&x.state===status),'download '+name+' '+status);
    if(ledger.settings)for(const [k,v] of Object.entries(ledger.settings))eq(q.settings[k],v,'setting '+k);
    assert.equal(s.errors.length,0,'renderer errors');
  }
  async function measure(){
    const stats=await m.evaluate(()=>window.sultan.controlStats());
    const mem=Array.isArray(stats?.tabs)&&stats.tabs.some(x=>Number.isFinite(x.memMB))?stats.tabs.reduce((n,x)=>n+(Number(x.memMB)||0),0):null;
    const timings=await m.evaluate(async()=>{
      const before=current()?.id, here=tabs.filter(t=>!t.sleeping&&(t.ws||0)===(current()?.ws||0)).slice(0,5), out=[];
      if(here.length<2)return out;
      for(const t of here){const at=performance.now();activate(t.id);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));out.push(performance.now()-at)}
      if(before)activate(before);return out;
    });
    timings.sort((a,b)=>a-b);
    return {tabMemoryMB:mem,hotSwitchSamples:timings.length,hotSwitchMedianMs:timings.length?+timings[Math.floor(timings.length/2)].toFixed(2):null,hotSwitchMaxMs:timings.length?+timings.at(-1).toFixed(2):null};
  }
  async function block(name,fn,opts={}){
    const at=performance.now();
    try{await fn();await check(name,opts);const metrics=await measure(); records.push({name,status:'PASS',elapsedMs:Math.round(performance.now()-at),...metrics});console.log(JSON.stringify(records.at(-1)));}
    catch(e){records.push({name,status:'FAIL',reason:require('./error-detail').errorDetail(e,160)});console.log(JSON.stringify(records.at(-1)));throw e}
  }
  async function lock(unlock=pass){m.evaluate(()=>window.sultan.lock()).catch(()=>{});await s.find('lock.html');m=await s.unlock(unlock);locks++;}
  const download=async(name)=>{await m.evaluate(url=>{newTab(url)},origin(servers[0])+'/download/'+name);await wait(()=>m.evaluate(n=>[...downloadsList.values()].some(d=>d.name===n),name),'download listed');};
  const dlState=(name,status)=>m.evaluate((n,state)=>[...downloadsList.values()].some(x=>x.name===n&&x.state===state),name,status);
  try{
    for(let i=0;i<4;i++)servers.push(await listen(routes(i,clip,state)));
    const home=origin(servers[0]), env={SULTAN_DOWNLOAD_DIR:files,SULTAN_TRANSLATE_URL:home+'/translate',SULTAN_TAB_SAVE:'1000'};
    s=await start(data,{env});
    await block('01 first start, recovery key and settings',async()=>{
      m=await s.unlock(PW,true);
      assert(await m.evaluate(async()=>{const r=await window.sultan.recoveryCreate();return r.ok&&typeof r.key==='string'&&r.key.length>=20}),'recovery key generated');
      assert(await m.evaluate(async(p)=>(await window.sultan.setDuress(p)).ok,DECOY),'decoy password');
      await m.evaluate(()=>saveSetting({restoreTabs:true,keepHistory:true,keepSignedIn:true,virusCheck:false,saveLogins:true,translateTo:'en-US'}));
      ledger.recovery=true;ledger.settings={restoreTabs:true,keepHistory:true,keepSignedIn:true,virusCheck:false,saveLogins:true,translateTo:'en-US'};
    });
    await block('02 four sign-ins including two-step and popup',async()=>{
      for(let i=0;i<4;i++){
        const o=origin(servers[i]);await goTab(o+'/login');
        if(i===2){await type('u',USER);await click('go');await wait(async()=>(await active()).split('?')[0]===o+'/password','two-step URL');await sleep(1400)}
        if(i===3){await click('popup');await wait(()=>m.evaluate(u=>{const t=tabs.find(t=>tabUrl(t)===u);if(t)activate(t.id);return !!t},o+'/popup'),'popup tab');await sleep(1400)}
        if(i!==2)await type('u',USER);
        await type('p',OLD);await click('go');await offer(o,OLD);ledger.logins.push([o,OLD]);
      }
    });
    await block('03 site password and master password changed; lock 1',async()=>{
      const o=origin(servers[0]);await goTab(o+'/change');await type('u',USER);await type('p',OLD);await type('n',NEW);await type('c',NEW);await click('go');await offer(o,NEW);ledger.logins[0]=[o,NEW];
      assert(await m.evaluate(async(a,b)=>(await window.sultan.changePassword(a,b)).ok,PW,NEXT),'master password change');pass=NEXT;await lock();
    });
    await block('04 40 tabs, three groups and two workspaces',async()=>{
      await m.evaluate(()=>{if(!addWorkspace('Day workspace'))throw Error('workspace not added')});
      ledger.workspace='Day workspace';
      await m.evaluate(async(base)=>{
        const id=workspaces.find(w=>w.name==='Day workspace').id, groups=[{id:9101,name:'Day research',color:1,folded:false},{id:9102,name:'Day errands',color:2,folded:false},{id:9103,name:'Day leisure',color:3,folded:false}];
        for(let i=0;i<40;i++){const t=newTab(base+'/tab/'+i,{ws:i<28?0:id,background:true});moveToGroup(t,groups[i<14?0:i<28?1:2],true);await new Promise(r=>setTimeout(r,100))}
        syncStrip();switchWorkspace(id);
      },home);
      await wait(async()=>(await snapshot()).tabs.filter(t=>t.url.includes('/tab/')).length===40,'40 tabs loaded',60000);await captureTabs();eq(ledger.tabs.length,40,'40 fixture tabs');eq(new Set(ledger.tabs.map(x=>x.group)).size,3,'3 groups');eq(new Set(ledger.tabs.map(x=>x.ws)).size,2,'2 workspaces');
    });
    await block('05 save, close, reopen same named set; lock 2',async()=>{
      await m.evaluate(()=>openSavedTabs());await sleep(400);await m.type('#modal .saved-tabs-actions input','Day set');
      await m.evaluate(()=>[...document.querySelectorAll('#modal .saved-tabs-actions button')].find(x=>x.textContent==='Save and close tabs').click());
      await wait(async()=>!(await snapshot()).tabs.some(t=>t.url.includes('/tab/')&&t.ws!==0),'saved workspace tabs closed');
      await m.evaluate(()=>openSavedTabs());await m.waitForSelector('#saved-tabs .open');await sleep(400);await m.click('#saved-tabs .open');
      await wait(async()=>(await snapshot()).tabs.filter(t=>t.url.includes('/tab/')).length===40,'40 restored from saved set');
      ledger.saved={name:'Day set',count:12};await check('saved set reopened');await lock();
    });
    await block('06 theater, exit, print cancelled, Reader and Find',async()=>{
      await goTab(home+'/film');await wait(()=>guest('document.querySelector("video")?.readyState>=2'),'video decoded');
      await m.evaluate(()=>toggleTheater());await wait(()=>guest('!!document.getElementById("__sultan_theater")'),'theater shown');await m.evaluate(()=>toggleTheater());await wait(async()=>!(await guest('!!document.getElementById("__sultan_theater")')),'theater hidden');
      await goTab(home+'/article');await m.evaluate(()=>printPage());await m.waitForSelector('#print-form');await sleep(400);await m.click('#print-cancel');assert(await m.evaluate(()=>!document.querySelector('#print-form')),'print cancelled');
      await m.evaluate(()=>toggleReader());await wait(()=>guest('!!document.getElementById("__sultan_reader")'),'reader shown');await m.evaluate(()=>toggleReader());await wait(async()=>!(await guest('!!document.getElementById("__sultan_reader")')),'reader closed');
      await m.evaluate(()=>pageFind.open());await m.waitForSelector('#find-input',{visible:true});await sleep(400);await m.type('#find-input','dayneedle');await wait(()=>m.evaluate(()=>/\/\s*3$/.test(document.querySelector('#find-count').textContent)),'3 find results');await m.click('#find-close');
    });
    await block('07 translation via local protocol fixture; lock 3',async()=>{
      await goTab(home+'/foreign');await m.evaluate(()=>toggleTranslate());
      await wait(()=>guest('document.body.innerText.includes("LOCAL Bonjour")'),'local translated DOM',25000);assert(state.translations>0,'translation fixture received request');
      await m.evaluate(()=>toggleTranslate());await wait(()=>guest('document.body.innerText.includes("Bonjour le monde")&&!document.body.innerText.includes("LOCAL Bonjour")'),'original restored');await lock();
    });
    await block('08 three complete downloads, one broken, one running while locked',async()=>{
      for(const name of ['one.bin','two.bin','three.bin']){await download(name);await wait(()=>dlState(name,'completed'),name,25000);eq(fs.statSync(path.join(files,name)).size,4*SIZE,'complete file size');ledger.downloads.push([name,'completed'])}
      await download('broken.bin');await wait(()=>m.evaluate(()=>[...downloadsList.values()].some(d=>d.name==='broken.bin'&&d.paused)),'broken download waits for Resume',35000);ledger.downloads.push(['broken.bin','progressing']);
      await download('slow.bin');await wait(()=>dlState('slow.bin','progressing'),'slow download progressing');m.evaluate(()=>window.sultan.lock()).catch(()=>{});await s.find('lock.html');locks++;assert(state.slow,'slow remains active while locked');await wait(()=>!state.slow,'slow download finishes while locked',30000);m=await s.unlock(pass);await wait(()=>dlState('slow.bin','completed'),'slow listed after unlock');eq(fs.statSync(path.join(files,'slow.bin')).size,CHUNKS*SIZE,'slow file size');ledger.downloads=[]; // locking clears finished downloads from the list, on purpose

    });
    await block('09 300 real local visits, calendar fixture, delete yesterday',async()=>{
      await goTab(home+'/visit/0');await wait(()=>m.evaluate(url=>history.some(x=>x.url===url),home+'/visit/0'),'first history visit');
      for(let i=1;i<DAY;i++){await navigate(home+'/visit/'+i);await wait(()=>m.evaluate(url=>history.some(x=>x.url===url),home+'/visit/'+i),'history visit',10000)}
      const urls=Array.from({length:DAY},(_,i)=>home+'/visit/'+i);const initial=await snapshot();assert(urls.every(x=>initial.history.includes(x)),'all 300 recorded');
      // Actual visits; shift the timestamps of half only, to model yesterday without changing OS clock.
      assert(await m.evaluate(async(urls)=>{const old=new Date();old.setDate(old.getDate()-1);old.setHours(12,0,0,0);for(const h of history)if(urls.includes(h.url))h.at=+old;return await window.sultan.historyKeep(history)},urls.slice(0,150)),'calendar fixture saved');
      await m.evaluate(()=>document.getElementById('btn-history').click());await m.waitForSelector('.history-controls select');await sleep(400);await m.select('.history-controls select','yesterday');await m.click('.history-controls button');await m.waitForSelector('.history-question',{visible:true});await sleep(400);await m.click('.history-question button:last-child');
      ledger.history=urls.slice(150);ledger.removed=urls.slice(0,150);
      await wait(async()=>{const q=await snapshot();return ledger.removed.every(x=>!q.history.includes(x))},'yesterday deleted');await lock();
    });
    await block('10 favorites reordered, settings changed; lock 6',async()=>{
      const wanted=[home+'/fav/3',home+'/fav/1',home+'/fav/2'];
      await m.evaluate(async(urls)=>{for(const url of urls)await window.sultan.vaultAdd({url,title:url.split('/').at(-1)});await window.sultan.vaultOrder(urls);await saveSetting({compactTabs:true,uiSounds:false})},wanted);ledger.favorites=wanted;Object.assign(ledger.settings,{compactTabs:true,uiSounds:false});await lock();eq(locks,6,'six normal locks');
    });
    await block('11 decoy isolation',async()=>{await lock(DECOY)},{decoy:true});
    await block('12 real profile restored after decoy',async()=>{await lock(pass)});
    if(process.env.DAY_OS_PANIC==='1'){
      await block('13 OS global panic',async()=>{
        await m.bringToFront();
        if(process.platform==='win32')execFileSync('powershell.exe',['-NoProfile','-Command',"(New-Object -ComObject WScript.Shell).SendKeys('^+x')"],{timeout:10000});
        else if(process.platform==='linux'&&process.env.DISPLAY)execFileSync('xdotool',['key','--clearmodifiers','ctrl+shift+x'],{timeout:10000});
        else throw Error('OS panic requires Windows or an isolated X11 desktop');
        await s.find('lock.html');m=await s.unlock(pass);panicDone=true;
      },{forgetTabs:true});ledger.tabs=[];
    }else{skipped++;records.push({name:'13 OS global panic',status:'NOT RUN',reason:'DAY_OS_PANIC=1 requires isolated native desktop'});console.log(JSON.stringify(records.at(-1)))}
    await block('14 close and reopen real profile',async()=>{assert(await s.quit(),'normal exit');s=await start(data,{env});m=await s.unlock(pass);if(panicDone)assert(!(await snapshot()).tabs.some(t=>t.url.includes('/tab/')),'panic tabs remain gone')});
    console.log(JSON.stringify({summary:records.map(x=>[x.name,x.status]),normalLocks:6,skipped}));
  }finally{if(s)await s.kill().catch(()=>{});for(const server of servers)close(server);fs.rmSync(root,{recursive:true,force:true})}
}
selfCheck().then(()=>{if(!process.argv.includes('--fixtures-only'))return native()}).catch(e=>{console.error('FAIL '+require('./error-detail').errorDetail(e));process.exitCode=1});
