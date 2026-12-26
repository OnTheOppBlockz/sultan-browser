// Hermetic fixtures: never download actual threat lists or contact sites.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { create, build, has, print } = require('../site-lists');
const raw = list => Buffer.from(list.buffer,list.byteOffset,list.byteLength);
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-site-cache-'));
  const env=process.env.SULTAN_SITE_LISTS;
  process.env.SULTAN_SITE_LISTS=JSON.stringify({scam:['synthetic-a','synthetic-b']});
  t.after(()=>{if(env===undefined)delete process.env.SULTAN_SITE_LISTS;else process.env.SULTAN_SITE_LISTS=env;fs.rmSync(dir,{recursive:true,force:true});});
  const file=kind=>path.join(dir,kind+'.bin');
  const write=(f,data)=>{fs.writeFileSync(f+'.tmp',data);fs.renameSync(f+'.tmp',f);};
  const open=(fetchText,save=write)=>create({file,save,fetchText});
  const stale=()=>fs.utimesSync(file('scam_verified'),0,0);
  return {file,write,open,stale};
}
const offline=async()=>{throw Error('offline fixture');};
const names=(prefix,n)=>Array.from({length:n},(_,i)=>prefix+i.toString(36)+'.test').join('\n');
test('valid host names normalize, deduplicate, reject bad labels and URL strings',()=>{
  const list=build(['BÜCHER.test\nXN--BCHER-KVA.TEST.\nvalid.test\nvalid.test\n-bad.test\nbad-.test\nbad..test\nfoo_bar.test\nhttps://wrong.test\nbücher.test/path\n1.2.3.4\n'+ 'x'.repeat(64)+'.test']);
  assert.equal(list.length,2);
  assert(has(list,'BÜCHER.test.'));assert(has(list,'sub.valid.test.'));
  for(const name of ['bad..test','-bad.test','bad-.test','valid.test.evil.test','notvalid.test','https://valid.test','1.2.3.4','bücher.test/path'])assert(!has(list,name),name);
});
test('registrable boundary avoids public-suffix blanket false positives while preserving real listed sites',()=>{
  // deterministic public suffix classifier fixture; package-backed integration verified in native CI.
  const getDomain=h=>h==='co.uk'||h==='github.io'?'':h.endsWith('.co.uk')?h.split('.').slice(-3).join('.'):h.endsWith('.github.io')?h.split('.').slice(-3).join('.'):h.split('.').slice(-2).join('.');
  const list=build(['co.uk\ngithub.io\nscam.co.uk\nscam.github.io'],getDomain);
  assert.equal(list.length,2);
  assert(has(list,'sub.scam.co.uk',getDomain));assert(has(list,'scam.github.io',getDomain));
  assert(!has(list,'wellknown.co.uk',getDomain));assert(!has(list,'wellknown.github.io',getDomain));
  const legacy=Float64Array.from([print('co.uk'),print('github.io')]).sort();
  assert(!has(legacy,'wellknown.co.uk',getDomain));assert(!has(legacy,'wellknown.github.io',getDomain));
});
test('fresh cache uses separate verified name; normal reload does not fetch again',async t=>{
  const f=fixture(t), first=f.open(async()=> 'new.test');
  assert(await first.refresh());
  assert(fs.existsSync(f.file('scam_verified')));assert(fs.existsSync(f.file('scam_previous')));
  assert(!fs.existsSync(f.file('scam')));
  let called=0;const second=f.open(async()=>{called++;return 'other.test';});
  assert.equal(second.kind('new.test'),'scam');assert(await second.refresh());assert.equal(called,0);
});
test('aligned truncation of primary is detected and backup stays available offline',async t=>{
  const f=fixture(t);assert(await f.open(async()=>names('entry',150)).refresh());
  const file=f.file('scam_verified'),b=fs.readFileSync(file);f.write(file,b.subarray(0,b.length-8));
  const reopened=f.open(offline);
  assert.equal(reopened.kind('entry0.test'),'scam');assert.equal(await reopened.refresh(),false);
  assert.equal(reopened.kind('entry0.test'),'scam');
});
test('same-length cache corruption recovers from older verified generation',async t=>{
  const f=fixture(t);let name='old.test';const first=f.open(async()=>name);
  assert(await first.refresh());f.stale();name='new.test';assert(await first.refresh());
  const file=f.file('scam_verified'),b=fs.readFileSync(file);b[b.length-1]^=1;f.write(file,b);
  const reopened=f.open(offline);assert.equal(reopened.kind('old.test'),'scam');
  assert.equal(reopened.kind('new.test'),'');
});
test('two damaged verified copies never silently downgrade to unverified legacy',async t=>{
  const f=fixture(t);assert(await f.open(async()=> 'good.test').refresh());
  for(const k of ['scam_verified','scam_previous'])f.write(f.file(k),Buffer.from('bad'));
  f.write(f.file('scam'),raw(build(['legacy.test'])));
  const reopened=f.open(offline);assert.equal(reopened.kind('legacy.test'),'');assert.equal(await reopened.refresh(),false);
});
test('legacy raw cache is provisional even when recent; verified generation replaces it',async t=>{
  const f=fixture(t);f.write(f.file('scam'),raw(build(['old.test'])));
  const opened=f.open(async()=> 'new.test');assert.equal(opened.kind('old.test'),'scam');assert(await opened.refresh());
  assert.equal(opened.kind('new.test'),'scam');assert.equal(opened.kind('old.test'),'');
  assert.deepEqual(fs.readFileSync(f.file('scam')),raw(build(['old.test'])));
});
test('comment-only source does not replace good protection even if other source succeeds',async t=>{
  const f=fixture(t);let partial=false;const opened=f.open(async u=>partial&&u==='synthetic-a'?'# header only\n':'good.test');
  assert(await opened.refresh());f.stale();partial=true;assert.equal(await opened.refresh(),false);assert.equal(opened.kind('good.test'),'scam');
});
test('major count shrink is rejected while keeping verified generation',async t=>{
  const f=fixture(t);let partial=false;const opened=f.open(async()=>names('host',partial?60:200));
  assert(await opened.refresh());f.stale();partial=true;
  const old=fs.readFileSync(f.file('scam_verified'));assert.equal(await opened.refresh(),false);assert.equal(opened.kind('host5j.test'),'scam');assert.deepEqual(fs.readFileSync(f.file('scam_verified')),old);
});
test('backup save failure retains current list and permits retry',async t=>{
  const f=fixture(t);let name='old.test',fail=false;
  const opened=f.open(async()=>name,(file,data)=>{if(fail&&file===f.file('scam_previous'))throw Error('disk full');f.write(file,data)});
  assert(await opened.refresh());f.stale();name='new.test';fail=true;assert.equal(await opened.refresh(),false);assert.equal(opened.kind('old.test'),'scam');
  fail=false;assert(await opened.refresh());assert.equal(opened.kind('new.test'),'scam');
});
test('failed primary save preserves previous copy on restart',async t=>{
  const f=fixture(t);let name='old.test',fail=false;
  const opened=f.open(async()=>name,(file,data)=>{if(fail&&file===f.file('scam_verified'))throw Error('disk full');f.write(file,data)});
  assert(await opened.refresh());f.stale();name='new.test';fail=true;assert.equal(await opened.refresh(),false);
  assert.equal(f.open(offline).kind('old.test'),'scam');assert.equal(opened.kind('new.test'),'');
});
test('large fixture memory and lookup timing',t=>{
  const input=names('large',600000),start=performance.now(),list=build([input]),buildMS=performance.now()-start;
  assert.equal(list.length,600000);assert.equal(list.byteLength,4800000);
  const check=performance.now();for(let i=0;i<10000;i++){assert(has(list,'sub.large'+((i*37)%600000).toString(36)+'.test'));assert(!has(list,'safe'+i+'.invalid'));}
  t.diagnostic('600k synthetic entries, '+list.byteLength+' bytes, build '+buildMS.toFixed(1)+'ms, '+((performance.now()-check)*1000/20000).toFixed(2)+'µs/lookup including fixture/assertions; no native PSL dependency in sandbox');
});
test('verified cache is bound to the list kind',async t=>{
  const f=fixture(t);
  process.env.SULTAN_SITE_LISTS=JSON.stringify({scam:['synthetic-scam'],adult:['synthetic-adult']});
  assert(await f.open(async url=>url==='synthetic-scam'?'scam.test':'adult.test').refresh());
  const a=f.file('adult_verified'),b=f.file('adult_previous');
  f.write(a,fs.readFileSync(f.file('scam_verified')));f.write(b,fs.readFileSync(f.file('scam_previous')));
  const reopened=f.open(offline);
  assert.equal(reopened.kind('scam.test'),'scam');assert.equal(reopened.kind('adult.test'),'');
});
let nativeDomain;try{nativeDomain=require('tldts-experimental').getDomain}catch{}
test('installed public-suffix package integration',{skip:!nativeDomain},()=>{
  const list=build(['co.uk\ngithub.io\nscam.co.uk\nscam.github.io']);
  assert.equal(list.length,2);
  assert(has(list,'sub.scam.co.uk'));assert(!has(list,'wellknown.co.uk'));assert(!has(list,'wellknown.github.io'));
});
