// PART=bookmarks|logins|error|cancel|small node test/native-welcome-import.js
// Actual shell clicks, disposable profile. --self-check checks fixture bytes only.
// SULTAN_DIALOG_PATH bypasses platform picker; cancel uses a delayed test-only main-process dialog response.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const parts=['bookmarks','logins','error','cancel','small'];
const fixture=(dir,part)=>{
 const file=path.join(dir,part==='logins'?'logins.csv':'bookmarks.html');
 const bms=Array.from({length:10},(_,i)=>'<DT><A HREF="https://fixture'+i+'.example.test/">Local bookmark '+i+'</A>').join('\n');
 const csv='name,url,username,password\n'+Array.from({length:10},(_,i)=>'Fixture,https://fixture'+i+'.example.test/,fake'+i+'@example.test,local-only-'+i).join('\n')+'\n';
 fs.writeFileSync(file,part==='logins'?csv:part==='error'?'not a bookmarks file':'<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<TITLE>Bookmarks</TITLE>\n<DL><p>\n'+bms+'\n</DL><p>\n');
 const hook=path.join(dir,'cancel-dialog.cjs');
 fs.writeFileSync(hook,"const M=require('module'),load=M._load;M._load=function(n,...r){const x=load.call(this,n,...r);if(n==='electron'&&x.dialog&&!x.dialog.cancelFixture){x.dialog.cancelFixture=true;x.dialog.showOpenDialog=async()=>{await new Promise(r=>setTimeout(r,1100));return {canceled:true,filePaths:[]};};}return x;};\n");
 return {file,hook};
};
async function run(){
 const part=process.env.PART||'bookmarks';assert(parts.includes(part));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-welcome-328-'));let s, timer;
 try{
  if(process.argv.includes('--self-check')){
   for(const name of parts){const f=fixture(dir,name),data=fs.readFileSync(f.file,'utf8');if(name==='logins')assert.equal(data.trim().split('\n').length,11);else if(name==='error')assert.equal(data,'not a bookmarks file');else assert.equal((data.match(/<DT><A /g)||[]).length,10);}
   console.log('PASS five disposable fixtures (not native)');return;
  }
  const {start,sleep}=require('./app'),f=fixture(dir,part);
  const env=part==='cancel'?{SULTAN_DIALOG_PATH:'',NODE_OPTIONS:'--require "'+f.hook.replace(/\\/g,'/')+'"'}:{SULTAN_DIALOG_PATH:f.file};
  timer=setTimeout(()=>{if(s)s.kill().catch(()=>{});},53000);
  s=await start(path.join(dir,'profile'),{env});
  const m=await s.unlock('local-welcome-fixture-328!',true);
  const wait=(fn,...args)=>m.waitForFunction(fn,{timeout:8500},...args);
  async function button(label,parent='#modal'){
   await wait((label,parent)=>[...document.querySelectorAll(parent+' button')].some(b=>b.textContent.trim()===label&&!b.disabled&&b.getClientRects().length),label,parent);
   await sleep(400);
   const h=await m.evaluateHandle((label,parent)=>[...document.querySelectorAll(parent+' button')].find(b=>b.textContent.trim()===label&&!b.disabled&&b.getClientRects().length),label,parent);
   try{assert(h.asElement());await h.asElement().click();}finally{await h.dispose();}
  }
  if(part==='small'){
   const session=await m.createCDPSession();const {windowId}=await session.send('Browser.getWindowForTarget');
   await session.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});
   await session.send('Browser.setWindowBounds',{windowId,bounds:{width:512,height:364}});await sleep(700);
  }
  await m.click('#btn-settings');await m.waitForSelector('[data-category="about"]',{visible:true});await sleep(400);await m.click('[data-category="about"]');await button('Show the welcome guide');
  await m.waitForSelector('.tour-import-actions',{visible:true});await sleep(400);
  const control=part==='logins'?'.tour-import-actions button:nth-of-type(2)':'.tour-import-actions button:first-child';
  const status=part==='logins'?1:0;
  assert.equal(await m.$$eval('.tour-import-actions button',b=>b.length),2);
  if(part==='small'){
   const geometry=await m.$eval('.tour-import-actions',e=>({scroll:e.scrollWidth,width:e.clientWidth,viewport:innerWidth}));
   assert(geometry.viewport<=600,'small-window resize not applied');assert(geometry.scroll<=geometry.width+2,'horizontal overflow');
   await m.focus(control);await m.keyboard.press('Enter');
  }else await m.click(control);
  if(part==='cancel'){
   await wait(()=>[...document.querySelectorAll('.tour-import-actions button')].every(b=>b.disabled));
   await wait(()=>[...document.querySelectorAll('.tour-import-actions button')].every(b=>!b.disabled));
   assert.equal(await m.$$eval('.tour-import-status',a=>a[0].textContent),'');
  }else if(part==='error'){
   await wait(()=>document.querySelector('.tour-import-status').textContent!=='Loading…'&&document.querySelector('.tour-import-status').textContent.length>0);
   assert.match(await m.$eval('.tour-import-status',e=>e.textContent),/bookmarks file|damaged|couldn.t be read|Could not save/i);
   assert(!await m.$eval('.tour-import-status',e=>e.textContent.includes('✓')));
  }else{
   await wait(i=>document.querySelectorAll('.tour-import-status')[i].textContent.includes('✓ Imported · 10'),status);
   if(part==='logins')assert.match(await m.$$eval('.tour-import-status',e=>e[1].textContent),/plain text/);
   else assert.equal(await m.evaluate(()=>favorites.filter(f=>/^https:\/\/fixture\d+\.example\.test\//.test(f.url||'')).length),10);
   await m.click(control);await wait(i=>document.querySelectorAll('.tour-import-status')[i].textContent.includes('Nothing new to import'),status);
  }
  assert.equal(s.errors.length,0,s.errors.join('\n'));console.log('PASS native welcome '+part);
 }finally{clearTimeout(timer);if(s)await s.quit().catch(()=>s.kill());fs.rmSync(dir,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
