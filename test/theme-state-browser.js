// Real Chromium localStorage and computed CSS; no application or user profile.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const puppeteer=require('puppeteer-core');
const source=fs.readFileSync(process.env.THEME_FIXTURE||path.resolve(__dirname,'../theme.js'));
const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.url==='/theme.js'){res.setHeader('Content-Type','text/javascript');return res.end(source);}
  res.setHeader('Content-Type','text/html');
  res.end(req.url==='/seed'?'<!doctype html><title>Seed</title>':'<!doctype html><title>Theme fixture</title><script src="/theme.js"></script>');
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const root='http://127.0.0.1:'+server.address().port;
  let browser;const failed=[];
  try{
    browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const boot=async(index,custom)=>{
      await page.goto(root+'/seed');await page.evaluate((index,custom)=>{localStorage.clear();localStorage.setItem('sultan-trace','done');localStorage.setItem('sultan-theme',index);if(custom)localStorage.setItem('sultan-theme-custom',custom);},index,custom);
      await page.goto(root+'/theme');
    };
    const state=()=>page.evaluate(()=>{const t=window.SultanTheme,style=getComputedStyle(document.documentElement);return {saved:t.saved(),custom:t.ACCENTS[8].color,accent:style.getPropertyValue('--accent').trim(),on:style.getPropertyValue('--on-accent').trim(),count:t.ACCENTS.length};});
    const cases=[
      ['invalid-boot',async()=>{
        for(const value of ['Infinity','-Infinity','1.5','-2.2','NaN','garbage','','9007199254740992']){
          await boot(value);const x=await state();
          assert.deepEqual([x.saved,x.accent],[0,'#fa1e4e'],'malformed stored index '+value);
        }
      }],
      ['valid-persistence',async()=>{
        await boot('8','#ABCDEF');let x=await state();assert.deepEqual([x.saved,x.accent,x.custom,x.count],[8,'#abcdef','#abcdef',14]);
        const actual=await page.evaluate(()=>{const t=SultanTheme,seen=[];for(let i=0;i<t.ACCENTS.length;i++){t.save(i);t.apply(t.ACCENTS[t.saved()]);seen.push([t.saved(),getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()===t.ACCENTS[i].color]);}t.setCustom('#123456');t.save(8);return {seen,wrap:[t.clamp(-1),t.clamp(14)]};});
        assert.deepEqual(actual.seen,Array.from({length:14},(_,i)=>[i,true]));assert.deepEqual(actual.wrap,[13,0]);
        await page.reload();x=await state();assert.deepEqual([x.saved,x.accent,x.custom],[8,'#123456','#123456']);
      }],
      ['invalid-arguments',async()=>{
        await boot('8','#ABCDEF');
        const result=await page.evaluate(()=>{const t=SultanTheme;return {clamps:[Infinity,NaN,2.5,'1.5',null,[],{},Symbol('bad')].map(v=>t.clamp(v)),custom:[null,123,['#123456'],{toString:()=> '#123456'},'#xyzxyz'].map(v=>t.setCustom(v)),color:t.ACCENTS[8].color};});
        assert.deepEqual(result,{clamps:Array(8).fill(0),custom:Array(5).fill(false),color:'#abcdef'});
      }],
    ];
    for(const [name,check] of cases){
      errors.length=0;try{await check();assert.deepEqual(errors,[]);console.log('PASS theme state '+name);}
      catch(e){failed.push(name+': '+e.message);console.error('FAIL theme state '+name+': '+e.message);}
    }
    await page.close();assert.deepEqual(failed,[]);
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1;});
