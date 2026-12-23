// node test/download-keyboard-focus-audit.js <Chromium path>
// Independent audit of focus when Open when finished is awaiting an IPC reply.
// A failure is an audit finding, not proof of an integrated or native failure.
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
      await page.waitForSelector('#tabs .tab-select');
      await page.evaluate(()=>{
        window.actions=[];window.replies=[];
        window.sultan.downloadAction=(id,action)=>new Promise(resolve=>{actions.push([id,action]);replies.push(resolve);});
        window.photo=(patch={})=>{testEvents.onDownload({id:5,name:'synthetic.png',state:'progressing',canOpenAfter:true,openAfter:false,received:1,total:40,...patch});if(panelName==='downloads')panelRedraw();};
        photo();testEvents.onHotkey('downloads');
      });
      const row='.dl[data-download="5"]',option=row+' [data-action="open-after"]',search='#drawer input[type=search]';
      await page.waitForSelector(option);
      const snapshot=async phase=>{
        const state=await page.evaluate(async({row,option,search})=>{
          await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
          const active=document.activeElement,transfer=document.querySelector(row),control=document.querySelector(option);
          return {inDrawer:document.getElementById('drawer').contains(active),
            focus:active===document.body?'document':active===transfer?'row':active===document.querySelector(search)?'search':active?.dataset.action||active?.id||active?.tagName,
            sameRow:!!transfer?.contains(active),checked:control?.checked??null,disabled:control?.disabled??null};
        },{row,option,search});
        results.push({lang,phase,...state});return state;
      };
      await page.focus(option);
      await page.evaluate(()=>{window.initialFocus=document.activeElement;photo({received:2});});
      const bytes=await snapshot('byte progress');
      bytes.pass=bytes.sameRow&&bytes.focus==='open-after'&&await page.evaluate(()=>initialFocus===document.activeElement);
      results.at(-1).pass=bytes.pass;
      await page.keyboard.press('Space');
      await page.waitForFunction(()=>actions.length===1);
      const pending=await snapshot('pending keyboard activation');
      results.at(-1).pass=pending.inDrawer;
      await page.evaluate(()=>photo({paused:true,received:3}));
      const redraw=await snapshot('pending pause redraw');
      results.at(-1).pass=redraw.inDrawer;
      await page.evaluate(()=>replies.shift()(true));
      await page.waitForFunction(()=>{const el=document.querySelector('[data-action="open-after"]');return el&&!el.disabled;});
      const settled=await snapshot('successful IPC');
      results.at(-1).pass=settled.inDrawer;
      await page.focus(option);await page.keyboard.press('Space');await page.waitForFunction(()=>actions.length===2);
      await page.focus(search);await page.evaluate(()=>replies.shift()(false));
      await page.waitForFunction(()=>{const el=document.querySelector('[data-action="open-after"]');return el&&!el.disabled;});
      const reject=await snapshot('rejection after user moves to search');
      results.at(-1).pass=reject.focus==='search';
      await page.focus(option);await page.evaluate(()=>photo({state:'completed',canOpenAfter:false}));
      const completed=await snapshot('completion while eligible control focused');
      results.at(-1).pass=completed.focus==='row';
      // Exact IPC intent belongs to #132's dedicated reliability test; this audit
      // focuses on keyboard retention even on the pre-fix main.
      assert.equal(await page.evaluate(()=>actions.length),2);
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  console.log(JSON.stringify({kind:'Chromium synthetic services',results},null,2));
  const failures=results.filter(r=>!r.pass);if(failures.length)throw Error(failures.map(f=>f.lang+' '+f.phase+' focus='+f.focus).join('; '));
}
module.exports=run;
if(require.main===module)(async()=>{if(!process.argv[2])throw Error('Provide Chromium executable');const browser=await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});try{await run(browser);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
