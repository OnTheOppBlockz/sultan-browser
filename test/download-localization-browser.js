// node test/download-localization-browser.js <Chromium path>
const assert=require('node:assert/strict');
const path=require('node:path');
const puppeteer=require('puppeteer-core');
const {pathToFileURL}=require('node:url');
const {installUIStubs}=require('./appearance');
const {LANGUAGES}=require('../i18n-core');
async function run(browser,lang){
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  const dict=lang==='en-US'?{}:require('../i18n/'+lang+'.json');
  await page.evaluateOnNewDocument(installUIStubs,lang,dict,LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  await page.bringToFront();
  await page.evaluate(()=>{
    for(const [id,name] of [[1,'report-2026.pdf'],[2,'تقرير ٢٠٢٦.pdf']])
      testEvents.onDownload({id,name,state:'progressing',received:50,total:100,speed:0});
    testEvents.onHotkey('downloads');
  });
  const row=id=>'.dl[data-download="'+id+'"]';
  await page.waitForSelector(row(1));
  assert.equal(await page.$eval('#drawer input[type=search]',n=>n.getAttribute('aria-label')),
    await page.evaluate(()=>T('Search ').trim()));
  for(const [id,name,dir] of [[1,'report-2026.pdf','ltr'],[2,'تقرير ٢٠٢٦.pdf','rtl']]){
    assert.deepEqual(await page.$eval(row(id)+' .name',n=>[n.textContent,n.dir,n.translate,getComputedStyle(n).direction]),[name,'auto',false,dir]);
    assert(await page.$eval(row(id),n=>n.getAttribute('aria-labelledby')===n.querySelector('.name').id &&
      n.querySelector('.prog').getAttribute('aria-labelledby')===n.querySelector('.name').id));
    const expected=await page.evaluate(l=>new Intl.NumberFormat(l,{style:'percent',maximumFractionDigits:0}).format(.5),lang);
    assert(await page.$eval(row(id)+' .meta',(n,p)=>n.textContent.endsWith(' · '+p),expected));
    assert.deepEqual(await page.$eval(row(id)+' .prog',n=>[n.getAttribute('aria-valuenow'),n.firstElementChild.style.width]),['50','50%']);
  }
  await page.focus(row(1)+' [data-action=pause]');
  await page.evaluate(async()=>{
    window.activePause=document.activeElement;
    testEvents.onDownload({id:1,name:'report-2026.pdf',state:'progressing',received:80,total:0,speed:0});
    await new Promise(requestAnimationFrame);
  });
  assert(await page.evaluate(()=>document.activeElement===activePause && activePause.isConnected));
  assert.equal(await page.$eval(row(1)+' .prog',n=>n.getAttribute('aria-valuenow')),null);
  assert.deepEqual(errors,[]);
  console.log('PASS '+lang+' localized percentage, numeric ARIA, search name and mixed-direction filenames');
 }finally{await page.close();}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
 try{for(const lang of ['de','ar','en-US'])await run(browser,lang);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
