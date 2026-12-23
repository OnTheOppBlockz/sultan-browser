'use strict';
// Real Electron guest printToPDF through unchanged page-export handler. Only
// picker & IPC ownership adapters are synthetic. No physical printer.
const assert=require('node:assert/strict');
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {once}=require('node:events');
const {install}=require('../page-export');
const {pageStream,measure}=require('./pdf-fixture-margins');
const html='<!doctype html><meta charset="utf-8"><title>Margin fixture</title>'+
  '<style>html,body{margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
  '.band{position:fixed;left:0;right:0;height:24px}.top{top:0;background:#ff0000}.bottom{bottom:0;background:#0000ff}</style>'+
  '<div class="top band"></div><div class="bottom band"></div><div style="height:1px"></div>';
let win,server,watchdog;
async function run(){
  const profile=process.env.SULTAN_MARGIN_PROFILE,evidence=process.env.SULTAN_MARGIN_EVIDENCE;
  assert(profile&&evidence&&path.isAbsolute(profile)&&path.isAbsolute(evidence));
  app.setPath('userData',profile);await app.whenReady();
  console.log('Native PDF margin fixture Electron '+process.versions.electron+' on '+process.platform);
  server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(req.url==='/fixture'?html:'<!doctype html><title>Host</title>');});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  win=new BrowserWindow({show:false,webPreferences:{webviewTag:true,nodeIntegration:false,contextIsolation:true,sandbox:true}});
  await win.loadURL(origin+'/host');
  const attached=once(win.webContents,'did-attach-webview');
  await win.webContents.executeJavaScript(`(()=>{const v=document.createElement('webview');v.src=${JSON.stringify(origin+'/fixture')};document.body.append(v)})()`);
  const [,guest]=await attached;
  let ready=false;
  for(let i=0;i<100;i++){
    if(guest.getURL()===origin+'/fixture'&&!guest.isLoadingMainFrame()){
      try {if(await guest.executeJavaScript('document.readyState==="complete"&&document.querySelectorAll(".band").length===2')){ready=true;break;}}catch{}
    }
    await new Promise(r=>setTimeout(r,100));
  }
  assert(ready,'guest not ready');assert.equal(guest.getType(),'webview');assert.equal(guest.hostWebContents,win.webContents);
  let handler,choice;const token=Symbol(),event={sender:win.webContents};
  install({ipcMain:{handle(name,fn){assert.equal(name,'page:export');handler=fn;}},
    owner:()=>win,session:()=>token,allowed:e=>e===event,
    tabContents:(e,id)=>e===event&&id===guest.id?guest:null,
    dialog:{showSaveDialog:()=>Promise.resolve(choice)}});
  const summary={electron:process.versions.electron,platform:process.platform,units:'PDF points',geometryRoundingPoints:1,measured:[]};
  const save=()=>fs.writeFile(path.join(evidence,'measurements.json'),JSON.stringify(summary,null,2));
  async function read(name,bytes){
    const p=pageStream(bytes);
    await fs.writeFile(path.join(evidence,name+'-decoded.txt'),p.content);
    const d=measure(p.box,p.content);
    const record={name,...d};summary.measured.push(record);await save();
    console.log('NATIVE PDF GEOMETRY '+JSON.stringify(record));
    return record;
  }
  const guestDefault=await guest.printToPDF({printBackground:true});
  await fs.writeFile(path.join(evidence,'default-direct.pdf'),guestDefault);
  const direct=await read('default-direct',guestDefault);
  for(const [margin,points] of [['default',null],['0',0],['24',18],['48',36],['96',72]]){
    const name='margin-'+margin;const file=path.join(evidence,name+'.pdf');
    choice={filePath:file};
    assert.equal(await handler(event,guest.id,'pdf',{pages:'1',margin}),true,'export '+margin);
    const d=await read(name,await fs.readFile(file));
    assert.deepEqual(d.box,direct.box,'paper size unchanged');
    // 1 PDF point allows native raster/Skia layout quantization; this is a
    // dimension measurement, never a pixel-regression tolerance.
    for(const [edge,actual] of Object.entries(d.margins)){
      const expected=points===null?direct.margins[edge]:points;
      assert(Math.abs(actual-expected)<=1,margin+' '+edge+': actual='+actual+' expected='+expected);
    }
    for(const [edge,actual] of [['left',d.bottomLeft],['right',d.bottomRight]]){
      const expected=points===null?direct.margins[edge]:points;
      assert(Math.abs(actual-expected)<=1,margin+' bottom '+edge+': actual='+actual+' expected='+expected);
    }
    console.log('PASS real guest PDF '+margin+' measured all four margins and bottom band edges');
  }
  assert.equal((await fs.readdir(evidence)).filter(f=>f.startsWith('.sultan-export-')).length,0);
  console.log('PASS native export leaves no staging directory');
}
(async()=>{
  let code=0;watchdog=setTimeout(()=>{console.error('FAIL native PDF margin timed out');app.exit(1);},60000);
  try{await run();}catch(e){code=1;console.error('FAIL native PDF margin fixture',e);}
  finally{clearTimeout(watchdog);try{if(win&&!win.isDestroyed())win.destroy();}catch{}try{server?.close();}catch{}app.exit(code);}
})();
