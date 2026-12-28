// PART=backup|sync node test/native-waiting-status.js; test-only delayed chooser cancellation.
// Synthetic chooser response, real IPC, user click; no real user data, cloud or account.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
async function run(){
 const part=process.env.PART||'backup';assert(['backup','sync'].includes(part));
 const {start,sleep}=require('./app');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-waiting-328-'));let s,timer;
 const hook=path.join(dir,'delayed-dialog.cjs');
 fs.writeFileSync(hook,"const M=require('module'),load=M._load;M._load=function(n,...r){const x=load.call(this,n,...r);if(n==='electron'&&x.dialog&&!x.dialog.waitFixture){x.dialog.waitFixture=true;const cancel=async()=>{await new Promise(r=>setTimeout(r,1500));return {canceled:true,filePaths:[]};};x.dialog.showSaveDialog=cancel;x.dialog.showOpenDialog=cancel;}return x;};\n");
 const pw='local-waiting-fixture-328!';
 try{
  timer=setTimeout(()=>{if(s)s.kill().catch(()=>{});},53000);
  s=await start(path.join(dir,'profile'),{env:{SULTAN_DIALOG_PATH:'',NODE_OPTIONS:'--require "'+hook.replace(/\\/g,'/')+'"'}});
  const m=await s.unlock(pw,true),wait=(fn,...args)=>m.waitForFunction(fn,{timeout:8500},...args);
  await m.click('#btn-settings');await m.waitForSelector('[data-category="lock"]',{visible:true});await sleep(400);await m.click('[data-category="lock"]');await sleep(400);
  const labels=part==='backup'?['Export backup…','Restore from backup…']:['Set up on the first PC…','Join with a code…'];
  const button=async label=>{await wait(label=>[...document.querySelectorAll('#settings-lock button')].some(b=>b.textContent.trim()===label&&!b.disabled&&b.getClientRects().length),label);const h=await m.evaluateHandle(label=>[...document.querySelectorAll('#settings-lock button')].find(b=>b.textContent.trim()===label&&!b.disabled&&b.getClientRects().length),label);try{await h.asElement().click();}finally{await h.dispose();}};
  const statuses=()=>m.$$eval('#settings-lock [role="status"]',x=>x.map(e=>e.textContent));
  if(part==='backup')await m.type('input[placeholder="Your Sultan password"]',pw);
  const before=await statuses();
  await button(labels[0]);
  await wait(labels=>{const b=[...document.querySelectorAll('#settings-lock button')].filter(e=>labels.includes(e.textContent.trim()));return b.length===2&&b.every(e=>e.disabled)&&[...document.querySelectorAll('#settings-lock [role="status"]')].some(e=>e.textContent==='Loading…');},labels);
  await wait(labels=>{const b=[...document.querySelectorAll('#settings-lock button')].filter(e=>labels.includes(e.textContent.trim()));return b.length===2&&b.every(e=>!e.disabled)&&![...document.querySelectorAll('#settings-lock [role="status"]')].some(e=>e.textContent==='Loading…');},labels);
  assert.deepEqual(await statuses(),before,'cancel restores prior status');
  if(part==='backup'){
   // Real wrong-password error, no chooser or restore.
   const sel='input[placeholder="Your Sultan password"]';await m.click(sel);await m.keyboard.down('Control');await m.keyboard.press('A');await m.keyboard.up('Control');await m.keyboard.type('wrong-local-password');
   await button(labels[0]);await wait(()=>[...document.querySelectorAll('#settings-lock [role="status"]')].some(e=>/isn.t your Sultan password/i.test(e.textContent)));
  }
  assert.equal(s.errors.length,0,s.errors.join('\n'));console.log('PASS native waiting '+part);
 }finally{clearTimeout(timer);if(s)await s.quit().catch(()=>s.kill());fs.rmSync(dir,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
