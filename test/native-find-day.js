// JOBS-332, real Electron: PART=1..5 node test/native-find-day.js
// Run the same script on base and candidate to compare native observations/heap.
'use strict';
const assert = require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const {setTimeout:sleep}=require('node:timers/promises');
const {errorDetail}=require('./error-detail');

const modes=[['default',false,true],['whole',true,true],['single',false,false],['single-whole',true,false]];
const parts=[
  ['frame-same','frame-other'],
  ['details','form'],
  ['split','break'],
  ['accent','many'],
  ['change','switch'],
];
const part=Number(process.env.PART || 1);
assert(Number.isInteger(part) && part>=1 && part<=parts.length);
const fixtures={
  details:'<details><summary>readsummary</summary><p>hiddenanswer</p></details>',
  form:'<input value="inputvalue"><textarea>textareavalue</textarea><div contenteditable>editableword</div>',
  split:'<p>off<b>shore</b></p><p style="width:2ch;overflow-wrap:anywhere">wrappedword</p>',
  break:'<p>line<br>change</p>',
  accent:'<p>café</p><p>caf<b>e</b>\u0301</p><p>CAFÉ</p><p>cafe</p>',
  many:'<p>orbit</p>'.repeat(5000),
  change:'<p id="changes">orbit orbit</p>',
  switch:'<p>switchword switchword</p>',
};
const checks={
  'frame-same':[['frameword',0]],'frame-other':[['frameword',0]],
  details:[['readsummary',1],['hiddenanswer',0]],
  form:[['inputvalue',0],['textareavalue',0],['editableword',1]],
  split:[['offshore',1],['wrappedword',1]],
  break:[['line change',0],['linechange',0]],
  accent:[['café',3],['cafe\u0301',3],['cafe',1]],
  many:[['orbit',5000]],change:[['orbit',2]],switch:[['switchword',2]],
};
const serve=(req,res)=>{
  res.setHeader('content-type','text/html; charset=utf-8');
  const id=req.url.slice(1);
  if(id==='inner') return res.end('<!doctype html><p>frameword</p>');
  const text=id==='frame-same'?'<iframe src="/inner"></iframe>':
    id==='frame-other'?'<iframe src="http://localhost:'+server.address().port+'/inner"></iframe>':fixtures[id];
  if(!text){res.writeHead(404);return res.end();}
  res.end('<!doctype html><meta charset="utf-8"><title>Find fixture '+id+'</title><style>body{font:18px sans-serif}</style>'+text);
};
const server=http.createServer(serve);
async function wait(fn,label,ms=3500){
  const limit=Date.now()+ms; let last;
  do { try { const result=await fn(); if(result) return result; }catch(e){last=e;} await sleep(50); }while(Date.now()<limit);
  throw new Error('Timed out: '+label+(last?' ('+last.message+')':''));
}
async function inspector(page){
  const client=await page.createCDPSession();
  const ids=new Set();
  client.on('Runtime.executionContextCreated',({context})=>ids.add(context.id));
  client.on('Runtime.executionContextDestroyed',({executionContextId})=>ids.delete(executionContextId));
  client.on('Runtime.executionContextsCleared',()=>ids.clear());
  await client.send('Runtime.enable');
  return {
    async marks(){
      for(const contextId of ids){
        try {
          const {result}=await client.send('Runtime.evaluate',{contextId,returnByValue:true,expression:
            'typeof CSS!=="undefined"&&CSS.highlights&&CSS.highlights.has("sultan-current")?({marks:CSS.highlights.size,current:CSS.highlights.get("sultan-current").size,text:[...CSS.highlights.get("sultan-current")][0].toString(),held:globalThis.sultanMatch?.results?.length||0}):null'});
          if(result.value) return result.value;
        }catch{/* frame or context gone */}
      }
      return null;
    },
    async heap(){
      await client.send('HeapProfiler.collectGarbage');
      return (await client.send('Runtime.getHeapUsage')).usedSize;
    },
    close:()=>client.detach(),
  };
}
async function run(){
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  const base='http://127.0.0.1:'+server.address().port;
  if(process.argv.includes('--fixtures-only')){
    try{
      for(const id of parts.flat()){
        const result=await fetch(base+'/'+id);
        assert.equal(result.status,200);
        const html=await result.text();
        assert(html.includes('Find fixture '+id));
        if(id==='many')assert.equal(html.match(/<p>orbit<\/p>/g).length,5000);
        if(id==='frame-other')assert(html.includes('http://localhost:'));
      }
      assert.equal((await fetch(base+'/inner')).status,200);
      console.log('PASS 10 local HTTP fixtures + frame; no Electron launched');
      return;
    }finally{server.close();}
  }
  const {start}=require('./app');
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-find-332-'));
  let app, shell, fail=0;
  const limit=setTimeout(()=>{
    console.error('FAIL Part '+part+': 60-second deadline');
    app?.kill().catch(()=>{}).finally(()=>process.exit(1));
    if(!app) process.exit(1);
  },60000);
  try{
    app=await start(folder);
    shell=await app.unlock('find-local-only!',true);
    await sleep(400);
    const count=()=>shell.$eval('#find-count',n=>n.textContent);
    const query=async(q)=>{
      const begin=performance.now();
      await shell.evaluate(value=>{
        const i=document.querySelector('#find-input');
        i.value=value; i.dispatchEvent(new Event('input',{bubbles:true}));
      },q);
      const result=await wait(count,'final Find count');
      return {result,ms:Math.round((performance.now()-begin)*100)/100};
    };
    const next=async(direction=1)=>{
      const begin=performance.now();
      const pending=await shell.evaluate(dir=>{
        document.getElementById(dir>0?'find-next':'find-prev').click();
        return document.getElementById('find-count').textContent;
      },direction);
      const result=await wait(count,'step count');
      return {pending,result,ms:Math.round((performance.now()-begin)*100)/100};
    };
    for(const id of parts[part-1]){
      try{
        const url=base+'/'+id;
        await shell.evaluate(u=>{const old=tabs.map(t=>t.id);newTab(u);for(const id of old)closeTab(id);},url);
        const target=await app.browser.waitForTarget(t=>t.type()==='webview'&&t.url()===url,{timeout:5000});
        const page=await target.page();
        await wait(()=>page.evaluate(()=>document.readyState==='complete'),'page loaded');
        await sleep(700);
        const agent=await inspector(page);
        try{
          for(const [name,whole,all] of modes){
            if(id==='details') await page.evaluate(()=>document.querySelector('details').open=false);
            if(id==='change') await page.evaluate(()=>document.querySelector('#changes').textContent='orbit orbit');
            await shell.evaluate(()=>{document.querySelector('#url').focus();pageFind.open();});
            await wait(()=>shell.$eval('#findbar',b=>!b.hidden),'Find opened');
            await sleep(400);
            await shell.evaluate(([word,highlight])=>{
              const i=document.querySelector('#find-input');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));
              for(const [key,value] of [['case',false],['word',word],['all',highlight]]){
                const b=document.getElementById('find-'+key);
                if((b.getAttribute('aria-pressed')==='true')!==value)b.click();
              }
            },[whole,all]);
            // The default search opens a closed section by itself when it finds something in it
            await page.evaluate(()=>{const d=document.querySelector('details');if(d)d.open=false;});
            let heapBefore=null;
            if(id==='many') heapBefore=await agent.heap();
            for(const [q,expected] of checks[id]){
              const observed=await query(q);
              const custom=name!=='default';
              const marks=await agent.marks();
              const selection=await page.evaluate(()=>({selected:String(getSelection()),details:document.querySelector('details')?.open??null,focus:document.activeElement?.tagName}));
              console.log(JSON.stringify({id,mode:name,q,...observed,marks,selection}));
              if(custom){
                const noMatches=await shell.evaluate(()=>T('No matches'));
                assert.equal(observed.result,expected?'1 / '+expected:noMatches,id+' '+name+' '+q);
                if(expected){assert(marks,id+' '+name+' missing mark');assert.equal(marks.current,1);if(!all)assert.equal(marks.marks,1);}
              }
              if(id==='details'&&q==='hiddenanswer'&&custom){
                await page.evaluate(()=>document.querySelector('details').open=true);
                assert.equal((await query(q)).result,'1 / 1');
                await page.evaluate(()=>document.querySelector('details').open=false);
              }
            }
            if(id==='many'){
              const heapAfter=await agent.heap();
              const prev=await next(-1),forward=await next(1);
              console.log(JSON.stringify({id,mode:name,heapBefore,heapAfter,heapDelta:heapAfter-heapBefore,prev,forward}));
              if(name!=='default'){assert.equal(prev.pending,'');assert.equal(prev.result,'5000 / 5000');assert.equal(forward.result,'1 / 5000');}
            }
            if(id==='change'){
              const again=await next(); console.log(JSON.stringify({id,mode:name,again}));
              await page.evaluate(()=>document.querySelector('#changes').textContent='orbit orbit orbit');
              const stepped=await next();console.log(JSON.stringify({id,mode:name,stepped,marks:await agent.marks()}));
              assert.equal(stepped.pending,'');
              if(name!=='default')assert.equal(stepped.result,'1 / 3');
            }
            if(id==='switch'){
              await shell.evaluate(u=>{
                document.querySelector('#find-next').click();
                newTab(u);
              },base+'/split');
              await sleep(400);
              assert.equal(await shell.$eval('#findbar',b=>b.hidden),true);
              assert.equal(await count(),'');
              await shell.evaluate(u=>{
                const source=tabs.find(t=>t.view.getURL()===u);
                activate(source.id);for(const t of [...tabs])if(t!==source)closeTab(t.id);
                document.querySelector('#url').focus();pageFind.open();
              },url);
              await sleep(400);
            }
            await shell.focus('#find-input');await shell.keyboard.press('Escape');
            const focus=await shell.evaluate(()=>({hidden:document.querySelector('#findbar').hidden,focus:document.activeElement?.id}));
            console.log(JSON.stringify({id,mode:name,escape:focus}));
            assert.equal(focus.hidden,true);
            assert.equal(focus.focus,'url','Escape returns focus to opener');
            if(id==='many')console.log(JSON.stringify({id,mode:name,heapCleared:await agent.heap()}));
          }
        }finally{await agent.close();}
        console.log('PASS '+id);
      }catch(e){fail++;console.error('FAIL '+id+' '+errorDetail(e));}
    }
    assert.deepEqual(app.errors,[],'shell errors');
    console.log(parts[part-1].length-fail+'/'+parts[part-1].length+' cases passed');
    if(fail)process.exitCode=1;
  }finally{
    clearTimeout(limit);server.close();
    if(app)await app.kill();
    fs.rmSync(folder,{recursive:true,force:true,maxRetries:3});
  }
}
run().catch(e=>{console.error(errorDetail(e));process.exitCode=1;});
