// Source regression; no Electron or browser dependencies.
// Actual browser appearance and article extraction: node test/reader.js <Chrome path>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const reader = require(path.resolve(root,'reader.js'));
const url='https://example.test/article';
const defaults=reader.preferences(null);
const prefs=reader.preferences({theme:'trace',size:26,width:840,font:'Arial',spacing:2});
assert.deepEqual(prefs,{theme:'trace',size:26,width:840,font:'Arial',spacing:2});
assert.deepEqual(reader.preferences({theme:'constructor'}),defaults);
const generated=reader.script(1,url,'en-US',s=>s,prefs,'full');
assert(generated.includes('"trace":["#000000","#f5f5f5","#c4b5fd"]'));
assert(generated.includes('"motion":"full"'));
assert(reader.script(1,url,'en-US',s=>s,prefs,'reduced').includes('"motion":"off"'));
assert(reader.script(1,url,'en-US',s=>s,prefs,'off').includes('"motion":"off"'));
const source=read('reader.js');
assert(source.includes("['light', 'sepia', 'dark', 'trace']"));
assert(source.includes("['dark', 'trace'].includes(prefs.theme)"));
assert(source.includes("duration: 140, easing: 'ease-out'"));
assert(source.includes("duration: 140, easing: 'ease-in'"));
const first=source.indexOf("  const reduced = matchMedia("), last=source.indexOf('  const onKey =',first);
assert(first>=0 && last>first);
function lifecycle(initial, hidden=false, reduce=false, force=false) {
  let removals=0, restores=0, releases=0, plays=0;
  let resolve;
  const host={isConnected:true,remove(){removals++;this.isConnected=false;}};
  const media=p=>({matches:p.includes('reduced')?reduce:force,addEventListener(){},removeEventListener(){}});
  const wrap={animate(frames, opts){
    plays++; assert.equal(opts.duration,140); assert.equal(frames[1].opacity,0);
    return { finished:new Promise(r=>{resolve=r;}),cancel(){resolve();} };
  }};
  const document={hidden,documentElement:{style:{overflow:'hidden'}},removeEventListener(){}};
  const context=vm.createContext({document,host,wrap,matchMedia:media,motion:initial,
    window:{__sultanReader:{}},previous:{isConnected:true,focus(){restores++;}},
    overflow:'',onKey(){},removeEventListener(){},observer:{disconnect(){}},
    pending(){releases++;},getComputedStyle:()=>({opacity:'1'})});
  vm.runInContext(source.slice(first,last)+'\nthis.close=close; this.setMotion=setMotion;',context);
  return {context,document,resolve:()=>resolve(),stats:()=>({removals,restores,releases,plays})};
}
(async()=>{
  let supplied;
  await vm.runInNewContext(generated,{location:{href:url},window:{__sultanReader:{close:async m=>{supplied=m;}}}});
  assert.equal(supplied,'full');
  for(const [motion,hidden,reduce,force] of [['off',false,false,false],['full',true,false,false],
    ['full',false,true,false],['full',false,false,true]]) {
    const t=lifecycle(motion,hidden,reduce,force);
    await t.context.close();
    assert.deepEqual(t.stats(),{removals:1,restores:hidden?0:1,releases:1,plays:0});
    assert.equal(t.document.documentElement.style.overflow,'');
  }
  const t=lifecycle('full');
  const closing=t.context.close(); assert.equal(t.stats().removals,0);
  assert.equal(t.stats().plays,1);
  t.resolve(); await closing;
  assert.deepEqual(t.stats(),{removals:1,restores:1,releases:1,plays:1});
  await t.context.close(); assert.equal(t.stats().removals,1);
  const u=lifecycle('full'); const exit=u.context.close(); u.context.setMotion('off'); await exit;
  assert.equal(u.stats().removals,1);
  const main=require('./source')('main.js');
  assert(main.includes("if (settings.animations !== beforeMotion) updateReaderMotion()"));
  assert(main.includes("reader.script(id, url, tLang, T, saved, mode === 'real' ? settings.animations : 'off')"));
  const fn=main.slice(main.indexOf('function updateReaderMotion()'),main.indexOf("ipcMain.handle('reader:toggle'"));
  const calls=[];
  const shell={}; const make=(owned)=>({isDestroyed:()=>false,getType:()=> 'webview',hostWebContents:owned?shell:{},
    getURL:()=>url,executeJavaScriptInIsolatedWorld:(world,[{code}])=>{calls.push([world,code]);return Promise.resolve();}});
  vm.runInNewContext(fn+'\nupdateReaderMotion();',{mode:'real',settings:{animations:'off'},mainWin:{webContents:shell},
    isWebUrl:()=>true,webContents:{getAllWebContents:()=>[make(true),make(false)]}});
  assert.deepEqual(calls,[[1997,'window.__sultanReader?.setMotion("off")']]);
  console.log('PASS: Trace preferences/choices; finite close fade, no-motion gates, idempotent cleanup, current setting forwarded to owned guest only');
})().catch(err=>{console.error(err);process.exitCode=1;});
