// Run: node test/native-video-day.js [--fixtures-only]
// Six native Electron scenarios. No real profile, no real sites, no synthetic pass
// for native checks. --fixtures-only validates just the local HTTP fixture.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const http = require('node:http');
const clip = fs.readFileSync(path.join(__dirname, 'clip.webm'));
function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/clip.webm') {
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    let start = 0, end = clip.length - 1;
    if (range) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); }
    if (start > end || start >= clip.length) { res.writeHead(416, {'Content-Range':'bytes */'+clip.length}); return res.end(); }
    const headers = {'Content-Type':'video/webm','Accept-Ranges':'bytes','Content-Length':end-start+1};
    if (range) headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+clip.length;
    res.writeHead(range ? 206 : 200, headers); return res.end(clip.subarray(start,end+1));
  }
  const name = url.pathname === '/a' ? 'A' : url.pathname === '/b' ? 'B' : null;
  res.setHeader('Content-Type','text/html');
  if (!name) return res.end('<!doctype html><title>Fixture quiet tab</title><p>No media</p>');
  res.end('<!doctype html><title>Fixture '+name+'</title><style>body{margin:0}#player{width:640px;height:360px}video{width:100%;height:100%}</style><div id="player"></div><script>window.swap=()=>{const v=document.createElement("video");v.id="v";v.controls=true;v.loop=true;v.src="/clip.webm?player='+name+'&swap="+Date.now();document.getElementById("player").replaceChildren(v);return v};swap();</script>');
}
async function run() {
  const server = http.createServer(route);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const base = 'http://127.0.0.1:'+server.address().port;
  let app, root, client;
  try {
    assert.match(await (await fetch(base+'/a')).text(), /Fixture A/);
    assert.match(await (await fetch(base+'/b')).text(), /Fixture B/);
    const range = await fetch(base+'/clip.webm',{headers:{Range:'bytes=0-15'}});
    assert.equal(range.status,206);assert.equal((await range.arrayBuffer()).byteLength,16);
    if(process.argv.includes('--fixtures-only')) { console.log('PASS local HTTP fixture; native scenarios NOT RUN');return; }
    const {start,sleep} = require('./app');
    root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-native-video-'));
    const pw='synthetic-video-day-123!';
    app=await start(path.join(root,'data'));
    let m=await app.unlock(pw,true);
    const wait=async(fn,label,max=15000)=>{const end=Date.now()+max;while(Date.now()<end){if(await fn().catch(()=>false))return;await sleep(100)}throw new Error('timeout '+label)};
    const active=()=>m.evaluate(()=>current().id);
    const guest=(id,code)=>m.evaluate((id,code)=>tabs.find(t=>t.id===id).view.executeJavaScript(code,true),id,code);
    const go=async(p)=>{const url=base+p;await m.evaluate(url=>newTab(url),url);await wait(()=>m.evaluate(url=>tabUrl(current())===url,url),'open '+p);return active()};
    const activateTab=async(id)=>{await m.evaluate(id=>activate(id),id);await wait(async()=>await active()===id,'activate tab')};
    const pause=id=>guest(id,'document.querySelector("video").pause(); true');
    const play=id=>guest(id,'document.querySelector("video").play().then(()=>true)');
    const playing=id=>guest(id,'!document.querySelector("video").paused');
    const ready=id=>wait(()=>guest(id,'document.querySelector("video")?.readyState>=2'),'video decoded');
    const theater=id=>guest(id,'!!document.getElementById("__sultan_theater")');
    const key=async(k,modifier)=>{if(modifier)await m.keyboard.down(modifier);try{await m.keyboard.press(k)}finally{if(modifier)await m.keyboard.up(modifier)}};
    const block=async(n,label,fn)=>{await fn();console.log('PASS '+n+' '+label)};
    let a,b,quiet;
    await block(1,'two decoded videos and theater follows a replaced player',async()=>{
      a=await go('/a');await ready(a);await play(a);
      b=await go('/b');await ready(b);await play(b);
      await activateTab(a);await m.click('#btn-theater');await wait(()=>theater(a),'theater A');
      assert.equal(await theater(b),false);
      await guest(a,'swap();true');await ready(a);await play(a);
      await wait(()=>guest(a,'document.querySelector("video").classList.contains("__sultan_tv")'),'replacement styled');
      await m.click('#btn-theater');await wait(async()=>!(await theater(a)),'theater exits');
      assert.equal(await guest(a,'document.querySelectorAll(".__sultan_t,.__sultan_tv,.__sultan_ta").length'),0);
    });
    await block(2,'mini player selects two background sources and controls the selected one',async()=>{
      quiet=await go('/quiet');
      await wait(()=>m.evaluate((a,b)=>miniSources.some(s=>s.id===a)&&miniSources.some(s=>s.id===b),a,b),'two mini sources');
      const selected=()=>m.evaluate(()=>miniSrc?.id);
      const first=await selected();assert([a,b].includes(first));await m.click('#mp-next');
      const next=await selected();assert([a,b].includes(next));assert.notEqual(first,next);
      await m.click('#mp-play');await wait(async()=>!(await playing(next)),'selected background pauses');
      assert.equal(await playing(first),true);
      await wait(()=>m.evaluate(()=>!miniBusy && miniSrc?.paused),'paused mini ready');
      await m.click('#mp-play');await wait(()=>playing(next),'selected background resumes');
      await m.click('#mp-title');await wait(async()=>await active()===next,'jump to source');
    });
    await block(3,'volume cap applies to existing and replaced media; tab mute stays scoped',async()=>{
      await activateTab(a);await m.evaluate(()=>saveSetting({volumeCap:30,rememberVideo:false}));
      await guest(a,'document.querySelector("video").volume=0.95;true');
      await wait(()=>guest(a,'document.querySelector("video").volume<=0.301'),'existing volume cap');
      await guest(a,'swap();true');await ready(a);await play(a);
      await guest(a,'document.querySelector("video").volume=0.9;true');
      await wait(()=>guest(a,'document.querySelector("video").volume<=0.301'),'replacement cap');
      await wait(()=>m.evaluate(id=>!tabs.find(t=>t.id===id).tab.querySelector('.audio').hidden,a),'speaker visible');
      await m.evaluate(id=>tabs.find(t=>t.id===id).tab.querySelector('.audio').click(),a);
      await wait(()=>m.evaluate((a,b)=>tabs.find(t=>t.id===a).view.isAudioMuted()&&!tabs.find(t=>t.id===b).view.isAudioMuted(),a,b),'mute exact tab');
      await m.evaluate(id=>tabs.find(t=>t.id===id).tab.querySelector('.audio').click(),a);
      await wait(()=>m.evaluate(id=>!tabs.find(t=>t.id===id).view.isAudioMuted(),a),'unmute');
    });
    await block(4,'Alt+K pauses and resumes current guest only',async()=>{
      await activateTab(a);await play(a);await play(b);
      await m.evaluate(()=>current().view.focus());
      await key('k','Alt');await wait(async()=>!(await playing(a)),'Alt+K pauses A');
      assert.equal(await playing(b),true);
      await key('k','Alt');await wait(()=>playing(a),'Alt+K resumes A');
    });
    await block(5,'F11 enters and exits native fullscreen; theater stays scoped on tab switch',async()=>{
      await activateTab(a);await m.click('#btn-theater');await wait(()=>theater(a),'theater A again');
      await activateTab(b);assert.equal(await theater(b),false);
      assert.equal(await m.evaluate(()=>document.getElementById('btn-theater').classList.contains('active')),false);
      await activateTab(a);assert.equal(await m.evaluate(()=>document.getElementById('btn-theater').classList.contains('active')),true);
      await m.evaluate(()=>current().view.focus());
      client=await m.createCDPSession();
      const {windowId}=await client.send('Browser.getWindowForTarget');
      const full=async()=> (await client.send('Browser.getWindowBounds',{windowId})).bounds.windowState==='fullscreen';
      await key('F11');await wait(full,'native fullscreen');
      await key('F11');await wait(async()=>!(await full()),'native fullscreen exit');
      await client.detach();client=null;
      await m.click('#btn-theater');await wait(async()=>!(await theater(a)),'theater restored');
    });
    await block(6,'locking during media destroys guest windows; no stale mini source after unlock',async()=>{
      await pause(a);await play(a);await play(b);await activateTab(quiet);
      await m.evaluate(()=>saveSetting({restoreTabs:false}));
      await m.evaluate(()=>window.sultan.lock()).catch(()=>{});
      await app.find('lock.html');
      await wait(async()=>!(await app.browser.pages()).some(p=>p.url().includes('index.html')),'unlocked window gone');
      m=await app.unlock(pw,false);
      await wait(()=>m.evaluate(()=>miniSources.length===0&&document.getElementById('miniplayer').hidden),'no stale mini sources');
      assert(!(await m.evaluate(()=>tabs.some(t=>t.view && !t.sleeping && t.playing))));
    });
    assert.deepEqual(app.errors,[],'no renderer errors');
    console.log('All six native scenarios passed');
  } finally {
    if(client) await client.detach().catch(()=>{});
    if(app) await app.kill().catch(()=>{});
    server.closeAllConnections();server.close();
    if(root) fs.rmSync(root,{recursive:true,force:true});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
