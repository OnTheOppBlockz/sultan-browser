// node test/url-skip-bounded.js [folder of freshly downloaded filter lists]
// No web access. All addresses below are invented; test the actual exported pipeline.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks'),{parse,load,target}=require('../url-skip');
const route=(rule,url,blocked=true)=>target(load(parse([rule])),new URL(url),()=>blocked);
const site='https://bounded.example',dest='https://fixture.invalid/a';
const longCases=[
  ['||bounded.example/redirect?*^q=http$doc,urlskip=?q',site+'/redirect?pad='+'x'.repeat(7800)+'&q='+dest,dest],
  ['||bounded.example/*/target/*^u=http$urlskip=?u',site+'/'+'x'.repeat(3800)+'/target/'+'y'.repeat(3800)+'/?u='+dest,dest],
  ['||bounded.example/next/http$urlskip=/\\/next\\/(http.+)/',site+'/next/'+dest+'z'.repeat(7800),dest+'z'.repeat(7800)],
  ['||bounded.example/*/next/http$urlskip=/\\/next\\/(http.+)/',site+'/'+'x'.repeat(100)+'/next/'+dest+'z'.repeat(7600),dest+'z'.repeat(7600)],
  ['||bounded.example/*/next/http$urlskip=/\\/next\\/(http.+)/',site+'/'+'x'.repeat(3800)+'/next/'+dest+'z'.repeat(3800),dest+'z'.repeat(3800)]
];
for(const [r,u,want] of longCases)assert.equal(route(r,u),want,'preserve long genuine redirects');
assert.equal(route('||bounded.example/p/http$urlskip=/\\/p\\/(http.*?)\\/END/',site+'/p/'+dest+'/END/trailing/END'),dest,'lazy capture');
assert.equal(route('||bounded.example/p/http$urlskip=/\\/p\\/(http.+)\\/END/',site+'/p/'+dest+'/END/trailing/END'),dest+'/END/trailing','greedy capture');
assert.equal(route('||bounded.example/*$urlskip=/\\/\\d{6}\\/(https?:[^?#]+)/',site+'/123456/'+dest+'?x=1'),dest,'bounded repeat and character class');
assert.equal(route('||bounded.example/x?url=$urlskip=?url -base64 /^a1(.*)$/ +https',site+'/x?url='+encodeURIComponent(Buffer.from('a1fixture.invalid/a').toString('base64'))),dest,'decoded anchored capture');
assert.equal(route('||bounded.example/Redirect?u=$urlskip=?u,match-case',site+'/redirect?u='+dest),'','exact case');
assert.equal(route('||bounded.example/Redirect?u=$urlskip=?u',site+'/redirect?u='+dest),dest,'case-insensitive');
assert.equal(route('||bounded.example/out|$urlskip=#',site+'/out#'+dest),'','end anchor');
assert.equal(route('||bounded.example/*$urlskip=?u','https://user@bounded.example/?u='+dest),'','source credentials never bypass');
assert.equal(route('||bounded.example/*$urlskip=?u',site+'/'+'x'.repeat(8200)+'?u='+dest),'','existing address length cap');
for(const raw of [
 '||bounded.example/*$urlskip=/(a+)+$/',
 '||bounded.example/*$urlskip=/(?=(a+))a/',
 '||bounded.example/*$urlskip=/(a)\\1/',
 '||bounded.example/*$urlskip=/(a|aa)+/',
 '||bounded.example/*$urlskip=/(a{999})/',
 '||bounded.example/*$urlskip=/(a)(b)/'
])assert.equal(parse([raw]).length,0,'unsupported regex must not be installed: '+raw);
// Cache entries also go through validation; forged/invalid rows are ignored.
const forged=load([null,{},['bounded.example','',null,false],['bounded.example','',['/(a+)+$/'],false],['bounded.example','(a+)+',['?u'],false],['bounded.example','',['?u',42],false]]);
assert.equal(forged.size,0);
// The accepted grammar can still express pathological ambiguous wildcard suffixes.
// They must exhaust our explicit work budget instead of handing them to native RegExp.
const raw='||bounded.example/*x*x*x*x*x*x*x*x*x*z$urlskip=?u',stress=site+'/'+'x'.repeat(7800)+'?u='+dest;
const rules=load(parse([raw]));assert.equal(rules.size,1,'positive accepted wildcard fixture');
const begin=performance.now();assert.equal(target(rules,new URL(stress),()=>true),'');
const elapsed=performance.now()-begin;assert(elapsed<1000,'bounded adversarial match exceeded generous hang guard: '+elapsed);
const re='||bounded.example/*$urlskip=/__(.*)__;!!/';
assert.equal(route(re,site+'/'+'__'.repeat(3800)),'','unanchored repeated capture terminates');
assert.equal(route('||bounded.example/x?u=$urlskip=?u',site+'/x?u='+dest),dest,'ordinary redirect still works after exhausted budget');
console.log('PASS bounded URL-skip grammar, long valid redirects, greedy/lazy captures, cache validation, and adversarial budget ('+elapsed.toFixed(2)+' ms)');
if(process.argv[2]){
 const texts=fs.readdirSync(process.argv[2]).filter(f=>f.endsWith('.txt')).map(f=>fs.readFileSync(path.join(process.argv[2],f),'utf8'));
 console.log('Accepted current patterns:',parse(texts).length);
}
