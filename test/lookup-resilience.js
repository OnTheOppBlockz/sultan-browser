// node --test test/lookup-resilience.js   (all connections and disk failures simulated)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { linkIn, linksIn } = require('../default-browser');
const dns = require('../dns-lookup');
const sites = require('../site-lists');
const wire = host => Buffer.concat([...host.split('.').map(s => Buffer.from([s.length,...Buffer.from(s)])),Buffer.from([0])]);
function record(owner, data, cls=1) { const head=Buffer.alloc(10);head.writeUInt16BE(5,0);head.writeUInt16BE(cls,2);head.writeUInt16BE(data.length,8);return Buffer.concat([owner,head,data]); }
function reply(host, ...records) { const msg=Buffer.concat([dns.question(host),...records]);msg.writeUInt16BE(0x8180,2);msg.writeUInt16BE(records.length,6);return msg; }
const pointer = Buffer.from([0xc0,12]);
test('argv parser skips malformed candidates and bounds multiple normal links', () => {
  const args=['Sultan.exe','--','https:///a.test','file:///C:/x','https://','https://user:dummy@a.test','https://a.test/\n','https://a.test\\bad','HTTPS://bücher.test/שלום','http://[::1]:8080/'];
  assert.equal(linkIn(args),'https://xn--bcher-kva.test/%D7%A9%D7%9C%D7%95%D7%9D');
  assert.deepEqual(linksIn(args),['https://xn--bcher-kva.test/%D7%A9%D7%9C%D7%95%D7%9D','http://[::1]:8080/']);
  assert.equal(linksIn(['Sultan.exe',...Array.from({length:50},(_,i)=>'https://a.test/'+i)]).length,10);
  assert.equal(linkIn([null]),'');assert.equal(linkIn(null),'');
});
test('DNS canonicalizes IDN and final root dot; rejects invalid labels and wire lengths', () => {
  assert.deepEqual(dns.question('Bücher.test.'),dns.question('xn--bcher-kva.test'));
  for(const h of ['a..test','a/b.test','a.test:80','a test','a'.repeat(64)+'.test',Array(5).fill('a'.repeat(63)).join('.')])assert.throws(()=>dns.question(h));
});
test('valid compressed CNAME reply, selected provider and chain only', async () => {
  const asked=[];const result=await dns.lookup('quad9','One.test',async(url,options)=>{
    asked.push(new URL(url).hostname);assert.deepEqual(options.body,dns.question('one.test'));assert(options.signal);
    return new Response(reply('one.test',record(wire('different.test'),wire('extra.test')),record(pointer,wire('two.test')),record(wire('two.test'),wire('three.test'))));
  });
  assert.deepEqual(asked,['dns.quad9.net']);assert.deepEqual(result,['two.test','three.test']);
});
test('unexpected question, incomplete answer and unsuccessful HTTP reply handled', async () => {
  const wrong=reply('other.test',record(pointer,wire('reply.test')));await assert.rejects(dns.lookup('cloudflare','one.test',async()=>new Response(wrong)));
  const original=reply('one.test',record(pointer,wire('reply.test')));await assert.rejects(dns.lookup('cloudflare','one.test',async()=>new Response(original.subarray(0,original.length-1))));
  await assert.rejects(dns.lookup('cloudflare','one.test',async()=>new Response('',{status:503})));
  let called=false;await assert.rejects(dns.lookup('invalid','one.test',async()=>{called=true;}));assert.equal(called,false);
});
test('slow provider cancelled and temporary errors returned without fallback provider', async () => {
  let signal;await assert.rejects(dns.lookup('quad9','one.test',(_,opts)=>{signal=opts.signal;return new Promise(resolve=>setTimeout(()=>resolve(new Response(reply('one.test'))),100));},{timeoutMs:20}),/timed out/);assert(signal.aborted);
  await assert.rejects(dns.lookup('cloudflare','one.test',async()=>{throw Error('offline');}),/offline/);
});
test('DNS body bound and DNS negative answer',async()=>{
  await assert.rejects(dns.lookup('quad9','one.test',async()=>new Response(Buffer.alloc(65536))),/too large/);
  const msg=reply('one.test');msg.writeUInt16BE(0x8183,2);assert.deepEqual(await dns.lookup('quad9','one.test',async()=>new Response(msg)),[]);
});
function fixture(t, {old,fetchText,save,make}={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-lookups-'));const env=process.env.SULTAN_SITE_LISTS;
  process.env.SULTAN_SITE_LISTS=JSON.stringify({scam:['fixture1','fixture2']});
  t.after(()=>{if(env===undefined)delete process.env.SULTAN_SITE_LISTS;else process.env.SULTAN_SITE_LISTS=env;fs.rmSync(dir,{recursive:true,force:true});});
  const file=kind=>path.join(dir,kind+'.bin');
  const write=(f,data)=>fs.writeFileSync(f,data);
  if(old){write(file('scam'),old);fs.utimesSync(file('scam'),0,0);}
  return {file,list:sites.create({file,save:save||write,fetchText:fetchText|| (async()=> 'new.test'),make})};
}
const cache=names=>Buffer.from(sites.build([names]).buffer);
test('empty or interrupted download leaves previous list intact',async t=>{
  const old=cache('old.test');let second='';const f=fixture(t,{old,fetchText:async u=>u==='fixture1'?'new.test':second});
  assert.equal(await f.list.refresh(),false);assert.equal(f.list.kind('old.test'),'scam');assert.equal(f.list.kind('new.test'),'');assert.deepEqual(fs.readFileSync(f.file('scam')),old);
  second='also.test';assert.equal(await f.list.refresh(),true);assert.equal(f.list.kind('also.test'),'scam');
});
test('malformed binary cache is not accepted as complete; refresh recovers',async t=>{
  const f=fixture(t,{old:Buffer.concat([cache('old.test'),Buffer.from([0xff])])});assert.equal(f.list.kind('old.test'),'');assert.equal(await f.list.refresh(),true);assert.equal(f.list.kind('new.test'),'scam');
});
test('invalid built data and failed disk save retain known list',async t=>{
  const old=cache('old.test');let mode='invalid';const f=fixture(t,{old,make:()=>mode==='invalid'?Float64Array.from([NaN,1]):sites.build(['new.test']),save:()=>{throw Object.assign(Error('disk full'),{code:'ENOSPC'});}});
  assert.equal(await f.list.refresh(),false);assert.equal(f.list.kind('old.test'),'scam');mode='failed-save';assert.equal(await f.list.refresh(),false);assert.equal(f.list.kind('old.test'),'scam');assert.equal(f.list.kind('new.test'),'');assert.deepEqual(fs.readFileSync(f.file('scam')),old);
});
test('simultaneous refresh shares work and saves only typed array view bytes',async t=>{
  let fetched=0,saved=0;const actual=sites.build(['new.test']);const backing=Float64Array.from([0,...actual,Number.MAX_SAFE_INTEGER]);
  const f=fixture(t,{fetchText:async()=>{fetched++;return 'new.test';},make:()=>backing.subarray(1,2),save:(name,data)=>{saved++;fs.writeFileSync(name,data);}});
  const a=f.list.refresh(),b=f.list.refresh();assert.equal(a,b);assert.equal(await a,true);assert.equal(fetched,2);assert.equal(saved,2);assert.equal(fs.readFileSync(f.file('scam_verified')).byteLength,44+8);assert.equal(f.list.kind('new.test'),'scam');
});
test('first complete download remains usable if cache cannot be written',async t=>{
  const f=fixture(t,{save:()=>{throw Error('write failed');}});assert.equal(await f.list.refresh(),false);assert.equal(f.list.kind('new.test'),'scam');
});
test('local 200k synthetic fingerprints: correct positive/negative lookups',t=>{
  const names=Array.from({length:200000},(_,i)=>'host'+i.toString(36)+'.test');const list=sites.build([names.join('\n')]);assert.equal(list.length,200000);let start=performance.now();for(let i=0;i<10000;i++){assert(sites.has(list,'sub.'+names[(i*19)%names.length]));assert(!sites.has(list,'no'+i+'.invalid'));}t.diagnostic(`${list.byteLength} bytes typed array, ${(performance.now()-start)*1000/20000} µs/check including fixture/assertion overhead`);
});
