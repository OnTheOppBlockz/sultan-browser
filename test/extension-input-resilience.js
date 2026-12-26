'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const {unpack, readManifest, PackageError} = require('../extension-files');
const {build, decide} = require('../extension-rules');
const fixture = t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-package-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  return root;
};
function archive(name, value) {
  const n = Buffer.from(name), data = Buffer.from(value);
  const local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50); central.writeUInt32LE(0x02014b50); end.writeUInt32LE(0x06054b50);
  for (const [header, at] of [[local,14],[central,16]]) {
    header.writeUInt32LE(zlib.crc32(data), at);
    header.writeUInt32LE(data.length, at+4); header.writeUInt32LE(data.length, at+8);
    header.writeUInt16LE(n.length, at+12);
  }
  end.writeUInt16LE(1,8); end.writeUInt16LE(1,10);
  end.writeUInt32LE(central.length+n.length,12); end.writeUInt32LE(local.length+n.length+data.length,16);
  return Buffer.concat([local,n,data,central,n,end]);
}
const manifest = {manifest_version:3, name:'Fixture', version:'1'};
test('valid ZIP and CRX-prefixed archives open; deterministic broken archives leave output empty', t => {
  const zip = archive('manifest.json', JSON.stringify(manifest));
  const root = fixture(t);
  for (const [i, bytes] of [zip, Buffer.concat([Buffer.from('437232340300000000000000','hex'),zip])].entries()) {
    const target = path.join(root, String(i)); fs.mkdirSync(target);
    unpack(bytes,target); assert.deepEqual(readManifest(target), manifest);
  }
  const empty = path.join(root,'empty'); fs.mkdirSync(empty);
  let seed=71;
  for(let n=0;n<100;n++) {
    const bytes=Buffer.alloc(n);
    for(let i=0;i<n;i++) {seed=(Math.imul(seed,1664525)+1013904223)>>>0; bytes[i]=seed>>>24;}
    assert.throws(()=>unpack(bytes,empty),PackageError);
  }
  for(const n of [0,1,21,zip.length-1,zip.length-9]) assert.throws(()=>unpack(zip.subarray(0,n),empty),PackageError);
  assert.deepEqual(fs.readdirSync(empty),[]);
});
test('large but reasonable manifest is readable; unreasonable metadata size is declined', t=>{
  const root=fixture(t), file=path.join(root,'manifest.json');
  fs.writeFileSync(file,JSON.stringify({...manifest,description:'x'.repeat(1024*1024)}));
  assert.equal(readManifest(root).description.length,1024*1024);
  fs.writeFileSync(file,JSON.stringify({...manifest,description:'x'.repeat(17*1024*1024)}));
  assert.throws(()=>readManifest(root),PackageError);
});
const run=(raws,url='https://good.test/a')=>decide([build(raws)],{url,type:'script',method:'GET',tab:1},()=>false,'chrome-extension://fixture');
test('malformed declarative rule fields are ignored while the remaining rules work',()=>{
  const broken=[null, {}, {action:{type:'block'},condition:[]},
    {action:{type:'block'},condition:{requestDomains:'bad.test'}},
    {action:{type:'block'},condition:{resourceTypes:[42]}},
    {action:{type:'block'},condition:{urlFilter:42}},
    {action:{type:'block'},priority:-1,condition:{}},
    {action:{type:'unknown'},condition:{}}];
  for(const item of broken) assert.equal(run([item]),null);
  const valid={id:1,action:{type:'block'},condition:{requestDomains:['good.test']}};
  assert.deepEqual(run([...broken,valid]),{cancel:true});
});
test('thousands of valid rules build and pick the right result',()=>{
  const many=Array.from({length:10000},(_,i)=>({id:i+1,action:{type:'block'},condition:{requestDomains:['site'+i+'.test']}}));
  assert.deepEqual(run(many,'https://site9999.test/a'),{cancel:true});
  assert.equal(run(many,'https://unmatched.test/a'),null);
});
