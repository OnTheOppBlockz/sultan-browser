// node test/download-clear-overlap-browser.js <Chromium path>
const assert=require('node:assert/strict');
const path=require('node:path');
const puppeteer=require('puppeteer-core');
const {pathToFileURL}=require('node:url');
const {installUIStubs}=require('./appearance');
const {LANGUAGES}=require('../i18n-core');
async function run(browser){
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  try{
    await page.evaluateOnNewDocument(installUIStubs,'en-US',{},LANGUAGES);
    await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
    await page.waitForSelector('#tabs .tab-select');
    await page.bringToFront();
    await page.evaluate(()=>{
      for(const [id,name,state] of [[1,'first.bin','completed'],[2,'second.bin','cancelled'],[3,'active.bin','progressing']])
        downloadsList.set(id,{id,name,state,total:40,received:1,started:Date.now()});
      window.forgetCalls=[];
      window.forgetResolvers=[];
      window.sultan.downloadAction=(id,action)=>new Promise(resolve=>{
        forgetCalls.push([id,action]); forgetResolvers.push(resolve);
      });
    });
    await page.click('#btn-downloads');
    const search='#drawer input[type=search]', clear='.download-list .row.end button';
    const row=id=>'.dl[data-download="'+id+'"]';
    const remove=id=>row(id)+' [data-action="forget"]';
    await page.waitForSelector(clear);
    await page.type(search,'first');
    await page.waitForSelector(remove(1));
    await page.click(clear);
    await page.click(remove(1));
    assert.deepEqual(await page.evaluate(()=>forgetCalls),[[1,'forget']]);
    await page.evaluate(()=>forgetResolvers[0](true));
    await page.waitForSelector('.download-list .empty');
    assert.deepEqual(await page.evaluate(()=>[...downloadsList.keys()]),[2,3]);
    await page.$eval(search,input=>{input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));});
    await page.waitForSelector(remove(2));
    await page.click(remove(2));
    await page.click(clear);
    assert.deepEqual(await page.evaluate(()=>forgetCalls),[[1,'forget'],[2,'forget']]);
    await page.evaluate(()=>forgetResolvers[1](true));
    await page.waitForFunction(()=>downloadsList.size===1);
    await page.waitForSelector(row(3));
    assert.equal(await page.$(clear),null);
    assert.deepEqual(await page.evaluate(()=>[...downloadsList.keys()]),[3]);
    assert.notEqual(await page.$eval('#toast',n=>n.textContent),'Not available.');
    assert.deepEqual(errors,[]);
    console.log('PASS filtered Clear/Remove overlap in both orders; active row retained');
  }finally{await page.close();}
}
(async()=>{const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
