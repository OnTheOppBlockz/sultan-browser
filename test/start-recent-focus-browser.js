// node test/start-recent-focus-browser.js <Chrome path> [--all-languages | --baseline]
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
const {CODES}=require('../i18n-core');
const row=(id,title='Same title')=>({id,title,host:'fixture.example'});
async function run(browser,languages){
  const failed=[];
  for(const lang of languages){
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.setViewport({width:480,height:320});
      const dict=lang==='en-US'?{}:require('../i18n/'+lang+'.json');
      await page.evaluateOnNewDocument((lang,dict)=>{window.sultanPage={i18n:()=>({lang,dict})};},lang,dict);
      const url=pathToFileURL(path.resolve(process.env.START_FIXTURE_ROOT||path.join(__dirname,'..'),'start.html'));
      url.hash=encodeURIComponent(JSON.stringify({w:'none',motion:'off',d:[{title:'Other tile',url:'https://other.example/'}]}));
      await page.goto(url.href);await page.waitForSelector('#dials a');
      assert.equal(await page.evaluate(()=>document.documentElement.lang),lang);
      await page.evaluate(()=>{window.reopenActions=[];addEventListener('message',e=>{if(e.data?.sultanStart==='reopen')window.reopenActions.push(e.data.value);});});
      const update=closed=>page.evaluate(closed=>window.dispatchEvent(new CustomEvent('sultan-start-list',{detail:{closed}})),closed);
      const focus=i=>page.evaluate(i=>document.querySelectorAll('#recent button')[i].focus(),i);
      const active=()=>page.evaluate(()=>{const e=document.activeElement;return [...document.querySelectorAll('#recent button')].indexOf(e);});
      const cases=[
        ['stable-id',async()=>{
          await update([row(1),row(2)]);await focus(1);
          await update([row(2,'New name'),row(3),row(1)]);
          assert.equal(await active(),0,'focused stable ID moves with entry');
          assert.equal(await page.evaluate(()=>document.activeElement.title),'New name');
          await page.keyboard.press('Enter');
          await page.waitForFunction(()=>window.reopenActions.length===1);
          assert.deepEqual(await page.evaluate(()=>window.reopenActions),[2],'keyboard reopens the exact stable ID');
        }],
        ['neighbor-empty',async()=>{
          await update([row(1),row(2),row(3)]);await focus(1);
          await update([row(1),row(3)]);
          assert.equal(await active(),1,'nearest survivor');
          assert.equal(await page.evaluate(()=>{const b=document.activeElement.getBoundingClientRect();return b.bottom>0&&b.top<innerHeight;}),true,'focused survivor visible');
          await update([]);assert.equal(await page.evaluate(()=>document.querySelector('#recent').hidden&&document.activeElement.matches('form input')),true,'empty list falls back to search');
        }],
        ['external',async()=>{
          await page.focus('form input');await update([row(1)]);await update([]);
          assert.equal(await page.evaluate(()=>document.activeElement.matches('form input')),true);
          await page.focus('#dials a');await update([row(2)]);await update([]);
          assert.equal(await page.evaluate(()=>document.activeElement.matches('#dials a')),true);
        }],
      ];
      for(const [name,check] of cases){
        try{await check();console.log('PASS recent focus '+lang+' '+name);}
        catch(error){failed.push(lang+' '+name+': '+error.message);console.error('FAIL recent focus '+lang+' '+name+': '+error.message);}
      }
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
  assert.deepEqual(failed,[]);
}
(async()=>{
  const langs=process.argv.includes('--all-languages')?CODES:process.argv.includes('--baseline')?['en-US']:['en-US','de','ar'];
  const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try{await run(browser,langs);}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
