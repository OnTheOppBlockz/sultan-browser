// node test/mini-player-keyboard-focus-audit.js <Chromium path>
// Test-only accessibility review of pending media key activation and source loss.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {installUIStubs}=require('./appearance');
const {LANGUAGES}=require('../i18n-core');
async function run(browser){
  const results=[];
  for(const lang of ['en-US','de','ar','he']){
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.setOfflineMode(true);
      await page.setViewport({width:860,height:520,deviceScaleFactor:1.25});
      await page.evaluateOnNewDocument(installUIStubs,lang,lang==='en-US'?{}:require('../i18n/'+lang+'.json'),LANGUAGES);
      await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
      await page.waitForSelector('.tab-select');
      await page.evaluate(()=>{
        newTab();newTab();
        window.sources=tabs.filter(t=>t.id!==activeId);
        window.calls=[];window.replies=[];
        sources.forEach((t,i)=>{
          t.title='Track '+(i+1);t.playing=true;t.tabMuted=false;t.view.live=true;
          t.view.isCurrentlyAudible=()=>t.view.live;t.view.isAudioMuted=()=>false;
          t.view.executeJavaScript=()=>new Promise(resolve=>{calls.push(i);replies.push({resolve,tab:t});});
        });
        scanMini();
      });
      const snapshot=async phase=>{
        const state=await page.evaluate(async()=>{
          await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
          const active=document.activeElement,focus=active===document.body?'document':active.id||active.tagName;
          return {focus,inMini:['mp-play','mp-title','mp-next'].includes(focus),
            hidden:miniEl.hidden,disabled:miniPlay.disabled,title:miniPlay.title};
        });
        return {lang,phase,...state};
      };
      await page.waitForSelector('#mp-play',{visible:true});
      await page.focus('#mp-play');await page.keyboard.press('Enter');
      await page.waitForFunction(()=>calls.length===1);
      const pending=await snapshot('pending keyboard Play/Pause');
      results.push({...pending,pass:pending.inMini});
      await page.evaluate(()=>{const r=replies.shift();r.tab.view.live=false;r.resolve('paused');});
      await page.waitForFunction(()=>!miniPlay.disabled&&miniPlay.title===T('Play'));
      const settled=await snapshot('settled keyboard Play/Pause');
      results.push({...settled,pass:settled.inMini});
      await page.focus('#mp-next');
      await page.evaluate(()=>{sources[1].tabMuted=true;scanMini();});
      const next=await snapshot('Next disappears, one source remains');
      results.push({...next,pass:next.focus==='mp-play'});
      await page.focus('#mp-play');
      await page.evaluate(()=>{sources[0].tabMuted=true;scanMini();});
      const gone=await snapshot('last source disappears while Play/Pause focused');
      results.push({...gone,pass:gone.hidden&&gone.focus!=='document'&&!gone.inMini});
      await page.evaluate(()=>{sources[0].tabMuted=false;sources[0].playing=true;sources[0].view.live=true;miniPaused.delete(sources[0].view);scanMini();});
      await page.waitForSelector('#mp-play',{visible:true});
      await page.focus('#mp-play');await page.keyboard.press('Enter');
      await page.waitForFunction(()=>calls.length===2);
      await page.focus('#url');
      await page.evaluate(()=>{const r=replies.shift();r.tab.view.live=false;r.resolve('paused');});
      await page.waitForFunction(()=>!miniPlay.disabled);
      const external=await snapshot('late response after user moves to address bar');
      results.push({...external,pass:external.focus==='url'});
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  console.log(JSON.stringify({kind:'Chromium synthetic services',results},null,2));
  if(results.some(r=>!r.pass))throw Error(results.filter(r=>!r.pass).map(r=>r.lang+' '+r.phase+' focus='+r.focus).join('; '));
}
module.exports=run;
if(require.main===module)(async()=>{if(!process.argv[2])throw Error('Provide Chromium executable');const browser=await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});try{await run(browser);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
