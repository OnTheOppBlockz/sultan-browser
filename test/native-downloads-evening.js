// node test/native-downloads-evening.js [--fixtures-only] [--quick]
// PART=1..5 selects phases. Only a disposable profile and loopback fixtures.
// Phase 3 uses real OS dialogs: operator must follow the prompts, never a live profile.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const part=Number(process.env.PART||0),quick=process.argv.includes('--quick');
assert(Number.isInteger(part)&&part>=0&&part<=5);
const long='long-'+ 'a'.repeat(150)+'.txt',big=Buffer.alloc(1024*1024,65);
const payload=id=>Buffer.from('Sultan local download '+id+'\n');
let broke=false, ranges=0;
function spec(id){
 if(id==='slow'||id==='resume'||id==='lock')return {name:id+'.txt',data:big,slow:true};
 if(id==='long')return {name:long,data:payload(id)};
 if(id==='program')return {name:'synthetic-do-not-run.exe',data:payload(id)};
 return {name:id.startsWith('duplicate')?'duplicate.txt':id+'.txt',data:payload(id)};
}
function serve(req,res){
 const u=new URL(req.url,'http://localhost'),id=u.searchParams.get('id')||'';
 if(u.pathname==='/'){
   const ids=['long','slow','resume','lock','program','duplicate1','duplicate2','folder','ask',...Array.from({length:10},(_,i)=>'ten'+i),...Array.from({length:300},(_,i)=>'row'+i)];
   return res.end('<!doctype html><title>Local downloads</title>'+ids.map(id=>'<a id="'+id+'" href="/file?id='+id+'" style="display:block;margin:4px">'+id+'</a>').join(''));
 }
 if(u.pathname!=='/file'||!/^[a-z0-9]+$/.test(id)){res.writeHead(404);return res.end();}
 const {name,data,slow}=spec(id);
 let start=0;
 if(req.headers.range){const m=/^bytes=(\d+)-$/.exec(req.headers.range);if(!m||Number(m[1])>=data.length){res.writeHead(416);return res.end();}start=Number(m[1]);ranges++;}
 res.writeHead(start?206:200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+name+'"','Accept-Ranges':'bytes','ETag':'"evening-'+id+'"','Content-Length':data.length-start,...(start?{'Content-Range':'bytes '+start+'-'+(data.length-1)+'/'+data.length}:{})});
 if(!slow)return res.end(data.subarray(start));
 let at=start;
 const timer=setInterval(()=>{
   if(id==='resume'&&!broke&&at>=256*1024){broke=true;res.destroy();return;}
   if(at>=data.length){res.end();clearInterval(timer);return;}
   res.write(data.subarray(at,at+32768));at+=32768;
 },100);
 res.on('close',()=>clearInterval(timer));
}
async function run(){
 const srv=http.createServer(serve);await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)});
 const home='http://127.0.0.1:'+srv.address().port;
 let root,s,m;
 try{
  for(const id of ['ten0','duplicate1','long','program']){const r=await fetch(home+'/file?id='+id);assert.equal(r.headers.get('content-disposition'),'attachment; filename="'+spec(id).name+'"');assert.deepEqual(Buffer.from(await r.arrayBuffer()),spec(id).data);}
  const range=await fetch(home+'/file?id=slow',{headers:{Range:'bytes=1015808-'}});assert.equal(range.status,206);assert.deepEqual(Buffer.from(await range.arrayBuffer()),big.subarray(1015808));
  assert.equal((await fetch(home+'/')).status,200);
  if(process.argv.includes('--fixtures-only')){console.log('PASS 6 HTTP fixture cases; five native phases NOT RUN');return;}
  const {start,sleep}=require('./app');
  root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-dl-'));
  const save=path.join(root,'save'),other=path.join(root,'other'),profile=path.join(root,'profile');
  for(const dir of [save,other,profile])fs.mkdirSync(dir);
  fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify({idleMinutes:0,downloadFolder:save,downloadAsk:false}));
  // Do not set SULTAN_DOWNLOAD_DIR: that would bypass native naming and folder choice.
  s=await start(profile);const pw='local-evening-123!';m=await s.unlock(pw,true);
  const wait=async(fn,label,max=30000)=>{const end=Date.now()+max;while(Date.now()<end){if(await fn().catch(()=>false))return;await sleep(100)}throw new Error('timeout '+label)};
  const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code,true),code);
  const open=async()=>{await m.evaluate(u=>newTab(u),home+'/');await wait(()=>guest('document.readyState==="complete" && !!document.getElementById("ten0")'),'fixture loaded');await sleep(700)};
  const click=async id=>{await guest('document.getElementById('+JSON.stringify(id)+').scrollIntoView({block:"center"})');const r=await guest('document.getElementById('+JSON.stringify(id)+').getBoundingClientRect().toJSON()');const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});await m.mouse.click(x+r.x+r.width/2,y+r.y+r.height/2)};
  const list=()=>m.evaluate(()=>[...downloadsList.values()]);
  const complete=async(id,filepath=path.join(save,spec(id).name))=>{await wait(async()=>fs.existsSync(filepath)&&fs.statSync(filepath).size===spec(id).data.length&&(await list()).some(d=>d.state==='completed'&&d.path===path.basename(filepath)),'completed '+id,60000);assert.deepEqual(fs.readFileSync(filepath),spec(id).data)};
  const results=[];
  const phase=async(n,label,fn)=>{if(part&&part!==n)return;try{await fn();if(!quick)await sleep(1000);results.push({n,label,result:'PASS'})}catch(e){results.push({n,label,result:'FAIL',error:String(e.message)})}console.log(JSON.stringify(results.at(-1)))};
  await open();
  await phase(1,'ten files and duplicate safe name',async()=>{
   for(let i=0;i<10;i++)await click('ten'+i);
   await Promise.all(Array.from({length:10},(_,i)=>complete('ten'+i)));
   await click('duplicate1');await complete('duplicate1');await click('duplicate2');await complete('duplicate2',path.join(save,'duplicate (1).txt'));assert.deepEqual(fs.readFileSync(path.join(save,'duplicate.txt')),payload('duplicate1'));
  });
  await phase(2,'long name, pause, interrupted transfer and resume',async()=>{
   await click('long');await complete('long');
   await click('slow');await wait(async()=> (await list()).some(d=>d.name==='slow.txt'&&d.state==='progressing'&&d.received>0),'started slow');
   const slow=(await list()).find(d=>d.name==='slow.txt');assert(await m.evaluate(id=>window.sultan.downloadAction(id,'pause'),slow.id));await wait(async()=> (await list()).some(d=>d.id===slow.id&&d.paused),'paused');assert(await m.evaluate(id=>window.sultan.downloadAction(id,'resume'),slow.id));await complete('slow');
   await click('resume');await wait(async()=> (await list()).some(d=>d.name==='resume.txt'&&d.state==='progressing'&&d.paused),'interrupted');const interrupted=(await list()).find(d=>d.name==='resume.txt');const before=ranges;assert(await m.evaluate(id=>window.sultan.downloadAction(id,'resume'),interrupted.id));await complete('resume');assert(ranges>before,'server observed resumed range');
  });
  await phase(3,'real ask each time and alternate folder (operator)',async()=>{
   assert(process.env.MANUAL_DOWNLOAD_DIALOGS==='1','NOT RUN: set MANUAL_DOWNLOAD_DIALOGS=1 and operate real dialogs');
   assert(await m.evaluate(()=>window.sultan.downloadLocation('ask')));
   console.log('Operator: save ask.txt into '+save+' using the real save dialog.');await click('ask');await complete('ask');
   console.log('Operator: choose '+other+' in the real folder chooser.');
   const pref=await m.evaluate(()=>window.sultan.downloadLocation('choose'));assert.equal(pref.folder,other);assert(await m.evaluate(()=>window.sultan.downloadLocation('automatic')));
   await click('folder');await complete('folder',path.join(other,'folder.txt'));
   console.log('Operator: choose '+save+' again.');const back=await m.evaluate(()=>window.sultan.downloadLocation('choose'));assert.equal(back.folder,save);
  });
  await phase(4,'program confirmation and lock mid-transfer',async()=>{
   await click('program');await wait(()=>m.evaluate(()=>!!document.querySelector('.keep-program')),'program question');
   assert.equal(fs.existsSync(path.join(save,spec('program').name)),false);await m.evaluate(()=>{const yes=document.querySelector('.keep-program');yes?.parentElement.querySelector('.ghost')?.click()});await wait(()=>m.evaluate(()=>!document.querySelector('.keep-program')),'program cancelled');
   await click('lock');await wait(async()=> (await list()).some(d=>d.name==='lock.txt'&&d.received>0&&d.state==='progressing'),'lock download active');await m.evaluate(()=>window.sultan.lock()).catch(()=>{});await s.find('lock.html');m=await s.unlock(pw,false);
   await wait(()=>Promise.resolve(fs.existsSync(path.join(save,'lock.txt'))&&fs.statSync(path.join(save,'lock.txt')).size===big.length),'file finishes during lock');assert.deepEqual(fs.readFileSync(path.join(save,'lock.txt')),big);
   assert(!(await list()).some(d=>d.name==='lock.txt'),'old list not disclosed after lock');await open();
  });
  await phase(5,'300 real list entries, contents and search',async()=>{
   for(let i=0;i<300;i++){await click('row'+i);if(i%10===9)await Promise.all(Array.from({length:10},(_,j)=>complete('row'+(i-j))));}
   await m.evaluate(()=>document.getElementById('btn-downloads').click());
   await wait(()=>m.evaluate(()=>document.querySelectorAll('.download-list .dl').length>=300),'300 visible rows');
   const search=await m.$('.download-page input[type=search]');assert(search);await search.type('row299.txt');await wait(()=>m.evaluate(()=>document.querySelectorAll('.download-list .dl').length===1),'search one row');assert((await m.evaluate(()=>document.querySelector('.download-list .dl').textContent)).includes('row299.txt'));
  });
  console.log(JSON.stringify({results,rendererErrors:s.errors},null,2));assert(results.every(x=>x.result==='PASS')&&s.errors.length===0);
 }finally{if(s)await s.kill().catch(()=>{});srv.closeAllConnections();srv.close();if(root)fs.rmSync(root,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);process.exitCode=1});
