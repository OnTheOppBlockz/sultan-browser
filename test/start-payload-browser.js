// node test/start-payload-browser.js <Chrome path> [--all-languages | --baseline]
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
const {CODES}=require('../i18n-core');
const payload=value=>encodeURIComponent(JSON.stringify(value));
async function run(browser,langs){
  const failed=[];
  for(const lang of langs){
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.setViewport({width:800,height:600});
      const dict=lang==='en-US'?{}:require('../i18n/'+lang+'.json');
      await page.evaluateOnNewDocument((lang,dict)=>{window.sultanPage={i18n:()=>({lang,dict})};},lang,dict);
      const url=pathToFileURL(path.resolve(process.env.START_FIXTURE_ROOT||path.join(__dirname,'..'),'start.html'));
      const launch=async hash=>{
        await page.goto('about:blank');
        url.hash=hash;await page.goto(url.href);
      };
      const state=()=>page.evaluate(()=>{
        const root=document.documentElement,css=getComputedStyle(root);
        return {lang:root.lang,clock:root.dataset.clockLayout,tile:root.dataset.tileSize,pattern:root.dataset.pattern,accent:css.getPropertyValue('--accent').trim(),on:css.getPropertyValue('--on-accent').trim(),add:!!document.querySelector('#dials button.add'),search:document.activeElement?.matches('form input')};
      });
      const appear=detail=>page.evaluate(detail=>dispatchEvent(new CustomEvent('sultan-appearance',{detail})),detail);
      const valid={a:['#101010','#202020','#ffffff'],clockLayout:'inline',tileSize:'large',w:'orbit',motion:'off'};
      const cases=[
        ['invalid-launch',async()=>{
          for(const hash of ['', '%AA','no-json',payload(null),payload(false),payload([]),payload('text')]){
            await launch(hash);const x=await state();
            assert.deepEqual([x.lang,x.clock,x.tile,x.pattern,x.add],[lang,'classic','auto','',true],'invalid/non-object fragment uses usable defaults '+hash);
          }
        }],
        ['live-invalid',async()=>{
          await launch(payload(valid));await page.focus('form input');
          const before=await state();
          assert.deepEqual([before.lang,before.clock,before.tile,before.pattern,before.accent,before.on],[lang,'inline','large','orbit','#101010','#ffffff']);
          for(const detail of [null,false,[],'invalid']){
            await appear(detail);assert.deepEqual(await state(),before,'non-record live detail ignored');
          }
        }],
        ['accent-fallback',async()=>{
          await launch(payload(valid));await page.focus('form input');
          await appear({a:['#ffffff','#eeeeee'],clockLayout:'compact',tileSize:'small',w:'weave',motion:'off'});
          let x=await state();assert.deepEqual([x.accent,x.on,x.pattern,x.clock,x.tile,x.search],['#ffffff','#000000','weave','compact','small',true]);
          await appear({a:['#101010','#222222',[]],w:'weave',motion:'off'});
          x=await state();assert.deepEqual([x.accent,x.on],['#101010','#ffffff']);
          await appear({a:[['#ffffff'],'#222222','#000000'],w:'weave',motion:'off'});
          assert.deepEqual([(await state()).accent,(await state()).on],['#101010','#ffffff']);
          await appear({a:['#bbbbbb','#999999','#123456'],w:'weave',motion:'off'});
          assert.deepEqual([(await state()).accent,(await state()).on],['#bbbbbb','#123456']);
        }],
      ];
      for(const [name,check] of cases){
        errors.length=0;
        try{await check();assert.deepEqual(errors,[],'no script errors');console.log('PASS start payload '+lang+' '+name);}
        catch(error){failed.push(lang+' '+name+': '+error.message);console.error('FAIL start payload '+lang+' '+name+': '+error.message);}
      }
    }finally{await page.close();}
  }
  assert.deepEqual(failed,[]);
}
(async()=>{
  const langs=process.argv.includes('--all-languages')?CODES:process.argv.includes('--baseline')?['en-US']:['en-US','de','ar'];
  const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try{await run(browser,langs);}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
