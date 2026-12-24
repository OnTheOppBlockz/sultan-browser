'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {spawn}=require('node:child_process');
const manualSave=process.env.SULTAN_MANUAL_SNAPSHOT_SAVE==='1';
const {requireInteractiveWindows,runManualSave}=require('./native-snapshot-manual-save');
if(manualSave)requireInteractiveWindows();
const puppeteer=require('puppeteer-core');
const root=path.resolve(__dirname,'..');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const ud=fs.mkdtempSync(path.join(os.tmpdir(),'astra4-snapshot-'));
const server=http.createServer((req,res)=>{if(req.url==='/list.txt'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'});return res.end('! Controlled local smoke filter list\n||ads.native-snapshot.localhost^\n')}res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});res.end('<!doctype html><meta charset=utf-8><title>Astra4 controlled snapshot</title><style>html,body{margin:0;width:100%;height:100%;background:repeating-linear-gradient(90deg,#d02030 0px 8px,#1657ac 8px 16px,#219750 16px 24px)}</style>');});
async function waitFor(get,label,timeout=30000){const end=Date.now()+timeout;let lastError;while(Date.now()<end){try{const result=await get();if(result)return result}catch(err){lastError=String(err.message||err)}await delay(200)}throw Error('Timed out: '+label+(lastError?' (last error: '+lastError+')':''))}
(async()=>{
 let app,browser,logs='';
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  const url=`http://127.0.0.1:${server.address().port}/snapshot.html`;
  const packaged=process.env.SULTAN_SMOKE_EXE;
  const electron=packaged?path.resolve(packaged):require('electron');
  if(packaged&&!fs.statSync(electron).isFile())throw Error('Missing unpacked packaged executable');
  console.log('NATIVE CROP TARGET '+(packaged?'packaged':'source'));
  // Dedicated test profile and loopback CDP; don't modify installed app or user data.
  // Keep the existing CI port; use an ephemeral local port for the manual lane
  // so an already-running unrelated debugger on 9341 cannot be mistaken for this fixture.
  const debug=manualSave?await new Promise((resolve,reject)=>{
    const listener=require('node:net').createServer();
    listener.once('error',reject);
    listener.listen(0,'127.0.0.1',()=>{const port=listener.address().port;listener.close(err=>err?reject(err):resolve(port));});
  }):9341;
  app=spawn(electron,[...(packaged?[]:[root]),'--disable-gpu','--remote-debugging-port='+debug,'--user-data-dir='+ud],{env:{...process.env,SULTAN_SKIP_TOUR:'1',SULTAN_FAKE_UPDATE:'verification-only',SULTAN_FILTER_LISTS:`http://127.0.0.1:${server.address().port}/list.txt`},stdio:['ignore','pipe','pipe']});
  app.stdout.on('data',d=>logs+=d);app.stderr.on('data',d=>logs+=d);
  browser=await waitFor(()=>puppeteer.connect({browserURL:'http://127.0.0.1:'+debug,defaultViewport:null,protocolTimeout:15000}),'native Electron CDP',60000);
  console.log('NATIVE ENGINE '+await browser.version());
  const getPage=async f=>(await browser.pages()).find(p=>p.url().includes(f));
  const lock=await waitFor(()=>getPage('lock.html'),'fresh profile lock');
  await waitFor(()=>lock.evaluate(()=>document.readyState!=='loading'&&typeof setupMode!=='undefined'&&setupMode===true&&document.querySelector('#go')?.textContent==='Create password'&&!document.querySelector('#pw2-wrap')?.hidden&&!document.querySelector('#go')?.disabled),'lock form ready');
  console.log('NATIVE LOCK READY');
  const lockErrors=[];
  lock.on('pageerror',err=>{lockErrors.push(err.message);console.error('NATIVE LOCK PAGE ERROR '+err.message)});
  await lock.bringToFront();
  // Real password setup through the visible UI in this fresh disposable profile.
  await lock.evaluate(()=>document.querySelector('#pw').focus());
  await lock.keyboard.type('snapshot-test-1');
  await lock.keyboard.press('Enter');
  assert.equal(await lock.evaluate(()=>document.activeElement.id),'pw2','repeat password focus');
  await lock.keyboard.type('snapshot-test-1');
  const entered=await lock.evaluate(()=>({first:document.querySelector('#pw').value.length,repeat:document.querySelector('#pw2').value.length,match:document.querySelector('#pw').value===document.querySelector('#pw2').value,setup:setupMode}));
  assert.deepEqual(entered,{first:15,repeat:15,match:true,setup:true},'fresh profile fields populated');
  await lock.keyboard.press('Enter').catch(err=>console.log('NATIVE SUBMIT TARGET '+err.message));
  let lastStatus='';
  const main=await waitFor(async()=>{
    const shell=await getPage('index.html');if(shell)return shell;
    const still=await getPage('lock.html');
    if(still){const status=await still.evaluate(()=>({subtitle:document.querySelector('#subtitle')?.textContent,error:document.querySelector('#error')?.textContent,disabled:document.querySelector('#go')?.disabled,setup:setupMode}));
      const label=JSON.stringify(status);if(label!==lastStatus){lastStatus=label;console.log('NATIVE SETUP STATUS '+label)}
      if(status.error)console.error('NATIVE SETUP ERROR '+status.error);
    }else console.log('NATIVE targets '+JSON.stringify((await browser.pages()).map(p=>p.url().split('/').pop())));
    return null;
  },'trusted shell',90000);
  assert.deepEqual(lockErrors,[]);
  console.log('NATIVE SHELL READY');const errors=[];main.on('pageerror',err=>errors.push(err.message));
  await waitFor(()=>main.evaluate(()=>typeof current==='function'&&!!current()?.view),'active guest');
  await main.bringToFront();
  await main.evaluate(u=>current().view.loadURL(u).catch(()=>{}),url);
  await waitFor(async()=>await main.evaluate(()=>current().view.executeJavaScript('document.title'))==='Astra4 controlled snapshot','guest load');console.log('NATIVE GUEST LOADED');
  // Genuine native snapshot IPC on a controlled live HTTP guest. Verify exact crop against native pixels.
  const raw=await waitFor(()=>main.evaluate(async()=>{
    const view=current().view;const uri=await window.sultan.snapshot(view.getWebContentsId(),'tile');if(!uri)return null;
    const im=new Image();im.src=uri;await im.decode();if(im.width<20||im.height<20)return null;
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
    const data=Array.from(ctx.getImageData(3,5,16,12).data);
    const colors=[...new Set(Array.from({length:192},(_,i)=>data.slice(i*4,i*4+4).join(',')))];
    const expectedColors=['208,32,48,255','22,87,172,255','33,151,80,255'];
    if(colors.filter(v=>expectedColors.includes(v)).length<2)return null;
    return {width:im.width,height:im.height,data,colors};
  }),'native patterned capture');
  console.log('NATIVE CAPTURE '+JSON.stringify({width:raw.width,height:raw.height,colors:raw.colors}));
  await main.bringToFront();await main.evaluate(()=>{const b=document.getElementById('btn-snapshot');if(!b||b.hidden||b.disabled)throw Error('Snapshot toolbar command unavailable');b.focus()});assert.equal(await main.evaluate(()=>document.activeElement.id),'btn-snapshot');await main.keyboard.press('Enter');
  await waitFor(()=>main.evaluate(()=>!!document.querySelector('.snapshot[open]')),'snapshot dialog open');console.log('NATIVE DIALOG OPEN');
  // Focus the first choice via the normal modal autofocus, then navigate and press Enter.
  await main.keyboard.press('Tab');assert.equal(await main.evaluate(()=>document.activeElement.textContent),await main.evaluate(()=>T('Select region')));
  await main.keyboard.press('Enter');await waitFor(()=>main.evaluate(()=>!!document.querySelector('.shot-coordinate input')),'native crop coordinates',15000);console.log('NATIVE FIELDS READY');
  assert.deepEqual(await main.evaluate(()=>[...document.querySelectorAll('.shot-coordinate input')].map(e=>e.labels[0].textContent.trim())),['X1 (px)','Y1 (px)','X2 (px)','Y2 (px)']);
  const enter=async v=>{await main.keyboard.down('Control');try{await main.keyboard.press('a')}finally{await main.keyboard.up('Control')}await main.keyboard.type(String(v))};
  await enter(raw.width+1);assert.equal(await main.evaluate(()=>document.activeElement.getAttribute('aria-invalid')),'true');assert.equal(await main.evaluate(()=>document.querySelector('.shot-actions button').disabled),true);
  for(const [i,v] of [19,17,3,5].entries()){
    assert.equal(await main.evaluate(i=>document.activeElement===document.querySelectorAll('.shot-coordinate input')[i],i),true,'focus coordinate '+i);await enter(v);await main.keyboard.press('Tab');
  }
  assert.equal(await main.evaluate(()=>document.activeElement.textContent),await main.evaluate(()=>T('OK')));
  await main.keyboard.press('Enter');await waitFor(()=>main.evaluate(()=>!document.querySelector('.shot-coordinate')&&document.querySelector('.shot-stage canvas')?.width===16),'native crop committed');
  const crop=await main.evaluate(()=>{const c=document.querySelector('.shot-stage canvas');return {width:c.width,height:c.height,pixels:Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data),focus:document.activeElement.textContent===T('Pen')}});
  assert.equal(crop.width,16);assert.equal(crop.height,12);assert.equal(crop.focus,true);assert.deepEqual(crop.pixels,raw.data,'every RGBA component equals real captured native guest tile');
  if(manualSave){
    await runManualSave(main,crop,waitFor);assert.deepEqual(errors,[]);
    console.log('PASS native snapshot keyboard capture 16x12 all 192 RGBA pixels, invalid field, focus and manual native Save');
  }else{
  await main.keyboard.press('Escape');await waitFor(()=>main.evaluate(()=>!document.querySelector('.snapshot')),'native dialog closed');assert.deepEqual(errors,[]);
  console.log('PASS native snapshot keyboard capture 16x12 all 192 RGBA pixels, invalid field, focus and Escape');
  }
 }catch(err){console.error(err.stack||err);console.error(logs.slice(-6000));process.exitCode=1;}
 finally{if(browser)browser.disconnect();if(app&&!app.killed){const done=new Promise(r=>app.once('exit',r));app.kill();await Promise.race([done,delay(5000)]);}server.close();try{fs.rmSync(ud,{recursive:true,force:true,maxRetries:5,retryDelay:500})}catch(err){console.error('test profile cleanup',err.message);process.exitCode=1;}}
})().catch(err=>{console.error(err);process.exitCode=1;});
