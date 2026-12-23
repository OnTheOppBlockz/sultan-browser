// Native Windows Chrome DOM, with synthetic IME events. No actual OS IME or preferences IPC claim.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {installUIStubs}=require('./appearance');
const {LANGUAGES}=require('../i18n-core');
async function run(browser,lang){
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.setOfflineMode(true);
  await page.setViewport({width:860,height:520});
  await page.evaluateOnNewDocument(installUIStubs,lang,lang==='en-US'?{}:require('../i18n/'+lang+'.json'),LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page.waitForSelector('.tab-select');await page.bringToFront();
  await page.click('#btn-settings');await page.waitForSelector('.settings-layout .settings-filter');
  const result=await page.evaluate(()=>{
   const field=document.querySelector('.settings-filter');
   const active=()=>document.querySelector('.settings-nav [aria-current]')?.dataset.category||'';
   const select=id=>document.querySelector('[data-category='+id+']').click();
   const input=(el,value,composing)=>{el.value=value;el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:composing}));};
   const key=el=>{const e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,isComposing:false});el.dispatchEvent(e);return !e.defaultPrevented&&document.activeElement===el};
   select('look');
   const label=document.querySelector('#settings-downloads h3').textContent.toLocaleLowerCase(SULTAN_LANG);
   field.focus();input(field,label,false);
   // Multiple earlier categories may legitimately match; require the correct result to remain visible.
   const localeMatch=!document.querySelector('#settings-downloads').hidden&&document.querySelector('#settings-downloads h3').getClientRects().length>0;
   input(field,'',false);select('look');field.focus();
   const area=document.querySelector('.settings-results');area.scrollTop=70;const before=area.scrollTop;
   field.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
   input(field,'zz-nonexistent-xyz',true);
   const flagged=active()==='look'&&area.scrollTop===before;
   input(field,'zz-nonexistent-xyz',false);
   const unflagged=active()==='look'&&area.scrollTop===before;
   const enter=key(field);
   field.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
   const commit=active()===''&&area.querySelector(':scope > .settings-status').textContent===T('No matches');
   input(field,'',false);
   const recovery=active()==='look'&&area.scrollTop===before;
   select('shortcuts');const shortcuts=document.querySelector('.shortcut-filter');shortcuts.focus();
   const rows=()=>document.querySelectorAll('#settings-shortcuts .keys .row:not([hidden])').length;
   const n=rows();shortcuts.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
   input(shortcuts,'zz-nonexistent-xyz',false);
   const shortcutPreedit=n>0&&rows()===n;
   const shortcutEnter=key(shortcuts);
   shortcuts.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
   const shortcutCommit=rows()===0;input(shortcuts,'',false);
   return {localeMatch,flagged,unflagged,enter,commit,recovery,shortcutPreedit,shortcutEnter,shortcutCommit,shortcutRecovery:rows()===n};
  });
  assert.deepEqual(errors,[]);
  console.log('IME_DOM',lang,JSON.stringify(result));return Object.values(result).every(Boolean);
 }finally{await page.close()}
}
(async()=>{const browser=await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true,args:['--lang=en-US']});
 try{const results=[];for(const lang of ['en-US','de','tr','ar','he','ja'])results.push(await run(browser,lang));console.log('IME_DOM_PASS',results.filter(Boolean).length+'/6');assert(results.every(Boolean));}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
