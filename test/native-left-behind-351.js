// NOT RUN in native Sultan: ordinary lock/close/reopen lifecycle on a disposable synthetic profile only.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
async function native(profile){
  const {start,sleep}=require('./app');
  const password='local-example-351!', title='Synthetic bookmark '+process.pid, url='http://127.0.0.1:1/bookmark';
  const contains=async page=>page.evaluate(async({title,url})=>{const state=await window.sultan.init();return state.mode==='real'&&state.favorites.some(f=>f.title===title&&f.url===url)}, {title,url});
  let s;
  try{
    s=await start(profile);let shell=await s.unlock(password,true);await sleep(900);
    await shell.evaluate(({title,url})=>window.sultan.vaultAdd({title,url}),{title,url});
    assert.equal(await contains(shell),true,'ordinary saved item appears while unlocked');
    await shell.evaluate(()=>window.sultan.lock()).catch(()=>{});
    const lock=await s.find('lock.html');await sleep(900);
    assert.equal(await lock.evaluate(t=>!document.body.innerText.includes(t),title),true,'lock screen does not show item title');
    shell=await s.unlock(password);assert.equal(await contains(shell),true,'ordinary saved item survives lock');
    assert.equal(await s.quit(),true,'ordinary close completes');s=null;
    s=await start(profile);shell=await s.unlock(password);assert.equal(await contains(shell),true,'ordinary saved item survives reopen');
    assert.equal(await s.quit(),true,'ordinary close completes after reopen');s=null;
    console.log('PASS native ordinary profile lifecycle (lock, close, reopen)');
  }finally{if(s)await s.kill().catch(()=>{});}
}
if(process.argv[2]==='--child')native(process.argv[3]).catch(e=>{console.error(e.message);process.exitCode=1;});
else{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-native-lifecycle-351-'));
  const child=spawn(process.execPath,[__filename,'--child',root],{stdio:'inherit',detached:process.platform!=='win32'});
  let expired=false;
  const timer=setTimeout(()=>{expired=true;console.error('FAIL 57-second deadline');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{};},57000);
  child.on('exit',(n,s)=>{clearTimeout(timer);fs.rmSync(root,{recursive:true,force:true});process.exitCode=expired||s||n?1:0;});
}
