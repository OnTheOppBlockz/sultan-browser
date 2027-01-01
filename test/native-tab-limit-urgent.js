// Run from the full Sultan checkout: node test/native-tab-limit-urgent.js
// Local fixture only, new temporary profile, no account or external site.
'use strict';
const http=require('node:http'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), assert=require('node:assert/strict');
const {start,sleep}=require('./app');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-tab-limit-'));
const server=http.createServer((req,res)=>{
  res.setHeader('Content-Type','text/html');
  const route=new URL(req.url,'http://localhost').pathname;
  res.end('<!doctype html><title>'+route+'</title>'+Array.from({length:26},(_,i)=>'<p><a id="l'+i+'" target="_blank" href="/link-'+i+'">Link '+i+'</a></p>').join('')+'<p><a id="middle" href="/middle">Middle click</a></p><p><a id="ctrl" href="/ctrl">Control click</a></p>');
});
let session;
async function until(fn,label){for(let i=0;i<100;i++){if(await fn())return;await sleep(200);}throw Error('Timed out: '+label);}
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://localhost:'+server.address().port;
  session=await start(profile);const shell=await session.unlock('temporary-tab-limit',true);
  const source=await shell.evaluate(u=>{const t=newTab(u,{quiet:true});for(const x of [...tabs])if(x!==t)closeTab(x.id,[]);return t.id;},origin+'/source');
  await until(async()=>!!session.browser.targets().find(t=>t.type()==='webview'&&t.url()===origin+'/source'),'source guest');
  const guest=await session.browser.targets().find(t=>t.type()==='webview'&&t.url()===origin+'/source').page();
  await guest.waitForSelector('#l0');
  const snapshot=()=>shell.evaluate(()=>({active:activeId,rows:tabs.map(t=>({id:t.id,url:tabUrl(t),view:guestId(t)})),strip:[...tabsEl.children].filter(x=>x.classList.contains('tab')).length}));
  const old=await snapshot(), expected=new Set([origin+'/source']);
  for(let i=0;i<26;i++){
    await guest.click('#l'+i);expected.add(origin+'/link-'+i);
    await until(async()=>{const s=await snapshot();return s.rows.some(t=>t.url===origin+'/link-'+i)&&s.rows.length===expected.size;},'link '+i);
    const s=await snapshot();assert.equal(s.active,source);assert.equal(s.strip,expected.size);assert.deepEqual(new Set(s.rows.map(t=>t.url)),expected);assert.equal(new Set(s.rows.map(t=>t.id)).size,expected.size);assert.equal(s.rows.find(t=>t.id===source).view,old.rows[0].view);
    console.log('PASS link '+i+' count '+expected.size);
  }
  for(const [selector,method,url] of [['#middle','middle','/middle'],['#ctrl','ctrl','/ctrl']]){
    if(method==='middle')await guest.click(selector,{button:'middle'});
    else {await guest.keyboard.down('Control');try{await guest.click(selector);}finally{await guest.keyboard.up('Control');}}
    expected.add(origin+url);
    await until(async()=>{const s=await snapshot();return s.rows.length===expected.size&&s.rows.some(t=>t.url===origin+url);},method+' click');
    const s=await snapshot();assert.equal(s.active,source);assert.deepEqual(new Set(s.rows.map(t=>t.url)),expected);
  }
  const before=await snapshot();
  await shell.evaluate(()=>saveSetting({startPage:'sultan'}));
  await shell.evaluate(()=>document.getElementById('btn-newtab').click());
  await until(async()=> (await snapshot()).rows.length===before.rows.length+1,'plus button');
  const after=await snapshot();for(const t of before.rows)assert.ok(after.rows.some(x=>x.id===t.id&&x.url===t.url));
  assert.equal(after.strip,after.rows.length);assert.equal(new Set(after.rows.map(t=>t.id)).size,after.rows.length);
  // Search must reach all tabs when the strip is crowded, without changing the open set.
  const search=await shell.evaluate(()=>{openTabSearch(true);const n=tabSearchMatches().length;closeTabSearch();return n;});
  assert.equal(search,after.rows.length);assert.deepEqual(session.errors,[]);
  console.log('PASS native '+after.rows.length+' tabs, preserved source, links, plus and overflow search');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(session)await session.kill();server.close();fs.rmSync(profile,{recursive:true,force:true});});
