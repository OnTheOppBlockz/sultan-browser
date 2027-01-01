'use strict';
// Subprocess exit without finally simulates application loss, not a physical power cut.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const test=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const unfinished=require('../unfinished');
async function child(dir,kind,cut){
  const final=path.join(dir,'output.mp4'),ctx={unlocked:{},mode:'real',vaultKey:crypto.randomBytes(32),
    unfinished:unfinished(()=>path.join(dir,'unfinished.json')),userFile:n=>path.join(dir,n)};
  const api=require('../private-video-files')(ctx);
  const before=api.snapshot(final);
  const sink=new api.FileSink(final);sink.append(Buffer.from('complete-new-video'));await sink.close();
  const rename=fs.renameSync,link=fs.linkSync;
  const publish=(fn,a,b)=>{
    if(b===final&&cut==='before')process.exit(77);
    const out=fn(a,b);
    if(b===final&&cut==='after')process.exit(77);
    return out;
  };
  fs.renameSync=(a,b)=>publish(rename,a,b);
  fs.linkSync=(a,b)=>{
    if(kind==='copy'&&b!==final)throw Object.assign(new Error('links unsupported'),{code:'ENOTSUP'});
    return publish(link,a,b);
  };
  const tx=await api.commitStages([{sink,before}],ctx.unlocked);
  tx.finish();
  process.exit(0);
}
if(process.argv[2]==='--child')child(...process.argv.slice(3)).catch(e=>{console.error(e);process.exit(1)});
else for(const kind of ['old','new','copy'])for(const cut of ['before','after']){
  test('private video process stop '+kind+' '+cut,t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-350-video-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const file=path.join(dir,'output.mp4');
    if(kind!=='new')fs.writeFileSync(file,'complete-old-video');
    const result=spawnSync(process.execPath,[__filename,'--child',dir,kind,cut],{encoding:'utf8',timeout:10000});
    assert.equal(result.status,77,result.stderr);
    // Simulate the usual startup cleanup using the same actual journal.
    unfinished(()=>path.join(dir,'unfinished.json')).clean();
    if(kind==='new'&&cut==='before')assert.equal(fs.existsSync(file),false);
    else assert.equal(fs.readFileSync(file,'utf8'),cut==='after'?'complete-new-video':'complete-old-video');
    assert.ok(!fs.readdirSync(dir).some(n=>n.startsWith('.sultan-part-')));
  })
}
