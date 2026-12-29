// NATIVE NOT RUN: loopback fixture checks are not native download acceptance.
// PART=1..5 node test/native-download-resilience-344.js. 57 s per independent process.
// Test data only. Uses real automatic folder controller, never SULTAN_DOWNLOAD_DIR.
// --fixtures-only validates HTTP statuses, headers and exact byte bodies; no Electron.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawn,spawnSync}=require('node:child_process');
const payload=n=>Buffer.from(('synthetic '+n+'\n').repeat(32768));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function site(){
 let phase='cut',port;const hits=[],started=new Set();const first=payload('A'),second=payload('B');
 const server=http.createServer((q,r)=>{
  const u=new URL(q.url,'http://127.0.0.1'),p=u.pathname;
  if(p==='/list'){r.setHeader('content-type','text/plain');return r.end('! local only\n');}
  if(p==='/page'){r.setHeader('content-type','text/html');return r.end('<title>Download fixtures</title>'+['resume','changed','no-range','wrong','zero','slow',...Array.from({length:20},(_,i)=>'same'+i)].map(n=>'<a id="'+n+'" href="/'+n+'" download>'+n+'</a><br>').join(''));}
  const name=p.startsWith('/same')?'same.bin':p.slice(1)+'.bin',body=p==='/zero'?Buffer.alloc(0):p.startsWith('/same')?payload(p):phase==='changed'&&p==='/changed'?second:first;
  const range=q.headers.range||'',match=/^bytes=(\d+)-$/.exec(range);hits.push({p,range,ifRange:q.headers['if-range']||'',phase});
  const etag=body===second?'"B"':'"A"',resume=p!=='/no-range'&&(phase!=='changed'||q.headers['if-range']===etag);
  r.setHeader('Content-Type','application/octet-stream');r.setHeader('Content-Disposition','attachment; filename="'+name+'"');r.setHeader('ETag',etag);if(p!=='/no-range')r.setHeader('Accept-Ranges','bytes');
  if(match&&resume){const from=Number(match[1]);if(from>=body.length){r.writeHead(416);return r.end()}r.writeHead(206,{'Content-Range':'bytes '+from+'-'+(body.length-1)+'/'+body.length,'Content-Length':body.length-from});return r.end(body.subarray(from));}
  r.writeHead(200,{'Content-Length':body.length+(p==='/wrong'?128:0)});
  if((phase==='cut'&&['/resume','/changed','/no-range'].includes(p))||p==='/wrong'){r.write(body.subarray(0,body.length/2));return setTimeout(()=>r.destroy(),200);}
  if(p==='/slow'||p.startsWith('/same')){r.write(body.subarray(0,8192));started.add(p);return setTimeout(()=>r.end(body.subarray(8192)),p==='/slow'?3000:1000);}
  return r.end(body);
 });
 await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});port=server.address().port;
 return {base:'http://127.0.0.1:'+port,first,second,hits,started,set:x=>phase=x,close(){server.closeAllConnections();server.close()}};
}
async function selfcheck(){
 const f=await site();try{
  for(const n of ['resume','changed','no-range','wrong']){const r=await fetch(f.base+'/'+n);await assert.rejects(r.arrayBuffer());}
  f.set('normal');const r=await fetch(f.base+'/resume',{headers:{Range:'bytes=1024-'}});assert.equal(r.status,206);assert.deepEqual(Buffer.from(await r.arrayBuffer()),f.first.subarray(1024));
  f.set('changed');const c=await fetch(f.base+'/changed',{headers:{Range:'bytes=1024-','If-Range':'"A"'}});assert.equal(c.status,200);assert.deepEqual(Buffer.from(await c.arrayBuffer()),f.second);
  const nr=await fetch(f.base+'/no-range',{headers:{Range:'bytes=1024-'}});assert.equal(nr.status,200);assert.deepEqual(Buffer.from(await nr.arrayBuffer()),f.first);
  assert.equal((await(await fetch(f.base+'/zero')).arrayBuffer()).byteLength,0);
  const all=await Promise.all(Array.from({length:20},async(_,i)=>hash(Buffer.from(await(await fetch(f.base+'/same'+i)).arrayBuffer()))));assert.equal(new Set(all).size,20);assert.equal(f.started.size,20);
  console.log('PASS cut/wrong-size, range/changed/no-range, zero and 20 distinct local fixture payloads; native not run');
 }finally{f.close()}
}
async function native(){
 if(process.platform==='linux'&&process.getuid?.()===0)delete process.env.TEST_SANDBOX;
 const part=Number(process.env.PART);assert(part>=1&&part<=5);
 const f=await site(),root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-download344-')),profile=path.join(root,'profile'),folder=path.join(root,'files'),lib=path.join(root,'resources.json');
 fs.mkdirSync(profile);fs.mkdirSync(folder);fs.writeFileSync(lib,JSON.stringify({scriptlets:[],redirects:[]}));
 // Seed only synthetic settings in a brand new disposable profile; location controller still chooses actual save paths.
 fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify({idleMinutes:0,downloadFolder:folder,downloadAsk:false,virusCheck:false}));
 const {start,sleep}=require('./app');let s,m;
 try{
  s=await start(profile,{env:{SULTAN_FILTER_LISTS:f.base+'/list',SULTAN_RESOURCES:lib,SULTAN_DOWNLOAD_DIR:''}});m=await s.unlock('local-download-344!',true);
  const loc=await m.evaluate(()=>window.sultan.downloadLocation('read'));assert.equal(loc.folder,folder);assert.equal(loc.ask,false);
  const wait=async(fn,ms=12000)=>{for(const end=Date.now()+ms;Date.now()<end;){const v=await fn().catch(()=>null);if(v)return v;await sleep(100)}throw Error('timed out waiting for fixture state')};
  await m.evaluate(u=>newTab(u),f.base+'/page');await wait(()=>m.evaluate(()=>current().view.executeJavaScript('document.readyState==="complete"&&!!document.querySelector("#resume")')));await sleep(900);
  const rows=()=>m.evaluate(()=>Array.from(downloadsList.values()).map(d=>({id:d.id,name:d.name,state:d.state,paused:d.paused,received:d.received,total:d.total,retryable:d.retryable,path:d.path})));
  const click=async n=>{const xy=await m.evaluate(async n=>{const r=current().view.getBoundingClientRect(),b=await current().view.executeJavaScript('(()=>{let a=document.getElementById('+JSON.stringify(n)+');a.scrollIntoView();return a.getBoundingClientRect().toJSON()})()');return[r.x+b.x+b.width/2,r.y+b.y+b.height/2]},n);await m.mouse.click(...xy);};
  const get=async name=>wait(async()=>{const a=await rows();return a.findLast(d=>d.name===name)});
  const terminal=d=>d.state!=='progressing';
  const complete=async(name,expected)=>{const d=await wait(async()=>{const a=await rows();const d=a.findLast(d=>d.name===name&&terminal(d));return d});assert.equal(d.state,'completed');assert.equal(hash(fs.readFileSync(path.join(folder,d.path))),hash(expected));return d};
  const recover=async (n,mode,body)=>{f.set('cut');await click(n);let d=await wait(async()=>{const r=await get(n+'.bin');return r.paused||terminal(r)?r:null});if(d.state==='completed'){assert.equal(hash(fs.readFileSync(path.join(folder,d.path))),hash(f.first),'Sultan went on by itself: then the file is whole');return;}f.set(mode);
   if(d.paused&&d.state==='progressing')assert(await m.evaluate(id=>window.sultan.downloadAction(id,'resume'),d.id));
   else{assert(d.retryable);assert(await m.evaluate(id=>window.sultan.downloadAction(id,'retry'),d.id));}
   // A retry can leave the old terminal row; only accept the new/current completed row.
   await wait(async()=>{const r=(await rows()).findLast(x=>x.name===n+'.bin'&&x.state==='completed');if(!r)return null;assert.equal(hash(fs.readFileSync(path.join(folder,r.path))),hash(body));return r});};
  if(part===1)await recover('resume','normal',f.first);
  if(part===2){await recover('changed','changed',f.second);await recover('no-range','normal',f.first);}
  if(part===3){f.set('normal');await click('wrong');const d=await wait(async()=>{const a=await rows(),r=a.findLast(x=>x.name==='wrong.bin');return r&&(terminal(r)||r.paused)?r:null});if(d.state==='completed')assert.equal(hash(fs.readFileSync(path.join(folder,d.path))),hash(f.first),'only a whole file may say Done');if(d.paused)await m.evaluate(id=>window.sultan.downloadAction(id,'cancel'),d.id);await click('zero');await complete('zero.bin',Buffer.alloc(0));}
  if(part===4){f.set('normal');fs.writeFileSync(path.join(folder,'same.bin'),'existing');for(let i=0;i<20;i++){const seen=new Set((await rows()).map(d=>d.id));await click('same'+i);await wait(async()=>f.started.has('/same'+i)&&(await rows()).some(d=>d.name==='same.bin'&&!seen.has(d.id)),2000);} // (a click cancels one before it that has no answer yet, as in Chrome)
   await wait(async()=>{const a=await rows();return a.filter(x=>x.name==='same.bin'&&x.state==='completed').length===20},20000);
   const names=fs.readdirSync(folder);assert.equal(names.length,21);assert.equal(fs.readFileSync(path.join(folder,'same.bin'),'utf8'),'existing');
   assert.deepEqual(names.filter(n=>n!=='same.bin').map(n=>hash(fs.readFileSync(path.join(folder,n)))).sort(),Array.from({length:20},(_,i)=>hash(payload('/same'+i))).sort());
  }
  if(part===5){await click('slow');await get('slow.bin');await m.evaluate(()=>window.sultan.lock()).catch(()=>{});m=await s.unlock('local-download-344!');await complete('slow.bin',f.first);}
  assert.deepEqual(s.errors,[]);console.log(JSON.stringify({part,rows:await rows(),requests:f.hits.length}));
 }finally{if(s)await s.kill().catch(()=>{});f.close();fs.rmSync(root,{recursive:true,force:true})}
}
if(process.argv.includes('--fixtures-only'))selfcheck().catch(e=>{console.error(e.stack);process.exitCode=1});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e.stack);process.exitCode=1});
else{assert(Number(process.env.PART)>=1&&Number(process.env.PART)<=5,'PART=1..5');const c=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:process.env,detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL 57-second deadline');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(c.pid),'/T','/F']);else try{process.kill(-c.pid,'SIGKILL')}catch{};process.exitCode=1},57000);c.on('exit',(n,s)=>{clearTimeout(timer);process.exitCode||=n||(s?1:0)});}
