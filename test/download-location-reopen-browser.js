// node test/download-location-reopen-browser.js <Chromium path>
const assert=require('node:assert/strict');
const path=require('node:path');
const puppeteer=require('puppeteer-core');
const {pathToFileURL}=require('node:url');
const {installUIStubs}=require('./appearance');
const {LANGUAGES}=require('../i18n-core');
async function run(browser,delayedRead){
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.evaluateOnNewDocument(installUIStubs,'en-US',{},LANGUAGES);
  await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
  await page.waitForSelector('#tabs .tab-select');
  await page.bringToFront();
  await page.evaluate(()=>{
    window.pref={folder:'/old',ask:true}; window.commands=[];
    window.deferRead=false;
    window.sultan.downloadLocation=command=>{
      commands.push(command);
      if(command==='read'){
        if(deferRead){
          deferRead=false;
          const snapshot={...pref};
          return new Promise(resolve=>{window.finishRead=()=>resolve(snapshot);});
        }
        return Promise.resolve({...pref});
      }
      return new Promise(resolve=>{window.finishChoose=value=>{pref=value;resolve({...pref});};});
    };
  });
  const group='.download-location',choose=group+' button:first-child',status=group+' [role=status]';
  const search='#modal input[type=search]';
  await page.evaluate(()=>{settings.settingsCategory='downloads';openModal('Settings',renderSettings);});
  await page.waitForFunction(sel=>{const b=document.querySelector(sel);return b&&!b.disabled;},{},choose);
  await page.click(choose);
  await page.evaluate(delayed=>{
    window.oldGroup=document.querySelector('.download-location');
    closeModal();
    deferRead=delayed;
    settings.settingsCategory='downloads';openModal('Settings',renderSettings);
  },delayedRead);
  await page.waitForFunction(()=>document.querySelector('.download-location')&&document.querySelector('.download-location')!==oldGroup);
  if(!delayedRead){
    await page.waitForFunction(sel=>document.querySelector(sel)?.textContent==='/old',{},status);
  }else await page.waitForFunction(()=>typeof finishRead==='function');
  await page.focus(search);
  await page.evaluate(()=>finishChoose({folder:'/new',ask:false}));
  if(delayedRead)await page.evaluate(()=>finishRead());
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent==='/new',{},status);
  assert(await page.$eval(group+' input',b=>!b.checked&&!b.disabled));
  assert(await page.$eval(search,n=>document.activeElement===n));
  assert.deepEqual(await page.evaluate(()=>commands),['read','choose','read','read']);
  assert.deepEqual(errors,[]);
  console.log('PASS '+(delayedRead?'late old read':'idle reopened group')+' location reconciliation, search focus');
 }finally{await page.close();}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
 try{for(const delayed of [false,true])await run(browser,delayed);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
