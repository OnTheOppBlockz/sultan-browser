// node test/mini-player-labels-browser.js <Chromium path>
// Actual DOM Translation/MutationObservers and simulated media/Electron IPC.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {installUIStubs}=require('./appearance');
const {LANGUAGES}=require('../i18n-core');
async function run(browser){
  for(const lang of ['en-US','de','ar']){
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.setOfflineMode(true);
      await page.setViewport({width:860,height:520});
      await page.evaluateOnNewDocument(installUIStubs,lang,lang==='en-US'?{}:require('../i18n/'+lang+'.json'),LANGUAGES);
      await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
      await page.waitForSelector('.tab-select');
      const checks=await page.evaluate(async()=>{
        const titles=['Keep history · موسيقى音楽','Search history · 東京'];
        newTab();newTab();
        const others=tabs.filter(t=>t.id!==activeId);
        others.forEach((t,i)=>{
          t.title=titles[i];
          t.view.isCurrentlyAudible=()=>true;
          t.view.isAudioMuted=()=>false;
        });
        const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        function names(action, index){
          const title=document.getElementById('mp-title');
          return [
            miniPlay.ariaLabel===T(action)+' · '+titles[index],
            title.ariaLabel===T('Go to it')+' · '+titles[index],
            title.querySelector('span').textContent===titles[index],
            miniNext.ariaLabel===T('Mini player')+' · '+T('Next (Enter)')+' · '+titles[1-index]
          ];
        }
        scanMini();await settle();
        const playing=names('Pause',0);
        miniPaused.set(miniSrc.view,{url:miniSrc.url,at:Date.now()});
        scanMini();await settle();
        const paused=names('Play',0);
        miniNext.click();await settle();
        const switched=names('Pause',1);
        toolbarEditor.apply(['mp-play']);scanMini();await settle();
        return {playing,paused,switched,custom:names('Pause',1)};
      });
      console.log(lang,checks);
      for(const [state,values] of Object.entries(checks))assert.deepEqual(values,[true,true,true,true],lang+' '+state);
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
}
module.exports=run;
if(require.main===module)(async()=>{
  const browser=await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
