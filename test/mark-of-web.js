'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { markOfWeb } = require('../mark-of-web');
const file = 'C:\\Downloads\\test.txt';
const stream = file + ':Zone.Identifier';
const error = code => Object.assign(new Error(code), { code });
function fixture({ existing, writeError, missing, directory, statError } = {}) {
  const calls = [];
  return {calls, io: {
    async lstat(p) {
      calls.push(['stat',p]);
      if (p === file) {
        if (missing) throw error('ENOENT');
        return {isFile:()=>!directory};
      }
      if (statError) throw error(statError);
      if (p === stream && existing) return {};
      throw error('ENOENT');
    },
    async writeFile(...args) {
      calls.push(['write',...args]);
      if (writeError) throw error(writeError);
    },
  }};
}
test('adds only the Internet zone with exclusive creation, no address', async()=>{
  const f=fixture();
  assert.equal(await markOfWeb(file,{platform:'win32',io:f.io}),'marked');
  assert.deepEqual(f.calls,[['stat',file],['stat',stream],['write',stream,'[ZoneTransfer]\r\nZoneId=3\r\n',{encoding:'utf8',flag:'wx'}]]);
});
test('existing mark and exclusive-create race preserve original stream', async()=>{
  const f=fixture({existing:true});
  assert.equal(await markOfWeb(file,{platform:'win32',io:f.io}),'existing');
  assert.equal(f.calls.length,2);
  const race=fixture({writeError:'EEXIST'});
  assert.equal(await markOfWeb(file,{platform:'win32',io:race.io}),'existing');
  assert.equal(race.calls[2][3].flag,'wx');
});
test('missing files, directories, unsupported volumes and access errors never throw', async()=>{
  for(const [options,result] of [[{missing:true},'unavailable'],[{directory:true},'skipped'],[{statError:'EINVAL'},'unavailable'],[{writeError:'ENOTSUP'},'unavailable'],[{writeError:'EPERM'},'unavailable'],[{writeError:'ENOSPC'},'unavailable']]){
    const f=fixture(options); assert.equal(await markOfWeb(file,{platform:'win32',io:f.io}),result);
    if(options.missing||options.directory||options.statError) assert.equal(f.calls.some(c=>c[0]==='write'),false);
  }
});
test('non-Windows, relative, stream and device paths do no IO',async()=>{
  for(const [name,platform] of [[file,'linux'],[file,'darwin'],['test.txt','win32'],['C:\\a.txt:other','win32'],['\\\\.\\Device\\file','win32'],['C:relative','win32']]){
    const f=fixture();assert.equal(await markOfWeb(name,{platform,io:f.io}),'skipped');assert.deepEqual(f.calls,[]);
  }
});
test('native NTFS mark preserves file payload and an existing stream',{skip:process.platform!=='win32'},async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sultan-zone-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const p=path.join(dir,'dummy.txt'), ads=p+':Zone.Identifier';
  await fs.writeFile(p,'benign fixture');
  assert.equal(await markOfWeb(p),'marked');assert.equal(await fs.readFile(p,'utf8'),'benign fixture');
  assert.equal(await fs.readFile(ads,'utf8'),'[ZoneTransfer]\r\nZoneId=3\r\n');
  await fs.writeFile(ads,'[ZoneTransfer]\r\nZoneId=2\r\n');
  assert.equal(await markOfWeb(p),'existing');assert.equal(await fs.readFile(ads,'utf8'),'[ZoneTransfer]\r\nZoneId=2\r\n');
});
test('finished transfer starts marking; open waits and stale row does not open', async()=>{
  const Module=require('node:module');
  const name=require.resolve('../download-actions');
  const before=Module._load;
  const calls=[];
  let release;
  try {
    Module._load=function(id,...args){
      if(id==='./mark-of-web')return {markOfWeb:p=>{calls.push(p);return new Promise(r=>{release=r;});}};
      return before.call(this,id,...args);
    };
    delete require.cache[name];
    const {finished,act,waitForMark}=require('../download-actions');
    const interrupted=finished({getURLChain:()=>[]},'interrupted');
    await waitForMark(interrupted);
    assert.deepEqual(calls,[]);
    const row=finished({getSavePath:()=>file},'completed'), rows=new Map([[1,row]]);
    assert.deepEqual(calls,[file]);
    const opened=act(rows,1,'open',{open:()=>assert.fail('stale row opened')});
    rows.delete(1);release('marked');
    assert.equal(await opened,false);
    assert.equal(await waitForMark(row),'marked');
  } finally { Module._load=before;delete require.cache[name];}
});
