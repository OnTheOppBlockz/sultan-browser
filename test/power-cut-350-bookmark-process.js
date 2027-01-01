'use strict';
// Sudden process exit, no finally, real journal recovery. Physical power loss
// and Windows/removable filesystem behavior still require native verification.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
const test=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const unfinished=require('../unfinished'),model=require('../bookmarks');
const favorites=[{title:'Synthetic favorite',url:'https://example.invalid/'}];
async function child(dir,cut){
  const final=path.join(dir,'favorites.html'),handlers={};
  const ctx={fromUI:()=>true,mode:'real',vaultKey:Buffer.alloc(32),unlocked:{},favorites,T:s=>s,unfinished:unfinished(()=>path.join(dir,'unfinished.json'))};
  const electron={ipcMain:{handle:(n,fn)=>handlers[n]=fn},dialog:{showSaveDialog:async()=>({filePath:final})}};
  const load=Module._load;
  try {Module._load=function(n,...a){return n==='electron'?electron:load.call(this,n,...a)};require('../saved-logins')(ctx)}finally{Module._load=load}
  const open=fs.promises.open,write=fs.promises.writeFile,rename=fs.renameSync;
  fs.promises.open=async function(p,...a){
    const stage=path.basename(p).startsWith('.sultan-part-');
    if(stage&&cut==='open')process.exit(77);
    const h=await open.call(this,p,...a);
    if(stage&&cut==='write')h.writeFile=async data=>{await h.write(String(data).slice(0,20));process.exit(77)};
    if(stage&&cut==='flush'){const sync=h.sync.bind(h);h.sync=async()=>{await sync();process.exit(77)}}
    return h;
  };
  fs.promises.writeFile=async function(p,data,...a){
    if(cut==='open')process.exit(77);
    if(cut==='write'){await write.call(this,p,String(data).slice(0,20),...a);process.exit(77)}
    if(cut==='flush'){await write.call(this,p,data,...a);process.exit(77)}
    return write.call(this,p,data,...a);
  };
  fs.renameSync=function(a,b){if(b===final&&cut==='before')process.exit(77);const out=rename.call(this,a,b);if(b===final&&cut==='after')process.exit(77);return out};
  await handlers['bookmarks:export']({});process.exit(0);
}
if(process.argv[2]==='--child')child(...process.argv.slice(3)).catch(e=>{console.error(e);process.exit(1)});
else for(const cut of ['open','write','flush','before','after'])test('bookmark export process stop '+cut,t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-350-bookmark-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'favorites.html');fs.writeFileSync(file,'complete-old-export');
  const p=spawnSync(process.execPath,[__filename,'--child',dir,cut],{encoding:'utf8',timeout:10000});
  assert.equal(p.status,77,p.stderr);
  unfinished(()=>path.join(dir,'unfinished.json')).clean();
  assert.equal(fs.readFileSync(file,'utf8'),cut==='after'?model.html(favorites,'Bookmarks'):'complete-old-export');
  assert.ok(!fs.readdirSync(dir).some(n=>n.startsWith('.sultan-part-')));
});
