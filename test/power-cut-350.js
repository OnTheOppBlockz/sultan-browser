'use strict';
// Run with node --test test/power-cut-350.js. Real files, fake Electron.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const Module = require('node:module');
const bookmarks = require('../bookmarks');
const ERR = Object.assign(new Error('interrupted'), {code:'ENOSPC'});
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-350-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const file = path.join(root,'favorites.html'), old = '<html>old complete export</html>';
  fs.writeFileSync(file, old);
  const handlers = {}, ctx = {fromUI:()=>true, mode:'real', vaultKey:Buffer.alloc(32), unlocked:{},
    unfinished:require('../unfinished')(()=>path.join(root,'unfinished.json')), favorites:[{id:'one',title:'Example',url:'https://example.test/'}], T:s=>s};
  const electron = {ipcMain:{handle:(name, fn)=>{handlers[name]=fn;}}, dialog:{showSaveDialog:async()=>({filePath:file})}};
  const load = Module._load;
  try {
    Module._load = function(name,...args){return name==='electron'?electron:load.call(this,name,...args)};
    delete require.cache[require.resolve('../saved-logins')];
    require('../saved-logins')(ctx);
  } finally { Module._load=load; }
  return {file, root, old, ctx, export:()=>handlers['bookmarks:export']({}), wanted:bookmarks.html(ctx.favorites,'Bookmarks')};
}
for (const stage of ['open','write','sync','close','rename','after-rename']) {
  test('bookmark save interruption at '+stage, async t=>{
    const f=setup(t);
    const open=fs.promises.open, writeFile=fs.promises.writeFile, rename=fs.renameSync;
    try {
      fs.promises.open=async function(...args){
        if(stage==='open') throw ERR;
        const h=await open.apply(this,args);
        if(stage==='write') h.writeFile=async data=>{await h.write(String(data).slice(0,12));throw ERR;};
        if(stage==='sync') h.sync=async()=>{throw ERR;};
        if(stage==='close'){const close=h.close.bind(h);h.close=async()=>{await close();throw ERR;};}
        return h;
      };
      // Exercise pre-fix direct write on the same simulated disk too.
      fs.promises.writeFile=async function(file,data,...args){
        if(stage==='write'){await writeFile.call(this,file,String(data).slice(0,12),...args);throw ERR;}
        if(stage==='open') throw ERR;
        return writeFile.call(this,file,data,...args);
      };
      fs.renameSync=function(...args){
        if(stage==='rename'&&args[1]===f.file)throw ERR;
        const out=rename.apply(this,args);
        if(stage==='after-rename'&&args[1]===f.file)throw ERR;
        return out;
      };
      await f.export();
      const actual=fs.readFileSync(f.file,'utf8');
      assert.equal(actual,stage==='after-rename'?f.wanted:f.old);
      // A failure reported just after rename can leave the journal until next start.
      require('../unfinished')(()=>path.join(f.root,'unfinished.json')).clean();
      assert.deepEqual(fs.readdirSync(f.root),['favorites.html']);
    } finally {fs.promises.open=open;fs.promises.writeFile=writeFile;fs.renameSync=rename;}
    assert.deepEqual(await f.export(),{ok:true});
    assert.equal(fs.readFileSync(f.file,'utf8'),f.wanted);
  });
}
test('rename flushes destination directory after commit', {skip:process.platform==='win32'},t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-350-dir-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const from=path.join(root,'stage'), to=path.join(root,'final');
  fs.writeFileSync(from,'new'); fs.writeFileSync(to,'old');
  const flush=fs.fsyncSync, isDir=[];
  try {
    fs.fsyncSync=function(fd){ if(fs.fstatSync(fd).isDirectory())isDir.push(fs.readFileSync(to,'utf8')); return flush(fd); };
    require('../replace-file')(from,to);
  } finally { fs.fsyncSync=flush; }
  assert.deepEqual(isDir,['new']);
});
test('directory flush failure cannot claim the rename did not happen', {skip:process.platform==='win32'},t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-350-dir-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const from=path.join(root,'stage'), to=path.join(root,'final');
  fs.writeFileSync(from,'new');fs.writeFileSync(to,'old');
  const flush=fs.fsyncSync;
  try {
    fs.fsyncSync=()=>{throw ERR;};
    assert.doesNotThrow(()=>require('../replace-file')(from,to));
  } finally {fs.fsyncSync=flush;}
  assert.equal(fs.readFileSync(to,'utf8'),'new');
});
