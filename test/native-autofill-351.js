// NOT RUN in native Sultan: ordinary saved autofill data management, not a cross-origin fill or page security test.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
async function native(profile){
  const {start,sleep}=require('./app');
  const password='local-example-351!', name='Synthetic test address '+process.pid;
  let s;
  try{
    s=await start(profile);let shell=await s.unlock(password,true);await sleep(900);
    const saved=await shell.evaluate(async name=>{
      const a=window.sultan;const result=await a.autofillSave('address',{id:'fixture-address',name,street:'Imaginary street',city:'Test City'});
      if(!result.ok)return false;const list=await a.autofillList();return list.addresses.some(r=>r.name===name);
    },name);
    assert.equal(saved,true,'ordinary saved address is listed');
    const summaries=await shell.evaluate(async name=>{
      const a=window.sultan;
      await a.loginsSave({origin:'https://fixture.invalid',username:name,password:'synthetic-example-only'});
      const c=await a.autofillSave('card',{id:'fixture-card',name,number:'4111111111111111',expMonth:4,expYear:2099});
      const cards=(await a.autofillList()).cards;
      const logins=await a.loginsList();
      return {login:logins.some(x=>x.origin==='https://fixture.invalid'&&x.username===name),card:c.ok&&cards.some(x=>x.name===name&&x.last4==='1111'&&!Object.hasOwn(x,'number'))};
    },name);
    assert.deepEqual(summaries,{login:true,card:true},'ordinary saved items have expected summary');

    await shell.evaluate(()=>window.sultan.lock()).catch(()=>{});
    const lock=await s.find('lock.html');await sleep(900);assert.equal(await lock.evaluate(n=>!document.body.innerText.includes(n),name),true,'lock screen is neutral');
    shell=await s.unlock(password);assert.equal(await shell.evaluate(async name=>(await window.sultan.autofillList()).addresses.some(r=>r.name===name),name),true,'saved address survives ordinary lock');
    const removed=await shell.evaluate(async name=>{const a=window.sultan,list=await a.autofillList(),row=list.addresses.find(r=>r.name===name);if(!row)return false;await a.autofillRemove('address',row.id);return !(await a.autofillList()).addresses.some(r=>r.name===name);},name);
    assert.equal(removed,true,'ordinary address deletion updates list');
    assert.equal(await s.quit(),true,'ordinary close completes');s=null;
    console.log('PASS native ordinary autofill data management');
  }finally{if(s)await s.kill().catch(()=>{});}
}
if(process.argv[2]==='--child')native(process.argv[3]).catch(e=>{console.error(e.message);process.exitCode=1;});
else{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-native-autofill-351-'));
  const child=spawn(process.execPath,[__filename,'--child',root],{stdio:'inherit',detached:process.platform!=='win32'});
  let expired=false;
  const timer=setTimeout(()=>{expired=true;console.error('FAIL 57-second deadline');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{};},57000);
  child.on('exit',(n,s)=>{clearTimeout(timer);fs.rmSync(root,{recursive:true,force:true});process.exitCode=expired||s||n?1:0;});
}
