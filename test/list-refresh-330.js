'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { refreshDecision, readList, readListWithIncludes, CORE } = require('../filter-lists');
const now = 1700000000000, H = 3600000, D = 24 * H, main = CORE[0], other = 'https://lists.test/mine.txt', lists = [main, other];
const full = Array.from({length:10},(_,i)=>'||ad'+i+'.test^').join('\n');
const short = '||new.test^';
const previous = { counts: [[main,10],[other,10]], gone: [], tries: 0, next: 0 };
const decide = (texts, state = previous, time = now, hasSaved = true) => refreshDecision({ lists, texts, previous: state, now: time, hasSaved });
test('missing, empty, much shorter and incomplete keep the whole set',()=>{
  for(const candidate of [[],[[other,'! empty']],[[other,short]],[[other,full,false]]]){
    const d=decide([[main,full],...candidate]);
    assert(d.hold);assert.deepEqual(d.state,{counts:previous.counts,gone:[[other,now]],tries:1,next:now+H});
  }
  const well=decide([[main,full],[other,full]]);assert(!well.hold);assert.deepEqual([well.state.gone,well.state.next],[[],0]);
});
test('asks three times by the hour, then twice a day',()=>{
  let state=previous,time=now;const waits=[];
  for(let i=0;i<6;i++){const d=decide([[main,full]],state,time);waits.push((d.state.next-time)/H);state=d.state;time=d.state.next;}
  assert.deepEqual(waits,[1,1,1,12,12,12]);
});
test('a dead list of your own holds the others back for two days, a main list for fourteen',()=>{
  let d=decide([[main,full]]);
  assert(decide([[main,full]],d.state,now+2*D-1).hold);
  d=decide([[main,full]],d.state,now+2*D);assert(!d.hold);assert.equal(d.state.next,0);
  assert(!decide([[main,full]],d.state,now+3*D).hold);
  // ... and a main list that goes missing later is still waited for
  const later=decide([],d.state,now+30*D);assert(later.hold);assert.equal(later.state.next,now+30*D+H);
  d=decide([[other,full]]);assert(decide([[other,full]],d.state,now+14*D-1).hold);assert(!decide([[other,full]],d.state,now+14*D).hold);
});
test('no list at all never empties the rules, however long',()=>{
  assert(decide([],undefined,now,false).hold); // nor does a new install save an empty set
  const d=decide([]);assert(d.hold);const year=decide([],d.state,now+365*D);assert(year.hold);assert.deepEqual(year.state.counts,previous.counts);
});
test('a list that stays shorter is accepted in the end; a new install takes what is there; a wrong clock starts again',()=>{
  const texts=[[main,full],[other,short]], d=decide(texts), end=decide(texts,d.state,now+2*D);
  assert(!end.hold);assert.deepEqual(end.state.counts,[[main,10],[other,1]]);assert.deepEqual(decide(texts,end.state,now+3*D).state.gone,[]);
  const first=decide([[main,full]],undefined,now,false);assert(!first.hold);assert.equal(first.state.next,now+H);
  assert.deepEqual(decide([[main,full]],d.state,now-1000).state.gone,[[other,now-1000]]);
  for(const junk of [null,'x',{counts:'x',gone:[1,['a']],tries:'x'}])assert(decide([],junk).hold);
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
test('the worker builds nothing while the old set is kept',async()=>{
  const {run}=require('../list-work'), {FiltersEngine, Request}=require('@ghostery/adblocker');
  const texts=[[main,full],[other,short]], refresh={lists,previous,hasSaved:true,now};
  const held=await run('ads',{texts,refresh});
  assert(held.decision.hold);assert.equal(held.engine,undefined);assert.equal(held.popups,undefined);
  const end=await run('ads',{texts,refresh:{...refresh,previous:held.decision.state,now:now+2*D}});
  assert(!end.decision.hold);
  const engine=FiltersEngine.deserialize(end.engine);
  assert(engine.match(Request.fromRawDetails({url:'https://new.test/a',type:'script'})).match);
  assert(engine.match(Request.fromRawDetails({url:'https://ad0.test/a',type:'script'})).match);
});
