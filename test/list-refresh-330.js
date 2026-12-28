'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { refreshDecision, HOLD_MS, readList, readListWithIncludes, CORE } = require('../filter-lists');
const now = 1700000000000, lists = ['a','b'];
const full = Array.from({length:10},(_,i)=>'||ad'+i+'.test^').join('\n');
const short = '||new.test^';
const previous = { counts: [['a',10],['b',10]], since:null };
function decision(texts, state=previous, time=now, hasSaved=true) {
  return refreshDecision({ lists, texts, previous:state, now:time, hasSaved });
}
test('missing, empty, truncated and incomplete include hold entire prior set',()=>{
  for(const candidate of [[],[['b','! empty']], [['b',short]], [['b',full,false]]]){
    const d=decision([['a',full],...candidate]);
    assert(d.hold&&d.retry);assert.equal(d.missing,1);assert.deepEqual(d.state,{counts:previous.counts,since:now});
  }
});
test('persistent failure does not restart timer; shorter list accepted at 14 days',()=>{
  const texts=[['a',full],['b',short]], d=decision(texts);
  const later=decision(texts,d.state,now+HOLD_MS-1);assert(later.hold);assert.equal(later.state.since,now);
  const end=decision(texts,later.state,now+HOLD_MS);assert(!end.hold&&!end.retry);assert.deepEqual(end.state,{counts:[['a',10],['b',1]],since:now});
  assert.equal(decision(texts,end.state,now+HOLD_MS+1).missing,0);
  const stillMissing=decision([['a',full]],end.state,now+HOLD_MS+1);assert(!stillMissing.hold&&!stillMissing.retry);
});
test('recovery resets timer; first install can take available lists; backwards clock resets',()=>{
  const d=decision([['a',full]]);
  assert.equal(decision([['a',full],['b',full]],d.state).state.since,null);
  assert(!decision([['a',full]],{},now,false).hold);
  assert.equal(decision([['a',full]],d.state,now-1000).state.since,now-1000);
  assert.equal(refreshDecision({lists:['a'],texts:[['a',full]],previous,hasSaved:true,now}).missing,0);
});
test('reject empty, header only, malformed and partial HTTP bodies',async()=>{
  for(const text of ['', '! header\n# comment','! header\n<html>error</html>'])await assert.rejects(readList(new Response(text)));
  await assert.rejects(readList(new Response(full,{status:206})));
  await assert.rejects(readList(new Response(full,{headers:{'content-length':'999'}})));
  assert.equal(await readList(new Response(full)),full);
});
test('include failure is reported without throwing away available parent',async()=>{
  const parent=full+'\n!#include part.txt';let n=0;
  const out=await readListWithIncludes(new Response(parent),CORE[0],async()=>{throw Error('offline')},()=>n++);
  assert.equal(out,parent);assert.equal(n,1);
});
test('real worker does not build on hold, builds available rules once deadline elapses',async()=>{
  const {run}=require('../list-work'), {FiltersEngine, Request}=require('@ghostery/adblocker');
  const texts=[['a',full],['b',short]], refresh={lists,previous,hasSaved:true,now};
  const held=await run('ads',{texts,refresh});
  assert(held.decision.hold);assert.equal(held.engine,undefined);assert.equal(held.popups,undefined);
  const end=await run('ads',{texts,refresh:{...refresh,previous:held.decision.state,now:now+HOLD_MS}});
  assert(!end.decision.hold);
  const engine=FiltersEngine.deserialize(end.engine);
  assert(engine.match(Request.fromRawDetails({url:'https://new.test/a',type:'script'})).match);
  assert(engine.match(Request.fromRawDetails({url:'https://ad0.test/a',type:'script'})).match);
});
