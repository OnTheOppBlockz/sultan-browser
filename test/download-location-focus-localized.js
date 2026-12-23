// node test/download-location-focus-browser.js <Chromium path>
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const { pathToFileURL } = require('node:url');
const { installUIStubs } = require('./appearance');
const { LANGUAGES } = require('../i18n-core');

async function run(browser, lang) {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  try {
    const dict=lang==='en-US'?{}:require('../i18n/'+lang+'.json');
    await page.evaluateOnNewDocument(installUIStubs,lang,dict,LANGUAGES);
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    await page.bringToFront();
    await page.evaluate(()=>{
      window.sultan.downloadLocation=command=>{
        if(command==='read') return Promise.resolve({folder:'',ask:true});
        return new Promise((resolve,reject)=>{window.settleLocation=resolve;window.rejectLocation=reject;window.locationCommand=command;});
      };
    });
    const group='.download-location', choose=group+' button:first-child', reset=group+' button:last-child', ask=group+' input';
    const search='#drawer input[type=search]';
    await page.click('#btn-downloads');
    await page.waitForFunction(sel=>{const b=document.querySelector(sel);return !!b&&!b.disabled;},{},choose);
    const active=sel=>page.$eval(sel,b=>document.activeElement===b);
    async function start(sel,key,command) {
      await page.focus(sel);
      await page.keyboard.press(key);
      assert(await active(group),lang+' '+command+' pending group focus');
      assert(await page.$eval(group,el=>el.getAttribute('role')==='group' && !!el.getAttribute('aria-label') && [...el.querySelectorAll('button,input')].every(b=>b.disabled)));
      assert.equal(await page.$eval(group,el=>el.getAttribute('aria-label')),dict.Folder||'Folder',lang+' exact localized group name');
      assert.equal(await page.evaluate(()=>locationCommand),command);
    }
    await start(choose,'Enter','choose');
    await page.evaluate(()=>settleLocation({folder:'/fixture',ask:true}));
    await page.waitForFunction(sel=>document.activeElement===document.querySelector(sel),{},choose);
    await start(ask,'Space','automatic');
    await page.evaluate(()=>settleLocation({folder:'/fixture',ask:false}));
    await page.waitForFunction(sel=>document.activeElement===document.querySelector(sel),{},ask);
    assert(await page.$eval(ask,b=>!b.checked));
    await start(reset,'Enter','reset');
    await page.evaluate(()=>settleLocation({folder:'',ask:true}));
    await page.waitForFunction(sel=>document.activeElement===document.querySelector(sel),{},choose);
    assert(await page.$eval(reset,b=>b.disabled));
    await start(choose,'Enter','choose');
    await page.evaluate(()=>rejectLocation(Error('fixture')));
    await page.waitForFunction(sel=>document.activeElement===document.querySelector(sel),{},choose);
    await start(choose,'Enter','choose');
    await page.focus(search);
    await page.evaluate(()=>settleLocation({folder:'/fixture',ask:true}));
    await page.waitForFunction(sel=>!document.querySelector(sel).disabled,{},ask);
    assert(await active(search),lang+' late reply stole focus');
    assert.deepEqual(errors,[]);
    console.log('PASS '+lang+' location preferences: choose, ask, reset, reject, no focus theft');
  } finally { await page.close(); }
}
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try { for(const lang of ['en-US','de','ar']) await run(browser,lang); }
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
