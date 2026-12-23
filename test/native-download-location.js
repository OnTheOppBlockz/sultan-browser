'use strict';
// Real Electron DownloadItem, real native filesystem and shipping controller.
// Folder picker result and cancelling a would-be Save dialog are simulated.
// No live product profile, external sites, or operating-system application opening.
const assert = require('node:assert/strict');
const { app, BrowserWindow } = require('electron');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const downloadActions = require('../download-actions');

let server, win, watchdog, root, held;
const payload = Buffer.from('local fixture bytes\n');
const large = Buffer.alloc(512 * 1024, 97);
async function run() {
  root = process.env.SULTAN_NATIVE_LOCATION_DIR;
  assert(root && path.isAbsolute(root));
  app.setPath('userData', root);
  await app.whenReady();
  console.log('Native folder fixture: Electron '+process.versions.electron+' on '+process.platform);
  const folder = path.join(root, 'Résumé 資料');
  await fs.mkdir(folder);
  server = http.createServer((req,res)=>{
    const u = new URL(req.url,'http://localhost');
    if(u.pathname === '/host'){res.end('<!doctype html><title>Download fixture</title>');return;}
    const name=u.searchParams.get('name');
    const body=u.searchParams.has('hold')?large:payload;
    res.writeHead(200,{'Content-Type':'application/octet-stream',
      'Content-Disposition':'attachment; filename="'+name+'"','Content-Length':body.length,'Cache-Control':'no-store'});
    if(u.searchParams.has('hold')){
      res.write(body.subarray(0,128*1024));
      held=res;
    }else res.end(body);
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  win=new BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
  await win.loadURL(origin+'/host');
  const locations=downloadActions.locationController();
  const deps={
    mainWin:win, app, path, mode:'real', bossActive:false, settings:{downloadGuard:true},
    RISKY_EXT:new Set(['.exe']), videoNames:new Map(), downloads:new Map(), downloadSeq:0,
    downloadLocations:locations, downloadActions,
    shell:{openPath(){throw Error('OS opening must never run in this fixture');}},
    notify(){}, T:s=>s
  };
  require('../main-downloads')(deps).installDownloadListener(win.webContents.session);
  const choose=()=>locations.change(win,'choose',()=>({filePaths:[folder]}),()=>true);
  const change=command=>locations.change(win,command,()=>({canceled:true}),()=>true);
  const transfer=(name,expected,{hold=false,cancel=false}={})=>new Promise((resolve,reject)=>{
    const ses=win.webContents.session;
    ses.once('will-download',(_e,item)=>{
      const done=new Promise(r=>item.once('done',(_event,state)=>r(state)));
      try{
        const actual=item.getSavePath();
        assert.equal(actual,expected,'actual DownloadItem save path for '+name);
        const result={item,done};
        if(cancel)item.cancel();
        resolve(result);
      }catch(err){item.cancel();reject(err);}
    });
    const url=new URL(origin+'/attachment');
    url.searchParams.set('name',name);
    if(hold)url.searchParams.set('hold','1');
    win.webContents.downloadURL(url.href);
  });
  const result=async (name,expected,opts,state)=>{
    const t=await transfer(name,expected,opts);
    assert.equal(await t.done,state);
    return t;
  };
  assert.deepEqual(await choose(),{folder,ask:true});
  await result('prompt.txt','',{cancel:true},'cancelled');
  assert.deepEqual(await fs.readdir(folder),[]);
  console.log('PASS real DownloadItem stays on chooser path after simulated folder selection defaults to Ask; cancelled fallback leaves no files');

  assert.deepEqual(await change('automatic'),{folder,ask:false});
  const first=path.join(folder,'fresh.txt');
  await result('fresh.txt',first,{},'completed');
  assert.deepEqual(await fs.readFile(first),payload);
  console.log('PASS actual automatic download writes exact bytes in selected Unicode Windows folder');

  await result('fresh.txt','',{cancel:true},'cancelled');
  if(process.platform==='win32'){
    await result('FRESH.TXT','',{cancel:true},'cancelled');
  }
  assert.deepEqual(await fs.readFile(first),payload);
  console.log('PASS actual same-name and Windows case-alias collision fall back without overwriting existing bytes');

  const pendingFile=path.join(folder,'pending.txt');
  const pending=await transfer('pending.txt',pendingFile,{hold:true});
  await result('PENDING.txt','',{cancel:true},'cancelled');
  assert(held&&!held.destroyed);
  held.end(large.subarray(128*1024));
  assert.equal(await pending.done,'completed');
  assert.deepEqual(await fs.readFile(pendingFile),large);
  console.log('PASS concurrent case-alias reservation routes second download to fallback without touching first');

  const retryFile=path.join(folder,'cancelled.txt');
  await result('cancelled.txt',retryFile,{hold:true,cancel:true},'cancelled');
  // DownloadItem cancellation can leave native temporary files briefly.
  for(let i=0;i<30;i++){
    try{await fs.stat(retryFile);}catch(e){if(e.code==='ENOENT')break;}
    await new Promise(r=>setTimeout(r,100));
  }
  await result('cancelled.txt',retryFile,{},'completed');
  assert.deepEqual(await fs.readFile(retryFile),payload);
  console.log('PASS cancellation releases automatic path reservation; new item saves normally');

  const prior=await change('choose');
  assert.deepEqual(prior,{folder,ask:false});
  await result('unsupported.zip','',{cancel:true},'cancelled');
  assert.deepEqual(await change('reset'),{folder:'',ask:true});
  await result('reset.txt','',{cancel:true},'cancelled');
  assert.deepEqual((await fs.readdir(folder)).sort(),['cancelled.txt','fresh.txt','pending.txt']);
  console.log('PASS cancelled simulated selector preserves preference, unsupported extension and reset use chooser fallback');
}
(async()=>{
  let code=0;
  watchdog=setTimeout(()=>{console.error('FAIL native location fixture timeout');app.exit(1);},60000);
  try{await run();}catch(e){code=1;console.error('FAIL native location fixture',e);}
  finally{
    clearTimeout(watchdog);
    try{if(win&&!win.isDestroyed())win.destroy();}catch{}
    try{server?.close();}catch{}
    app.exit(code);
  }
})();
