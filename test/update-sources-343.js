// Source-level regression: actual Sultan update routing and signature guard, loopback only.
// node --test test/update-sources-343.js
// HTTP/JSON responses model provider results; this is NOT NsisUpdater/YAML/OS acceptance.
'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os'), http=require('node:http'), crypto=require('node:crypto'), vm=require('node:vm');
const {EventEmitter}=require('node:events');
const {sign,guard}=require('../update-check');
const source=fs.readFileSync(path.join(__dirname,'../updates.js'),'utf8');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function fixture(t, policies) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-sources-343-'));
  const keys=crypto.generateKeyPairSync('ed25519'), wrong=crypto.generateKeyPairSync('ed25519');
  const publicKey=keys.publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64');
  const payload=Buffer.from('local synthetic update only\n'.repeat(60)), signedFile=path.join(dir,'source');
  fs.writeFileSync(signedFile,payload);
  const signatures={good:await sign(signedFile,'9.0.0',keys.privateKey),wrong:await sign(signedFile,'9.0.0',wrong.privateKey)};
  const requests=[],servers=[], sockets=new Set();
  for(let i=0;i<2;i++){
    const server=http.createServer(async(req,res)=>{
      const mode=policies[i]; requests.push({i,url:req.url});
      if(req.url==='/latest.yml'){
        if(mode==='slow') await delay(50);
        if(mode==='html'){res.writeHead(200,{'content-type':'text/html'});return res.end('<html>Local maintenance</html>');}
        if(mode==='auth'){res.writeHead(401,{'WWW-Authenticate':'Basic realm="local fixture"'});return res.end();}
        if(mode==='down'){res.destroy();return;}
        res.setHeader('content-type','application/json');return res.end(JSON.stringify({version:mode==='old'?'0.0.1':'9.0.0',sultanSignature:mode==='unsigned'?undefined:signatures[mode==='wrong'?'wrong':'good']}));
      }
      if(req.url==='/payload'){
        res.writeHead(200,{'content-length':payload.length});
        if(mode==='cut'){res.write(payload.subarray(0,20));setImmediate(()=>res.destroy());return;}
        if(mode==='slow')await delay(60);
        return res.end(payload);
      }
      res.writeHead(404);res.end();
    });
    server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));});
    await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
    servers.push(server);
  }
  t.after(()=>{for(const socket of sockets)socket.destroy();for(const s of servers)s.close();fs.rmSync(dir,{recursive:true,force:true});});
  const calls=new Map(),asked=[],notices=[],installs=[],checks=[], u=new EventEmitter();
  let selected=-1,downloadN=0,active=false;
  u.setFeedURL=()=>{assert.equal(active,false,'feed change while transfer active');selected++;asked.push(selected);};
  u.install=()=>{installs.push(u.installerPath);return true;}; u.quitAndInstall=()=>u.install();
  u.checkForUpdates=async()=>{
    const i=selected%2,base='http://127.0.0.1:'+servers[i].address().port;
    checks.push(i);
    const response=await fetch(base+'/latest.yml');
    if(!response.ok)throw Error('local HTTP '+response.status);
    const info=await response.json(); // explicitly a stand-in for provider metadata parsing
    if(info.version==='0.0.1')return {isUpdateAvailable:false};
    u.emit('update-available',info);
    active=true;
    const downloadPromise=(async()=>{
      try{
        const response=await fetch(base+'/payload');
        const b=Buffer.from(await response.arrayBuffer());
        const file=path.join(dir,'download-'+(++downloadN));
        fs.writeFileSync(file,b);u.installerPath=file;
        const problem=await u.verifySignature(file);
        if(problem)throw Error(problem);
        u.emit('update-downloaded',{...info,downloadedFile:file});
      }finally{active=false;}
    })();
    downloadPromise.catch(()=>{});
    return {isUpdateAvailable:true,downloadPromise};
  };
  const ctx={settings:{autoUpdate:true},fromUI:()=>true,mode:'real',vaultKey:'synthetic',mainWin:{isDestroyed:()=>false,webContents:{send:(...a)=>notices.push(a)}},userFile:n=>path.join(dir,n),downloadsRunning:()=>false};
  const parts={electron:{app:{isPackaged:true,getVersion:()=> '1.0.0'},ipcMain:{handle:(n,f)=>calls.set(n,f)}},'electron-updater':{autoUpdater:u},'./package.json':{updateKeys:[publicKey]},'./update-check':{guard},fs};
  const module={exports:{}};
  vm.runInNewContext(source,{module,require:n=>parts[n],process:{env:{},versions:process.versions},setTimeout:()=>0,setInterval:()=>0,clearInterval(){},setImmediate});
  module.exports(ctx).setupUpdater();
  const state=()=>calls.get('update:state')({}),check=()=>calls.get('update:check')({});
  const ready=async()=>{for(let i=0;i<100&&!state();i++)await delay(10);assert.equal(state(),'9.0.0');};
  return {check,state,ready,asked,requests,notices,installs,u,checks};
}
for(const mode of ['down','html','auth','old','cut','wrong','unsigned']){
  test('local provider result '+mode+' then signed update',{timeout:5000},async t=>{
    const f=await fixture(t,[mode,'good']);
    assert.equal(await f.check(),'found');
    await f.ready();
    assert.deepEqual(f.checks,[0,1]);assert.equal(f.notices.length,1);
    assert.equal(f.requests.filter(r=>r.i===1&&r.url==='/payload').length,1);
    assert.deepEqual(f.installs,[]);assert.equal(await f.check(),'ready');
  });
}
test('ten concurrent checks share one slow successful transfer',{timeout:5000},async t=>{
  const f=await fixture(t,['slow','good']);
  assert.deepEqual(await Promise.all(Array.from({length:10},()=>f.check())),Array(10).fill('found'));
  await f.ready();
  assert.deepEqual(f.checks,[0]);
  assert.equal(f.requests.filter(r=>r.url==='/payload').length,1);
  assert.deepEqual(f.installs,[]);
});
test('guard rejects unverified path and refuses wrong signature before ready',{timeout:5000},async t=>{
  const f=await fixture(t,['wrong','old']);
  assert.equal(await f.check(),'found');
  for(let i=0;i<100&&f.checks.length<2;i++)await delay(10);
  assert.deepEqual(f.checks,[0,1]);assert.equal(f.state(),null);assert.equal(f.u.install(),false);assert.deepEqual(f.installs,[]);
});
