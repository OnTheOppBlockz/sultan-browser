'use strict';
// PART=1..16 node test/native-layout-342.js; optional EVIDENCE=/tmp/342-after.
// Run identical cases baseline/candidate. Native shell, synthetic entries only,
// no real sign-ins or external site navigation. Part watchdog <=57s.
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
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {start,sleep}=require('./app');
const parts=[[683,728],[800,600],[960,1040],[500,728]].flatMap(([w,h])=>[100,150].flatMap(scale=>['de','ar'].map(lang=>({w,h,scale,lang}))));
const part=Number(process.env.PART||1);assert(parts[part-1]);
const {w,h,scale,lang}=parts[part-1], tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-layout-342-'));
fs.writeFileSync(path.join(tmp,'settings.json'),JSON.stringify({idleMinutes:0,startPage:'sultan',language:lang,animations:'off'}));
let app;
const library=path.join(tmp,'library.json');fs.writeFileSync(library,JSON.stringify({scriptlets:[],redirects:[]}));
const watchdog=setTimeout(()=>{app?.app.kill('SIGKILL');console.error('57 s deadline');process.exit(1);},57000);
const evidence=process.env.EVIDENCE;
const out=[];
(async()=>{
try {
  app=await start(tmp,{env:{SULTAN_RESOURCES:library}});
  const lock=await app.find('lock.html');await lock.setViewport({width:w,height:h});await sleep(900);
  if(evidence){fs.mkdirSync(evidence,{recursive:true});await lock.screenshot({path:path.join(evidence,`part-${part}-lock.png`)});}
  let page=await app.unlock('layout-342-fixture!',true);await sleep(900);
  await page.setViewport({width:w,height:h});
  await page.evaluate(async scale=>{
    visual.shellScale=String(scale);applyShellScale();document.documentElement.dataset.motion='off';
    for(let i=0;i<19;i++)newTab('about:blank',{quiet:true});
    favorites=await window.sultan.vaultAdd({title:'Sehr langer Testtitel / عنوان اختبار طويل للغاية',url:'http://127.0.0.1:1/local-342'});
    await window.sultan.loginsSave({url:'http://127.0.0.1:1/',username:'layout-fixture-only',password:'layout-test-password!'});
    history.unshift({title:'Sehr langer Verlaufeintrag / عنوان سجل طويل',url:'http://127.0.0.1:1/history-342',at:Date.now()});
    downloadsList.set(42,{id:42,name:'Sehr-langer-Dateiname-342.zip',filename:'Sehr-langer-Dateiname-342.zip',received:50,total:100,state:'progressing',started:Date.now(),speed:1});
  },scale);await sleep(900);
  async function measure(name,selector){
    await page.waitForSelector(selector,{visible:true,timeout:4000});
    const result=await page.evaluate(({name,selector})=>{
      const root=document.querySelector(selector);
      const screen={w:innerWidth,h:innerHeight};
      const stage=document.querySelector('.stage').getBoundingClientRect();
      const bounds=root.getBoundingClientRect();
      const controls=[...root.querySelectorAll('button,input,select,[role=button],[role=menuitem]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible');
      const issues=[];
      const visible=controls.filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>=0&&r.top<=screen.h;});
      for(const e of visible){
        const r=e.getBoundingClientRect(), label=e.id||e.getAttribute('aria-label')||e.textContent.trim().slice(0,40);
        const s=getComputedStyle(e);
        // Intentional tab strip scroll/ellipsis and native select dropdowns are not horizontal page overflow.
        if(e.closest('.tabs,.bm-strip'))continue;
        if(r.left<-1||r.right>screen.w+1)issues.push(['outside',label]);
        if(e.matches('button')&&e.textContent.trim()&&s.textOverflow!=='ellipsis'&&e.scrollWidth>e.clientWidth+2) issues.push(['clipped-action-text',label]);
      }
      for(let i=0;i<visible.length;i++)for(let j=i+1;j<visible.length;j++){
        const a=visible[i],b=visible[j];if(a.contains(b)||b.contains(a)||a.closest('.tabs')||b.closest('.tabs'))continue;
        const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
        // Intentional address field overlays are visually checked separately.
        if(a.closest('.url-frame')&&b.closest('.url-frame'))continue;
        if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>3&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>3)
          issues.push(['overlap',a.id||a.className,b.id||b.className]);
      }
      return {name,screen,lang:document.documentElement.lang,dir:document.documentElement.dir,
        stageArea:(stage.width*stage.height)/(screen.w*screen.h),stageWidth:stage.width/screen.w,
        rootOverflow:Math.max(0,root.scrollWidth-root.clientWidth),bounds:{left:bounds.left,right:bounds.right},issues};
    },{name,selector});
    out.push(result);console.log(JSON.stringify(result));
    if(evidence){fs.mkdirSync(evidence,{recursive:true});await page.screenshot({path:path.join(evidence,`part-${part}-${name}.png`)});}
  }
  await measure('toolbar','.toolbar');await measure('sidebar','.sidebar');
  await page.focus('#crest');await page.keyboard.press('Enter');await measure('menu','#gxmenu');await page.keyboard.press('Escape');
  // Keyboard activation keeps focus handling in the app rather than mutating panel visibility.
  for(const id of ['btn-history','btn-downloads','btn-favs','btn-logins','btn-settings']){
    await page.focus('#'+id);await page.keyboard.press('Enter');
    const ready={'btn-history':'.history-controls','btn-downloads':'.download-list','btn-favs':'.bm-manager','btn-logins':'.login-row','btn-settings':'.settings-layout'}[id];
    await page.waitForSelector(ready,{visible:true,timeout:4000});
    await measure(id,id==='btn-settings'?'#modal .card':'#drawer');
    await page.keyboard.press('Escape');
    await page.waitForSelector(id==='btn-settings'?'#modal':'#drawer',{hidden:true,timeout:4000});
  }
  await page.evaluate(()=>HOTKEYS['palette']());await measure('palette','.palette');await page.keyboard.press('Escape');
  await page.evaluate(()=>HOTKEYS['find']());await measure('find','#findbar');await page.keyboard.press('Escape');
  // Synthetic visual prompt only, not a permission grant or an IPC test.
  await page.evaluate(()=>{const b=document.getElementById('permbar');b.hidden=false;document.getElementById('permbar-text').textContent='Sehr lange Berechtigungsabfrage / طلب إذن طويل للغاية';});
  await measure('permission','#permbar');
  await page.evaluate(()=>{document.getElementById('permbar').hidden=true;});
  // Shell forced-colours emulation is not a physical Windows screen reader.
  const cdp=await page.createCDPSession();
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
  await page.focus('#btn-settings');await page.keyboard.press('Tab');await measure('forced-colors','.sidebar');
  const toolbar=out.find(x=>x.name==='toolbar');
  assert.equal(toolbar.screen.w,w);assert.equal(toolbar.screen.h,h);
  assert.equal(toolbar.lang,lang);assert.equal(toolbar.dir,lang==='ar'?'rtl':'ltr');
  assert(toolbar.stageArea>=2/3,'Page occupation: '+toolbar.stageArea);
  assert(out.every(x=>x.rootOverflow<=2&&x.issues.length===0),JSON.stringify(out.filter(x=>x.rootOverflow>2||x.issues.length)));
  assert.equal(app.errors.length,0,app.errors.join('; '));
}finally{if(app)await app.kill().catch(()=>{});fs.rmSync(tmp,{recursive:true,force:true});clearTimeout(watchdog);}
})().catch(err=>{console.error(err);process.exitCode=1;});
