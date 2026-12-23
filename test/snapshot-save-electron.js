// Verification-only: actual Electron nativeImage + actual snapshot.js + temp disk.
// Injected dialog/guest, no native dialog UI claims.
'use strict';
const { app,nativeImage } = require('electron');
const { install } = require('../snapshot');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQDewHAAF0APbQfZZeAAAAAElFTkSuQmCC','base64');
app.whenReady().then(async()=>{
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(),'sultan-native-save-handler-'));
  try {
    let handler, cancel=true, dialogCount=0;
    const target=path.join(scratch,'fixture.png'), event={};
    const guest={getType:()=> 'webview',getURL:()=> 'https://example.test/fixture',isDestroyed:()=>false};
    install({
      ipcMain:{handle(name,fn){assert.equal(name,'page:snapshot');handler=fn;}},
      nativeImage, window:()=>null, allowed:e=>e===event, tabContents:(e,id)=>e===event&&id===17?guest:null,
      dialog:{async showSaveDialog(){dialogCount++;return {canceled:cancel,filePath:target};}}
    });
    const expected=nativeImage.createFromBuffer(bytes);
    assert.equal(expected.isEmpty(),false);
    assert.equal(await handler(event,17,'save',bytes),false);
    await assert.rejects(fs.stat(target), { code:'ENOENT' });
    cancel=false;
    assert.equal(await handler(event,17,'save',bytes),true);
    const png=await fs.readFile(target), actual=nativeImage.createFromBuffer(png);
    assert.equal(actual.isEmpty(),false);
    assert.deepEqual(actual.getSize(), {width:1,height:1});
    assert.deepEqual(actual.toBitmap(),expected.toBitmap());
    assert.equal(dialogCount,2);
    console.log('PASS  actual Electron nativeImage snapshot save backend cancel and PNG pixel match (injected dialog response)');
  } finally { await fs.rm(scratch,{recursive:true,force:true}); }
}).then(()=>app.exit(0),err=>{console.error(err);app.exit(1)});
