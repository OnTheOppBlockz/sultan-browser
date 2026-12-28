'use strict';
const assert = require('node:assert/strict'), test = require('node:test');
const F = require('../filter-lists'), worker = require('../list-work'), popup = require('../popup-ads');
const { FiltersEngine, Request } = require('@ghostery/adblocker');
const [A, B] = F.CORE, C = F.EXTRA[0], lists = [A,B,C], must = [A,B];
const rules = (name, n=100) => Array.from({length:n}, (_,i) => '||'+name+i+'.example^').join('\n');
const a = rules('a'), b = rules('b'), c = rules('c')+'\n||popup.example^$popup';
const prior = JSON.stringify([[A,a],[B,b],[C,c]]);
const plan = (texts, extra={}) => F.chooseSources({ lists, texts, previous:prior, previousUrls:lists, hasSaved:true, must, ...extra });
const hits = (engine, name) => engine.match(Request.fromRawDetails({url:'https://'+name+'.example/ad.js', sourceUrl:'https://site.example/',type:'script'})).match;

test('rejects empty, comment-only, HTML, partial HTTP and wrong length; accepts encoded length', async () => {
  for (const body of ['', ' \n! comment\n[Adblock Plus 2.0]', '# comment\r\n', '<html>error</html>', '! notice\n<!doctype html>\n<html>error</html>', '{"error":"server"}']) {
    await assert.rejects(F.readList(new Response(body)), /not a list/);
  }
  await assert.rejects(F.readList(new Response(a,{status:206})), /incomplete/);
  await assert.rejects(F.readList(new Response(a,{headers:{'content-length':String(Buffer.byteLength(a)+1)}})), /incomplete/);
  assert.equal(await F.readList(new Response(a,{headers:{'content-length':'10','content-encoding':'gzip'}})),a);
  assert.equal(await F.readList(new Response(a,{headers:{'content-length':String(Buffer.byteLength(a))}})),a);
});

test('rejects a declared 40MB response and cancels oversized streamed input', async () => {
  let cancelled=false;
  const stream=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(1024*1024));},cancel(){cancelled=true;}});
  await assert.rejects(F.readList(new Response(stream,{headers:{'content-length':String(40*1024*1024)}})),/size limit/);
  assert(cancelled);
  cancelled=false;
  const chunk=new Uint8Array(1024*1024);
  const decoded=new ReadableStream({pull(controller){controller.enqueue(chunk);},cancel(){cancelled=true;}});
  await assert.rejects(F.readList(new Response(decoded)),/size limit/);
  assert(cancelled);
});

test('missing child is reported separately while parent stays usable', async () => {
  const parent='||parent.example^\n!#include part.txt';
  let incomplete=0;
  const partial=await F.readListWithIncludes(new Response(parent),C,async()=>new Response('error',{status:503}),()=>incomplete++);
  assert.equal(partial,parent);assert.equal(incomplete,1);
  const complete=await F.readListWithIncludes(new Response(parent),C,async()=>new Response('||child.example^'),()=>incomplete++);
  assert(complete.includes('||child.example^'));assert.equal(incomplete,1);
  const choice=plan([[A,a,true],[B,b,true],[C,partial,false]]);
  assert.equal(choice.texts.find(t=>t[0]===C)[1],c);assert.equal(choice.incomplete,1);
});

test('a week of one unavailable source retains it as other sources update', () => {
  let previous=prior;
  for(let day=1;day<=7;day++){
    const updated=a+'\n||day'+day+'.example^';
    const out=plan([[A,updated,true],[B,b,true]],{previous});
    assert.equal(out.incomplete,1);assert.equal(out.texts[2][1],c);assert.equal(out.texts[0][1],updated);
    previous=out.sourceSnapshot;
  }
  assert.equal(JSON.parse(previous)[2][1],c);
});

test('half-length replacement is rejected, normal changes accepted and manual deselection respected', () => {
  const grown=rules('newb',101), out=plan([[A,rules('short',50),true],[B,grown,true],[C,c,true]]);
  assert.deepEqual(out.texts,[[A,a],[B,grown],[C,c]]);assert.equal(out.incomplete,1);
  const removed=plan([[A,a,true],[B,b,true]],{lists:[A,B]});
  assert.equal(removed.incomplete,0);assert.deepEqual(JSON.parse(removed.sourceSnapshot),[[A,a],[B,b]]);
});

test('all missing or offline for a month retains last-good texts without expiry', () => {
  let previous=prior;
  for(let day=0;day<30;day++){
    const out=plan([],{previous});assert.equal(out.incomplete,3);assert.equal(out.sourceSnapshot,prior); previous=out.sourceSnapshot;
  }
});

test('aggregates without source snapshots are not replaced by a known incomplete refresh', () => {
  for (const previous of ['', '{bad', '[]']) assert.throws(()=>plan([[A,a,true],[B,b,true]],{previous}),/incomplete/);
  assert.throws(()=>plan([[A,a,true],[B,b,true]],{previous:'',previousUrls:null}),/incomplete/);
  const newOptional=plan([[A,a,true],[B,b,true]],{previous:'',previousUrls:[A,B]});
  assert.equal(newOptional.incomplete,1);assert.deepEqual(newOptional.texts,[[A,a],[B,b]]);
});

test('first run fails on missing core, keeps valid parent and allows missing optional', () => {
  assert.throws(()=>plan([[B,b,true]],{previous:'',hasSaved:false}),/incomplete/);
  const out=plan([[A,a,false],[B,b,true]],{previous:'',hasSaved:false});
  assert.equal(out.incomplete,2);assert.deepEqual(out.texts,[[A,a],[B,b]]);
  assert.deepEqual(JSON.parse(out.sourceSnapshot),[[B,b]]);
});

test('previous source snapshot is local, bounded, and only contains requested complete sources', () => {
  const large='x'.repeat(F.MAX_SNAPSHOT_BYTES+1);
  assert.throws(()=>plan([[A,a,true],[B,b,true]],{previous:large}),/incomplete/);
  const out=plan([[A,a,true],[B,b,true],[C,c,true],['https://not-requested.example/list','||unwanted.example^',true]]);
  assert.equal(out.incomplete,0);assert.deepEqual(JSON.parse(out.sourceSnapshot),[[A,a],[B,b],[C,c]]);
});

test('freshness rejects a clock moved back or forward by a year', () => {
  const day=86400000, year=365*day;
  for (const [age,want] of [[-year,false],[year,false],[-1,false],[0,true],[day,true],[day+1,false],[Infinity,false],[NaN,false]]) assert.equal(F.freshAge(age,day),want);
});

test('the real engine build retains old network and popup rules while adding fresh ones', async () => {
  const fresh=a+'\n||fresh.example^', output=await worker.run('ads',{texts:[[A,fresh,true],[B,b,true]],resources:'',refresh:{lists,must,previous:prior,previousUrls:lists,hasSaved:true}});
  const engine=FiltersEngine.deserialize(output.engine), kind=popup.matcher(output.popups,()=>false);
  assert(hits(engine,'fresh'));assert(hits(engine,'c99'));assert(hits(engine,'b99'));
  assert.equal(kind('https://popup.example/','https://site.example/'),'listed');
  assert.equal(output.incomplete,1);assert.deepEqual(output.usedUrls,lists);assert.equal(JSON.parse(output.sourceSnapshot)[2][1],c);
});
