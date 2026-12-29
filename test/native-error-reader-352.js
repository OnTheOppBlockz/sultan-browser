// NOT RUN in actual Chromium/Electron: runtime binary and puppeteer-core unavailable.
'use strict';
// In a full draft checkout, copy into test/. PART=1..32
// CHROMIUM=/path/to/chrome node test/native-error-reader-352.js. Synthetic local data.
// Pages: live local error page + extracted Reader CSS fixture (not live IPC/Readability).
const {spawn,spawnSync}=require('node:child_process');
if(!process.argv.includes('--child')){
 const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',detached:process.platform!=='win32'});
 const timer=setTimeout(()=>{if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{};process.exitCode=1;},57000);
 child.on('exit',(c,s)=>{clearTimeout(timer);process.exitCode||=c||(s?1:0)});child.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1});return;
}
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{pathToFileURL}=require('node:url'),pp=require('puppeteer-core');
const root=path.resolve(__dirname,'..'),base=pathToFileURL(root+'/').href;
const names=['Trace','Crimson','Magenta','Azure','Cyan','Toxic','Amber','Ice'],looks=['trace','trace light','dark','light'];
const part=Number(process.env.PART||1);assert(part>=1&&part<=32);assert(process.env.CHROMIUM);
const look=looks[Math.floor((part-1)/8)],accent=names[(part-1)%8],mode='pages';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-style-352-')),file=path.join(temp,'fixture.html');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let b;
 try{
  b=await pp.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox','--disable-background-networking','--disable-sync','--no-default-browser-check','--no-first-run']});
  const p=await b.newPage();await p.setViewport({width:800,height:720});await p.setRequestInterception(true);
  p.on('request',r=>/^(file:|data:|about:)/.test(r.url())?r.continue():r.abort());

   await p.evaluateOnNewDocument(()=>{window.sultanPage={i18n:()=>({lang:'en',dict:{}}),cert:()=>false}});
   // Read the eight real accent values using the local theme module on a fixture.
   fs.writeFileSync(file,'<!doctype html><script src="'+base+'theme.js"></script>');
   await p.goto(pathToFileURL(file).href);const colors=await p.evaluate(n=>window.SultanTheme.ACCENTS.find(a=>a.name===n),accent);
   await p.goto(base+'error.html?'+new URLSearchParams({look,a:colors.color,o:colors.on,c:'-105',u:'https://fixture.test/',calm:'1'}));
   await sleep(900);
   assert(await p.$eval('#retry',e=>!e.hidden));
   const page=await p.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth,rect:document.querySelector('main').getBoundingClientRect().toJSON()}));
   assert(page.scroll<=page.w+1 && page.rect.width>0);
   if(process.env.EVIDENCE){fs.mkdirSync(process.env.EVIDENCE,{recursive:true});await p.screenshot({path:path.join(process.env.EVIDENCE,'error-'+part+'.png')});}
   const src=fs.readFileSync(path.join(root,'reader.js'),'utf8'),css=src.split('sheet.replaceSync(`')[1].split('`);')[0];
   const theme=['trace','light','dark','sepia'][Math.floor((part-1)/8)], palette={trace:['#000000','#f5f5f5'],dark:['#16141c','#e6e1ee'],light:['#fbfaf7','#1d1b22'],sepia:['#f4ecd8','#3b3024']},body='<div class="wrap" data-theme="'+theme+'" style="background:'+palette[theme][0]+';color:'+palette[theme][1]+'"><div class="bar"><button>A−</button><select><option>Georgia</option></select><button>A+</button></div><main><article><h1>Local reading fixture</h1><div class="by">Writer</div><div class="body"><p>Text <a href="#x">link</a></p><blockquote>Quotation</blockquote><pre>'+('word '.repeat(60))+'</pre></div></article></main></div>';
   fs.writeFileSync(file,'<!doctype html><style>'+css+'</style>'+body);await p.goto(pathToFileURL(file).href);await sleep(900);
   const result=await p.evaluate(()=>({bar:getComputedStyle(document.querySelector('.bar')).backgroundColor,articleAnimation:getComputedStyle(document.querySelector('article')).animationName,scroll:document.querySelector('main').scrollWidth,width:document.querySelector('main').clientWidth}));
   assert.equal(result.articleAnimation,'none');assert(result.scroll<=result.width+1);console.log(JSON.stringify({look,accent,error:page,readerTheme:theme,reader:result}));
 }finally{if(b)await b.close();fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
