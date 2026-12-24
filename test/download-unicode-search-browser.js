// node test/download-unicode-search-browser.js <Chromium path>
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
    for(const d of [
      {id:1,name:'Cafe\u0301.pdf'}, {id:2,name:'Résumé.pdf'},
      {id:3,name:'A\u030Angstro\u0308m.txt',path:'C:/downloads/renamed.txt'},
      {id:4,name:'page.bin',pageTitle:'Crème brûlée'},
      {id:5,name:'İSTANBUL.txt'}, {id:6,name:'Istanbul.txt'},
      {id:7,name:'ＡＢＣ.txt'}
    ])testEvents.onDownload({...d,state:'completed',total:20,received:20,started:d.id});
    testEvents.onHotkey('downloads');
  });
  const input='#drawer input[type=search]';
  await page.waitForSelector('.download-list .dl');
  await page.focus(input);
  const ids=()=>page.$$eval('.download-list .dl',nodes=>nodes.map(n=>Number(n.dataset.download)));
  async function search(query,expected){
    await page.$eval(input,(n,value)=>{n.value=value;n.dispatchEvent(new Event('input',{bubbles:true}));},query);
    assert.deepEqual(await ids(),expected,lang+' '+query);
    assert(await page.$eval(input,n=>document.activeElement===n));
  }
  await search('café',[1]);
  assert.equal(await page.$eval('.dl .name',n=>n.textContent),'Cafe\u0301.pdf');
  await search('Re\u0301sume\u0301',[2]);
  await search('resume',[]);
  assert(await page.$('.download-list .empty'));
  await search('ÅNGSTRÖM',[3]);
  await search('renamed',[3]);
  await search('Cre\u0300me bru\u0302le\u0301e',[4]);
  await search('abc',[]);
  if(lang==='tr'){
    await search('I\u0307STANBUL',[5]);
    await search('istanbul',[5]);
    await search('ıstanbul',[6]);
  }
  await search('',[7,6,5,4,3,2,1]);
  assert.deepEqual(errors,[]);
  console.log('PASS '+lang+' canonical search, original names, exact accents, focus');
 }finally{await page.close();}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
 try{for(const lang of ['en-US','tr'])await run(browser,lang);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
