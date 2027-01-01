// JOBS-325-B: local video-navigation acceptance; PART=1..19 (up to three cases).
// --fixtures-only validates the route matrix without starting Electron.
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const kinds=['link','image','button','form','zero','three','eight','two','new','frame','mp4','m3u8','continue','episode','back'];
const cases=[...kinds.map((kind,i)=>({n:i+1,kind,cross:true,ad:false})),
 ...['link','image','button','form','zero','three','eight','two','new'].map((kind,i)=>({n:i+16,kind,cross:false,ad:false})),
 ...kinds.slice(0,12).map((kind,i)=>({n:i+25,kind,cross:true,ad:true}))];
// An address you clicked yourself opens, listed or not; what a picture, a button or a page in between leads to does not
const extra=['http302','http307','relative','fragment','new-direct','new-relay','continue-again','two-delay','picture-link','button-relay'];
for(const [ad,offset] of [[false,37],[true,47]]) for(const [i,kind] of extra.entries()) cases.push({n:offset+i,kind,cross:i%2===0,ad,stop:ad});
const stop=c=>c.stop??(c.ad&&['image','button','zero','three','eight','two','new'].includes(c.kind));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base=(host,port)=>'http://'+host+':'+port;
function urls(c,port){
 const host=c.n%2?'localhost':'127.0.0.1',other=host==='localhost'?'127.0.0.1':'localhost',a=base(host,port),b=base(c.cross&&c.kind!=='relative'?other:host,port);
 return {source:a+'/case/'+c.n,target:b+(c.ad?'/unwanted/':'/video/')+c.n+(c.kind==='mp4'?'.mp4':c.kind==='m3u8'?'.m3u8':c.kind==='fragment'?'#watch':''),inter:a+'/inter/'+c.n,second:b+'/second/'+c.n,frame:b+'/frame/'+c.n};
}
const link=(u,t='Play',extra='')=>'<a id="action" href="'+esc(u)+'" '+extra+'>'+t+'</a>';
const button=(script,t='Play')=>'<button id="action" onclick="'+esc(script)+'">'+t+'</button>';
const jump=u=>'location.assign('+JSON.stringify(u)+')';
const page=(body,title='Fixture')=>'<!doctype html><meta charset="utf-8"><title>'+title+'</title><style>body{font:18px sans-serif;margin:24px}#action{display:inline-block;padding:16px;border:1px solid #444}iframe{width:320px;height:180px;border:0}</style>'+body;
function source(c,u){
 let action;
 switch(c.kind){
 case 'image': action='<img id="action" alt="Play" width="100" height="70" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" onclick="'+esc(jump(u.target))+'">';break;
 case 'button': action=button(jump(u.target));break;
 case 'form': action='<form action="'+esc(u.target)+'"><button id="action">Play</button></form>';break;
 case 'zero':case 'three':case 'eight':case 'two':case 'continue': action=link(u.inter);break;
 case 'new':action=link(u.inter,'Play','target="_blank" rel="noopener"');break;
 case 'frame':action='<iframe id="action" src="'+esc(u.frame)+'" title="Local embedded player"></iframe><script>window.addEventListener("message",e=>{if(e.origin==='+JSON.stringify(new URL(u.target).origin)+'&&e.source===document.querySelector("iframe").contentWindow&&e.data==='+JSON.stringify('video-'+c.n)+'){document.body.dataset.arrived="yes"}})</script>';break;
 case 'episode':action=link(u.target,'Next episode');break;
 case 'http302':case 'http307':case 'relative':case 'fragment':case 'continue-again':case 'two-delay':action=link(u.inter);break;
 case 'picture-link':action='<img id="action" alt="Play" width="100" height="70" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" onclick="'+esc(jump(u.inter))+'">';break;
 case 'button-relay':action=button(jump(u.inter));break;
 case 'new-direct':action=link(c.ad?u.inter:u.target,'Play','target="_blank" rel="noopener"');break;
 case 'new-relay':action=link(u.inter,'Play','target="_blank" rel="noopener"');break;
 default:action=link(u.target);
 }
 return page('<h1>Local scenario '+c.n+'</h1>'+action);
}
function fixture(){
 let port;
 const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/list'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('! local only\n/unwanted/*$doc,popup\n');}
 const m=/^\/(case|inter|second|frame|video|unwanted)\/(\d+)(?:\.mp4|\.m3u8)?$/.exec(pathname),c=m&&cases.find(x=>x.n===+m[2]);
 if(!c){res.writeHead(404);return res.end('not found');}
 const u=urls(c,port);let body;
 switch(m[1]){
 case 'case':body=source(c,u);break;
 case 'inter':
 if(c.kind==='http302'||c.kind==='http307'){res.writeHead(c.kind==='http302'?302:307,{Location:u.target});return res.end()}
 if(c.kind==='relative'){res.writeHead(302,{Location:new URL(u.target).pathname});return res.end()}
 if(c.kind==='fragment'){body=page('<script>location.replace('+JSON.stringify(u.target)+')</script>');break}
 if(c.kind==='continue-again'){body=c.ad?page('<script>setTimeout(()=>'+jump(u.target)+',0)</script>'):page(link(u.second,'Continue'));break}
 if(c.kind==='two-delay'){body=page('<script>setTimeout(()=>'+jump(u.second)+',300)</script>');break}
 body=c.kind==='continue'?page(link(u.target,'Continue')):page('<script>setTimeout(()=>'+jump(c.kind==='two'?u.second:u.target)+','+({three:3000,eight:8000}[c.kind]||0)+')</script>');break;
 case 'second':body=c.kind==='continue-again'&&!c.ad?page(link(u.target,'Continue')):page('<script>setTimeout(()=>'+jump(u.target)+',0)</script>');break;
 case 'frame':body=page('<style>body{margin:0}#action{position:absolute;inset:0;width:100%;height:100%}</style>'+button(jump(u.target)));break;
 default:body=page('<p id="arrived">Destination '+c.n+'</p><script>if(parent!==window)parent.postMessage('+JSON.stringify('video-'+c.n)+','+JSON.stringify(new URL(u.source).origin)+')</script>','Destination '+c.n);
 }
 res.writeHead(200,{'Content-Type':'text/html; charset=UTF-8','Cache-Control':'no-store'});res.end(body);
 });
 return {async listen(){await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});port=server.address().port;return port;},close(){server.closeAllConnections();server.close();}};
}
async function selfCheck(){
 assert.equal(cases.length,56);assert.equal(cases.filter(c=>!c.ad).length,34);assert.equal(cases.filter(c=>c.ad).length,22);assert.equal(cases.filter(c=>c.n>=37&&stop(c)).length,10);
 const f=fixture(),port=await f.listen();
 try{for(const c of cases){const u=urls(c,port);for(const v of Object.values(u)){assert(['localhost','127.0.0.1'].includes(new URL(v).hostname));const r=await fetch(v.replace('localhost','127.0.0.1'),{redirect:'manual'});if([302,307].includes(r.status)){assert(r.headers.get('location'));}else{assert.equal(r.status,200);assert((await r.text()).length>0);}}assert(source(c,u).includes('id="action"'));}console.log('PASS 56 local fixture cases; 34 wanted / 22 listed; 19 shards. Native NOT RUN.');}finally{f.close();}
}
const part=Number(process.env.PART||0);
async function native(){
 const {start,sleep}=require('./app'),f=fixture(),port=await f.listen(),root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-video-'));
 let s,fail=0;
 try{
 s=await start(path.join(root,'data'),{env:{SULTAN_FILTER_LISTS:base('localhost',port)+'/list',SULTAN_RESOURCES:path.join(__dirname,'local-test-resources.json')}});
 const m=await s.unlock('local-video-fixture-only',true);await sleep(2200);
 const guest=code=>m.evaluate(code=>current().view.executeJavaScript(code,true),code);
 const active=()=>m.evaluate(()=>tabUrl(current()));
 const wait=async(fn,ms)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn().catch(()=>false))return true;await sleep(80);}return false;};
 async function click(){const r=await guest('document.getElementById("action").getBoundingClientRect().toJSON()');assert(r.width>0&&r.height>0);const [x,y]=await m.evaluate(()=>{const b=current().view.getBoundingClientRect();return[b.x,b.y]});await m.mouse.click(x+r.x+r.width/2,y+r.y+r.height/2);}
 for(const c of cases.slice((part-1)*3,part*3)){
 const u=urls(c,port);let extraClicks=0,result;
 try{
 await m.evaluate(u=>{const t=newTab(u);for(const old of [...tabs])if(old.id!==t.id)closeTab(old.id);activate(t.id)},u.source);
 assert(await wait(async()=>await active()===u.source&&await guest('document.readyState==="complete"'),3000),'source not loaded');await sleep(700);
 await click();
 if((c.kind==='continue'||c.kind==='continue-again'&&!c.ad)&&await wait(async()=>await active()===u.inter&&await guest('document.readyState==="complete"'),2500)){await sleep(700);await click();extraClicks++;}
 if(c.kind==='continue-again'&&!c.ad&&await wait(async()=>await active()===u.second&&await guest('document.readyState==="complete"'),2500)){await sleep(700);await click();extraClicks++;}
 const arrived=()=>c.kind==='frame'?guest('document.body.dataset.arrived==="yes"'):m.evaluate(async ({target,n})=>{const t=tabs.find(t=>tabUrl(t).replace(/\?$/,'')===target);return !!t&&await t.view.executeJavaScript('document.getElementById("arrived")?.textContent==="Destination '+n+'"',true)}, {target:u.target,n:c.n});
 let reached=await wait(arrived,c.kind==='eight'?10000:c.kind==='three'?5000:2500);
 if(c.kind==='back'&&reached){await m.evaluate(()=>current().view.goBack());assert(await wait(async()=>await active()===u.source&&await guest('document.readyState==="complete"'),2500),'back failed');await sleep(700);await click();extraClicks++;reached=await wait(arrived,2500);}
 const tabsNow=await m.evaluate(()=>tabs.map(t=>tabUrl(t)));
 const unwantedOpen=stop(c)&&tabsNow.includes(u.target);
 const passed=stop(c)?!reached&&!unwantedOpen:!!reached;
 if(!passed)fail++;
 result={n:c.n,kind:c.kind,expected:stop(c)?'STOP':'ARRIVE',arrived:!!reached,extraClicks,tabs:tabsNow,result:passed?'PASS':'FAIL'};
 }catch(e){fail++;result={n:c.n,kind:c.kind,result:'ERROR',error:e.stack||String(e)};}
 console.log(JSON.stringify(result));
 }
 if(s.errors.length){fail++;console.error('Renderer errors:',JSON.stringify(s.errors));}process.exitCode=fail?1:0;
 }finally{if(s)await s.kill().catch(()=>{});f.close();fs.rmSync(root,{recursive:true,force:true});}
}
if(process.argv.includes('--fixtures-only'))selfCheck().catch(e=>{console.error(e);process.exitCode=1;});
else if(process.argv.includes('--child'))native().catch(e=>{console.error(e);process.exitCode=1;});
else{assert(Number.isInteger(part)&&part>=1&&part<=19,'Set PART=1..19');const child=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',env:{...process.env},detached:process.platform!=='win32'});const timer=setTimeout(()=>{console.error('FAIL shard exceeded 57s');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F']);else try{process.kill(-child.pid,'SIGKILL')}catch{}process.exitCode=1;},57000);child.on('exit',(code,signal)=>{clearTimeout(timer);process.exitCode||=code||(signal?1:0);});child.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1;});}
