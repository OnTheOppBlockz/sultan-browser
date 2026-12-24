'use strict';
// Real Chromium keyboard-focused bookmark bar replay, isolated from other panel owners.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
const {installUIStubs}=require('./appearance');
const {LANGUAGES}=require('../i18n-core');
const index=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
const a='https://example.test/a',b='https://example.test/b',c='https://example.test/c';
const link=(url,title='Same')=>({url,title});
const folder=(title='Same')=>({type:'folder',id:'focus-folder',title});
async function run(browser,lang){
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(10000);
  const draw=items=>page.evaluate(items=>{favorites=items;refreshStartPage();},items);
  const focused=sel=>page.evaluate(sel=>document.activeElement.matches(sel),sel);
  async function tabTo(sel){
    for(let i=0;i<160;i++){if(await focused(sel))return;await page.keyboard.press('Tab');}
    assert.fail(lang+': cannot reach '+sel+' by Tab');
  }
  const check=async(sel,name)=>{assert(await focused(sel),lang+': '+name);console.log('PASS  bookmark bar '+lang+' '+name);};
  try{
    await page.setViewport({width:860,height:520});
    await page.setOfflineMode(true);
    const dict=lang==='en-US'?{}:require('../i18n/'+lang+'.json');
    await page.evaluateOnNewDocument(installUIStubs,lang,dict,LANGUAGES);
    await page.goto(index);
    await page.waitForSelector('.tab-select');
    await page.evaluate(()=>{settings.bookmarksBar=true;});
    await draw([link(a),link(b),folder()]);
    const bar='#bookmark-bar',byUrl=u=>bar+' button[title="'+u+'"]';
    await page.waitForSelector(byUrl(b),{visible:true});
    await tabTo(byUrl(b));
    await draw([folder('Renamed folder'),link(a),link(b,'Renamed saved')]);
    await check(byUrl(b),'url-reorder');
    await tabTo(bar+' button[title="Renamed folder"]');
    await draw([link(a),link(b),folder('Moved folder')]);
    await check(bar+' button[title="Moved folder"]','folder-rename');
    await draw([link(a),link(b)]);
    await check(byUrl(b),'neighbor');
    await draw([]);
    await check(bar+' .bm-home','home');
    await tabTo('#url');
    await draw([link(c)]);
    await check('#url','external');
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
(async()=>{
  const executablePath=process.argv[2]||process.env.CHROME_PATH;
  if(!executablePath)throw Error('Provide Chrome or Chromium executable path.');
  const browser=await puppeteer.launch({executablePath,headless:true,pipe:true});
  try{for(const lang of ['en-US','de','ar'])await run(browser,lang);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
