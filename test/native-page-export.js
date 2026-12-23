'use strict';
// Native Electron fixture. The OS save dialog is deliberately substituted by
// a deterministic picker; the guest, PDF engine, HTML serialization, and file
// operations are real. No product profile, external site, or physical printer.
const assert = require('node:assert/strict');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { install } = require('../page-export');
const fixtureHTML = '<!doctype html><meta charset="utf-8"><title>Export fixture</title>'
  + '<style>section{break-after:page}section:last-child{break-after:auto}</style>'
  + '<section>Export page one</section><section>Export page two</section><section>Export page three</section>';
const defer = () => { let resolve; const promise = new Promise(r=>{resolve=r;}); return {promise,resolve}; };
const count = bytes => bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length || 0;
let root, server, win, watchdog;
async function run() {
  root = process.env.SULTAN_NATIVE_EXPORT_DIR;
  assert(root && path.isAbsolute(root), 'parent must provide disposable absolute profile');
  app.setPath('userData',root);
  await app.whenReady();
  console.log(`Native export fixture Electron ${process.versions.electron} on ${process.platform}`);
  server = http.createServer((request,response)=>{
    response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    response.end(request.url==='/fixture' ? fixtureHTML : '<!doctype html><title>Host</title>');
  });
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  win = new BrowserWindow({show:false,webPreferences:{webviewTag:true,nodeIntegration:false,contextIsolation:true,sandbox:true}});
  await win.loadURL(origin+'/host');
  const attached = once(win.webContents,'did-attach-webview');
  await win.webContents.executeJavaScript(`(() => {const view=document.createElement('webview');view.style.cssText='width:800px;height:600px';view.src=${JSON.stringify(origin+'/fixture')};document.body.appendChild(view);})()`);
  const [,guest] = await attached;
  const ready = async()=> { for(let i=0;i<100;i++){
    if(guest.getURL()===origin+'/fixture' && !guest.isLoadingMainFrame()){
      try{if(await guest.executeJavaScript('document.readyState === \"complete\" && document.querySelectorAll(\"section\").length === 3'))return;}catch{}
    }
    await new Promise(r=>setTimeout(r,100));
  } throw Error('fixture guest did not finish loading'); };
  await ready();
  assert.equal(guest.getType(),'webview');
  assert.equal(guest.hostWebContents,win.webContents);
  assert.equal(await guest.executeJavaScript('document.querySelectorAll("section").length'),3);
  const full = Buffer.from(await guest.printToPDF({printBackground:true}));
  assert.equal(count(full),3); console.log('PASS native Electron guest PDF has three fixture pages');
  let token=Symbol(), handler, choice, permitted=true;
  const event={sender:win.webContents};
  const pdf=path.join(root,'資料.PdF'), html=path.join(root,'Résumé.HtMl');
  install({ipcMain:{handle(name,fn){assert.equal(name,'page:export');handler=fn;}},
    owner:()=>win, session:()=>token, allowed:e=>e===event && permitted,
    tabContents:(e,id)=>e===event && id===guest.id && !guest.isDestroyed()?guest:null,
    dialog:{showSaveDialog:()=>Promise.resolve(choice)},
  });
  const save = (format,request={})=>handler(event,guest.id,format,request);
  choice={filePath:pdf};
  assert.equal(await save('pdf',{pages:'1,3',margin:'24'}),true);
  const output=await fs.readFile(pdf);
  assert.equal(output.subarray(0,5).toString(),'%PDF-');
  assert.equal(count(output),2);
  console.log('PASS actual Electron page-export PDF selects two of three pages, Unicode destination');
  choice={filePath:html};
  assert.equal(await save('html'),true);
  assert.match(await fs.readFile(html,'utf8'),/Export page three/);
  console.log('PASS actual Electron savePage HTMLOnly, Unicode destination');
  choice={canceled:true};
  assert.equal(await save('pdf'),null);
  assert.deepEqual(await fs.readFile(pdf),output);
  console.log('PASS cancelled picker preserves existing PDF');
  const pending=defer(); choice=pending.promise;
  const before=save('pdf'); token=null; permitted=false; token=Symbol(); permitted=true;
  pending.resolve({filePath:pdf});
  assert.equal(await before,false); assert.deepEqual(await fs.readFile(pdf),output);
  assert.equal((await fs.readdir(root)).some(name=>name.startsWith('.sultan-export-')),false);
  choice={filePath:pdf}; assert.equal(await save('pdf',{pages:'2',margin:'0'}),true);
  assert.equal(count(await fs.readFile(pdf)),1);
  console.log('PASS stale picker rejects after session rotation; immediate retry writes one page and leaves no staging directory');
}
(async()=>{
  let code=0;
  watchdog=setTimeout(()=>{console.error('FAIL native export fixture timed out');app.exit(1);},60000);
  try {await run();} catch(err){code=1;console.error('FAIL native export fixture',err);}
  finally {
    clearTimeout(watchdog);
    try{if(win&&!win.isDestroyed())win.destroy();}catch{}
    try{server?.close();}catch{}
    // Chromium profile files may still be open on Windows until app exit. The
    // parent process removes this disposable folder after the engine exits.
    if(root)console.log('Native export temporary profile: '+root);
    app.exit(code);
  }
})();
