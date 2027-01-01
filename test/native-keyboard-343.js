// NATIVE NOT RUN: explicit physical chord sequencing is unverified in Electron.
'use strict';
// Native keyboard probe. PART=1 (address/find/tabs), 2 (favorite/downloads/settings),
// 3 (lock/unlock). All interaction after fixture setup uses keys; no mouse.
// Outputs actual chord counts and shell focus details, not screen-reader speech.
// Uses local synthetic pages only. Each part has a hard 57-second watchdog.
const {spawn,spawnSync}=require('node:child_process');
if(!process.argv.includes('--child')){
  const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',detached:process.platform!=='win32'});
  const timer=setTimeout(()=>{console.error('57s keyboard deadline');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL');}catch{}process.exitCode=1;},57000);
  child.on('exit',(c,s)=>{clearTimeout(timer);process.exitCode||=c||(s?1:0);});
  child.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1;});return;
}
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
if(process.platform==='linux'&&process.getuid?.()===0)delete process.env.TEST_SANDBOX;
const {start,sleep}=require('./app');
const part=Number(process.env.PART||1);assert([1,2,3].includes(part));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-keyboard-343-')),library=path.join(dir,'library.json'),pw='fixture-keyboard-343!';
fs.writeFileSync(library,JSON.stringify({scriptlets:[],redirects:[]}));
fs.writeFileSync(path.join(dir,'settings.json'),JSON.stringify({idleMinutes:0,animations:'off'}));
const server=http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end('<title>Local keyboard fixture</title><p>needle needle</p><form><label>User <input autocomplete="username"></label><label>Password <input type="password" autocomplete="current-password"></label><button>Submit</button></form>');});
let app,page,keys=0,typed=0;
const {pressChord}=require('./native-keyboard-chord-350');
async function key(k){await pressChord(page.keyboard,k);keys++;}
async function type(t){await page.keyboard.type(t);typed+=t.length;}
async function focused(selector){return page.evaluate(s=>document.activeElement?.matches(s),selector);}
async function tabTo(selector,max=120){
  for(let i=0;i<max;i++){if(await focused(selector))return;await key('Tab');}
  assert.fail('Keyboard did not reach '+selector);
}
async function menu(){
  await key('Control+l');await tabTo('#crest');await key('Enter');
  await page.waitForSelector('#gxmenu',{visible:true,timeout:4000});
  assert(await focused('#gxmenu [role=menuitem]'),'Menu focus must enter');
}
async function menuItem(label){
  await menu();await key('Home');
  const count=await page.$$eval('#gxmenu [role=menuitem]',nodes=>nodes.filter(n=>n.offsetWidth).length);
  for(let i=0;i<count;i++){
    if(await page.evaluate(label=>document.activeElement?.querySelector('span')?.textContent===label,label)){
      await key('Enter');return;
    }
    await key('ArrowDown');
  }
  assert.fail('Menu did not reach '+label);
}
async function task(name,fn){
  keys=typed=0;let failure;
  try{await fn();}catch(e){failure=e;}
  let focus=null;try{focus=await page.evaluate(()=>{const e=document.activeElement,s=getComputedStyle(e),b=e.getBoundingClientRect();return {id:e.id,tag:e.tagName,role:e.getAttribute('role'),name:e.getAttribute('aria-label')||e.getAttribute('title')||'',outline:s.outlineStyle,focusVisible:e.matches(':focus-visible'),insideViewport:b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight};});}catch{}
  console.log(JSON.stringify({name,keys,typed,focus,result:failure?'FAIL':'PASS',error:failure?.message}));
  if(failure)throw failure;
}
async function address(url){
  await key('Control+l');assert(await focused('#url'),'Ctrl+L must focus address');
  await type(url);await key('Enter');
  await page.waitForFunction(url=>safeUrl(current().view)===url,{timeout:5000},url);
  await sleep(900);
}
(async()=>{
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const site='http://127.0.0.1:'+server.address().port+'/';
    app=await start(dir,{env:{SULTAN_RESOURCES:library}});
    await app.find('lock.html');await sleep(900);
    page=await app.unlock(pw,true);await sleep(900);
    if(part===1){
      await task('Open local site',()=>address(site));
      await task('Menu navigation and new tab',async()=>{
        await menu();await key('ArrowDown');await key('Home');assert(await focused('#gxmenu .gm-item:first-of-type'),'Home returns to first menu action');
        await key('Escape');await page.waitForSelector('#gxmenu',{hidden:true,timeout:4000});assert(await focused('#crest'),'Escape restores menu opener');
        const before=await page.evaluate(()=>tabs.length);
        await menuItem('New tab');await page.waitForFunction(n=>tabs.length===n+1,{timeout:4000},before);
        await key('Control+w');await page.waitForFunction(n=>tabs.length===n,{timeout:4000},before);
        await address(site);
      });
      await task('Find in page',async()=>{await key('Control+f');await page.waitForSelector('#find-input',{visible:true,timeout:4000});assert(await focused('#find-input'));await type('needle');await key('Enter');await page.waitForFunction(()=>document.querySelector('#find-count').textContent.trim().length>0,{timeout:4000});await key('Escape');await page.waitForSelector('#findbar',{hidden:true,timeout:4000});});
      await page.evaluate(()=>{while(tabs.length<20)newTab('about:blank',{quiet:true});for(let i=0;i<tabs.length;i++)tabs[i].title='Keyboard fixture '+i;});await sleep(900);
      await task('Switch among 20 tabs',async()=>{await key('Control+Space');await page.waitForSelector('#tabsearch-input',{visible:true,timeout:4000});assert(await focused('#tabsearch-input'));await type('Keyboard fixture 17');await page.waitForSelector('#tabsearch-list [role=option]',{visible:true,timeout:4000});await key('Enter');await page.waitForFunction(()=>current().title==='Keyboard fixture 17',{timeout:4000});});
    }
    if(part===2){
      await address(site);
      await task('Save and open favorite',async()=>{await key('Control+d');await page.waitForFunction(url=>favorites.some(f=>f.url===url),{timeout:4000},site);await page.evaluate(url=>newTab(url),site+'other');await sleep(900);await key('Control+k');await page.waitForSelector('.palette input',{visible:true,timeout:4000});await type('Local keyboard fixture');await page.waitForSelector('#command-results [role=option]',{visible:true,timeout:4000});await key('Enter');await page.waitForFunction(url=>safeUrl(current().view)===url,{timeout:4000},site);});
      await page.evaluate(()=>downloadsList.set(42,{id:42,name:'Fixture.zip',filename:'Fixture.zip',received:5,total:10,state:'progressing',started:Date.now(),speed:1}));
      await task('Inspect download',async()=>{await key('Control+j');await page.waitForSelector('.download-list .dl',{visible:true,timeout:4000});await tabTo('.download-list .dl [data-action=pause]');await key('Escape');await page.waitForSelector('#drawer',{hidden:true,timeout:4000});});
      await task('Menu QR dialog, focus, Escape and safe Enter',async()=>{
        await menuItem('QR code');await page.waitForSelector('#page-qr',{visible:true,timeout:4000});
        assert(await focused('#modal-close'),'Dialog takes focus');await key('Tab');assert(await focused('#modal-close'),'Tab must stay in a one-control dialog');
        await key('Shift+Tab');assert(await focused('#modal-close'),'Reverse Tab must stay inside');
        await key('Escape');await page.waitForSelector('#modal',{hidden:true,timeout:4000});assert(await focused('#crest'),'Escape restores menu opener');
        await menuItem('QR code');await page.waitForSelector('#page-qr',{visible:true,timeout:4000});
        await key('Enter');await page.waitForSelector('#modal',{hidden:true,timeout:4000});assert(await focused('#crest'),'Safe Enter closes and restores focus');
      });
      await task('Reach look settings and change animation',async()=>{await key('Control+l');await tabTo('#btn-settings');await key('Enter');await page.waitForSelector('.settings-layout',{visible:true,timeout:4000});await tabTo('.settings-filter');await type('Animations');await page.waitForSelector('.settings-results select',{visible:true,timeout:4000});await tabTo('.settings-results select');await key('Home');await key('Enter');await page.waitForFunction(()=>settings.animations==='full',{timeout:4000});await key('Escape');await page.waitForSelector('#modal',{hidden:true,timeout:4000});assert(await focused('#btn-settings'),'Settings restores opener');});
    }
    if(part===3){
      await task('Lock and unlock with keyboard',async()=>{await key('Control+Shift+x');page=await app.find('lock.html');await sleep(900);await tabTo('#pw',20);await type(pw);await key('Enter');page=await app.find('index.html');await page.waitForFunction(()=>typeof tabs!=='undefined'&&tabs.length>0,{timeout:6000});});
    }
    assert.equal(app.errors.length,0,app.errors.join('; '));
  }finally{if(app)await app.kill().catch(()=>{});server.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
