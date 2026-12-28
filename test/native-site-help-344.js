'use strict';
// Run with the main-process save rollback and menu integration in place.
// Actual local HTTP and encrypted-profile restart; menu wording and two physical
// clicks must be checked separately (native Electron menus are OS-owned).
const {spawn,spawnSync}=require('node:child_process');
if(!process.argv.includes('--child')){
  const p=spawn(process.execPath,[__filename,'--child'],{stdio:'inherit',detached:process.platform!=='win32'});
  const timer=setTimeout(()=>{console.error('57s site repair deadline');if(process.platform==='win32')spawnSync('taskkill',['/PID',String(p.pid),'/T','/F']);else try{process.kill(-p.pid,'SIGKILL');}catch{}process.exitCode=1;},57000);
  p.on('exit',(c,s)=>{clearTimeout(timer);process.exitCode||=c||(s?1:0);});p.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1;});return;
}
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {start,sleep}=require('./app');
const part=Number(process.env.PART||1);assert([1,2].includes(part),'PART=1 behavior; PART=2 persistence/rollback');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-site-help-344-')),library=path.join(dir,'library.json'),pw='site-help-fixture-344!';
fs.writeFileSync(library,JSON.stringify({scriptlets:[],redirects:[]}));
const server=http.createServer((q,r)=>{
  if(q.url==='/list.txt')return r.end('! local only\n/needed.js$script\n');
  if(q.url==='/needed.js'){r.setHeader('Content-Type','application/javascript');return r.end("document.querySelector('button').onclick=()=>document.body.dataset.worked='yes';");}
  r.setHeader('Content-Type','text/html');r.end('<title>Local site repair fixture</title><button>Try</button><script src="/needed.js"></script>');
});
let app,m;
async function boot(first,env){
  app=await start(dir,{env});await app.find('lock.html');await sleep(900);m=await app.unlock(pw,first);await sleep(900);
}
async function visit(url){
  await m.evaluate(u=>newTab(u),url);await sleep(1200);
  return m.evaluate(async()=>{const v=current().view;return v.executeJavaScript("document.querySelector('button').click(); document.body.dataset.worked==='yes'");});
}
async function site(host,pause){
  const value=await m.evaluate(({host,pause})=>window.sultan.adblockSite(host,pause),{host,pause});
  assert.equal(value,pause);assert.equal(await m.evaluate(h=>window.sultan.adblockSiteGet(h),host),pause);
}
(async()=>{
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const port=server.address().port,a='http://localhost:'+port+'/',b='http://shop.localhost:'+port+'/';
    const env={SULTAN_FILTER_LISTS:a+'list.txt',SULTAN_RESOURCES:library};
    await boot(true,env);
    if(part===1){
      let blocked=false;
      for(let i=0;i<5;i++){if(!(await visit(a))){blocked=true;break;}await sleep(800);}
      assert(blocked,'positive control: needed script really blocked');
      assert.equal(await visit(b),false,'second hostname is blocked');
      await site('localhost',true);assert.equal(await visit(a),true,'site paused: button works');
      assert.equal(await visit(b),false,'other site remains blocked');
      await site('localhost',false);assert.equal(await visit(a),false,'site restored');
    }else{
      await site('localhost',true);
      await app.kill();app=null;await boot(false,env);
      assert.equal(await m.evaluate(()=>window.sultan.adblockSiteGet('localhost')),true,'pause persisted through restart');
      const obstruction=path.join(dir,'vault.bin.tmp');fs.mkdirSync(obstruction);
      try{
        const result=await m.evaluate(async()=>{try{await window.sultan.adblockSite('localhost',false);return 'resolved';}catch{return 'rejected';}});
        assert.equal(result,'rejected','failed disk save must reject');
        assert.equal(await m.evaluate(()=>window.sultan.adblockSiteGet('localhost')),true,'failure keeps former state in memory');
      }finally{fs.rmdirSync(obstruction);}
      await site('localhost',false);
    }
    assert.equal(app.errors.length,0,app.errors.join('; '));console.log('PASS native site repair part '+part);
  }finally{if(app)await app.kill().catch(()=>{});server.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
