'use strict';
// Run separately on baseline and candidate: node test/native-motion-341.js
// Actual Electron shell; uses the project's existing test/app launcher.
// Parent watchdog also covers a launcher that never returns an app handle.
if (!process.argv.includes('--child')) {
  const {spawn,spawnSync}=require('node:child_process');
  const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',detached:process.platform!=='win32'});
  const timer=setTimeout(()=>{
    console.error('Native part exceeded 57s');
    if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);
    else try{process.kill(-child.pid,'SIGKILL');}catch{}
    process.exitCode=1;
  },57000);
  child.on('exit',(code,signal)=>{clearTimeout(timer);process.exitCode||=code||(signal?1:0);});
  child.on('error',error=>{clearTimeout(timer);console.error(error);process.exitCode=1;});
  return;
}
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { start, sleep } = require('./app');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-motion-341-'));
fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify({idleMinutes:0,startPage:'sultan',animations:'full'}));
let app;
const watchdog = setTimeout(() => { app?.app.kill('SIGKILL'); console.error('57 s deadline'); process.exit(1); }, 57000);
(async () => {
  try {
    const library=path.join(profile,'library.json');fs.writeFileSync(library,JSON.stringify({scriptlets:[],redirects:[]}));
    app = await start(profile,{env:{SULTAN_RESOURCES:library}});
    await app.find('lock.html');await sleep(900);
    const shell = await app.unlock('motion-341-local!', true);
    await sleep(900);
    await shell.evaluate(async () => {
      await saveSetting({ animations:'full' });
      document.documentElement.dataset.motion = 'full';
      while (tabs.length < 40) newTab('about:blank', {quiet:true});
    });
    await sleep(900);
    // Actual app functions, not a click/latency claim. A fixed sequence is repeated on each revision.
    const result = await shell.evaluate(async () => {
      const elapsed = [], start = performance.now(); let last = start, steps = 0;
      const ids = tabs.map(t=>t.id);
      const schedule = setInterval(() => {
        activate(ids[steps++ % ids.length]);
        if (steps % 5 === 0) document.getElementById('btn-tabsearch').click();
        if (steps % 5 === 2) closeTabSearch();
      }, 100);
      await new Promise(resolve => {
        function frame(now) {
          elapsed.push(now-last);last=now;
          if(now-start>=4000) resolve(); else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      });
      clearInterval(schedule);
      const sorted = elapsed.slice().sort((a,b)=>a-b);
      return {tabs: tabs.length, steps, frameCount:elapsed.length, fps:elapsed.length/(last-start)*1000,
        p95Ms:sorted[Math.floor(sorted.length*.95)], maxMs:Math.max(...elapsed)};
    });
    console.log(JSON.stringify(result));
    assert(result.tabs >= 40 && result.steps > 15,'40 live tabs and repeated action sequence');
    assert(result.fps >= 58,'frame-rate target, compare baseline and candidate on same hardware');
    await shell.evaluate(() => { document.documentElement.dataset.motion = 'reduced'; });
    const still = await shell.evaluate(() => {
      const t = document.querySelector('.tab'); t.classList.add('arriving');
      const name = getComputedStyle(t).animationName; t.classList.remove('arriving'); return name;
    });
    // Report legacy reduced fades explicitly; this assertion is candidate-only.
    if(process.env.CANDIDATE === '1') assert.equal(still,'none','reduced mode static');
    console.log('reduced mode animation:',still);
    const cdp=await shell.createCDPSession();
    await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const osReduced=await shell.evaluate(()=>{ document.documentElement.dataset.motion='full'; const t=document.querySelector('.tab'); t.classList.add('arriving'); const name=getComputedStyle(t).animationName;t.classList.remove('arriving');return name;});
    if(process.env.CANDIDATE==='1')assert.equal(osReduced,'none','OS reduced mode static');
    console.log('OS reduced animation:',osReduced);
  } finally { if(app) await app.kill().catch(()=>{}); fs.rmSync(profile,{recursive:true,force:true}); clearTimeout(watchdog); }
})().catch(err=>{console.error(err);process.exitCode=1;});
