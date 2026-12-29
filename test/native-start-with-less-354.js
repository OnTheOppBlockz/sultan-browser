// NOT RUN in native Sultan: run on a disposable profile with the project's native harness.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
async function native(profile) {
  const {start,sleep}=require('./app');
  const password='local-example-354!', url='http://127.0.0.1:1/recovery-fixture';
  let s;
  try {
    s=await start(profile);let shell=await s.unlock(password,true);
    await shell.evaluate(async () => {await window.sultan.setSettings({restoreTabs:true,wallpaper:'aurora',startPage:'google'});});
    await shell.evaluate(url=>window.sultan.reportTabs([{url,title:'Synthetic tab',active:true}]),url);
    // Quit saves the normal open-tab snapshot; write the generic note to represent an interrupted startup.
    assert.equal(await s.quit(),true);s=null;
    fs.writeFileSync(path.join(profile,'startup-pending'),'pending\n');
    s=await start(profile,{args:['--sultan-start-with-less']});
    const lock=await s.find('lock.html');
    await lock.waitForFunction(()=>!document.getElementById('go').disabled);
    assert.equal(await lock.evaluate(async()=>{const state=await window.sultan.authState();return state.hasPassword&&!state.startWithLess;}),true);
    shell=await s.unlock(password);
    const reduced=await shell.evaluate(()=>window.sultan.init());
    assert.equal(reduced.reducedStart,true);assert.equal(reduced.extensionsOn,false);
    assert.equal(reduced.settings.wallpaper,'none');assert.equal(reduced.restoreTabs.length,0);assert.equal(reduced.pinned.length,0);
    assert.equal(await s.quit(),true);s=null;
    s=await start(profile);shell=await s.unlock(password);
    const normal=await shell.evaluate(()=>window.sultan.init());
    assert.equal(normal.reducedStart,false);assert.equal(normal.settings.wallpaper,'aurora');
    assert.ok(normal.restoreTabs.some(t=>t.url===url),'prior synthetic saved tab still offered');
    assert.equal(await s.quit(),true);s=null;
    console.log('PASS native one-start recovery and ordinary subsequent launch');
  } finally { if(s) await s.kill().catch(()=>{}); }
}
if(process.argv[2]==='--child')native(process.argv[3]).catch(e=>{console.error(e.message);process.exitCode=1;});
else {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-native-recovery-354-'));
  const child=spawn(process.execPath,[__filename,'--child',root],{stdio:'inherit',detached:process.platform!=='win32'});
  let expired=false;
  const timer=setTimeout(()=>{expired=true;console.error('FAIL 57-second deadline');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{};},57000);
  child.on('exit',(n,s)=>{clearTimeout(timer);fs.rmSync(root,{recursive:true,force:true});process.exitCode=expired||s||n?1:0;});
}
