'use strict';
// Test the production search/reopen functions using synthetic tabs and a VM.
// Supports the existing renderer and the refactored classic tabs module.
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const source = process.env.TABS_FIXTURE ? fs.readFileSync(process.env.TABS_FIXTURE,'utf8') : require('./source')('renderer.js');
function section(name) {
  const from = source.indexOf('function '+name+'('), to = source.indexOf('\n}', from);
  assert(from >= 0 && to > from, name);
  return source.slice(from,to+2);
}
function fixture() {
  const closedTabs = [], tabs = [], calls = [], notices = [];
  let focused = 0, selected = null, refresh = 0;
  const input={value:''}, workspaces=[{id:0},{id:2}];
  const context = vm.createContext({closedTabs,tabs,workspaces,tabSearchInput:input,
    stripSearch:false,START_PAGE:'file:///start.html',T:x=>x,
    inWs:t=>t.ws===0,safeUrl:view=>view.url,tabUrl:t=>t.sleeping?t.sleepUrl:t.view.url, knownTabUrl: t=>t.sleeping?t.sleepUrl:t.view.url,hostOf:url=>new URL(url).hostname,
    reopenGroupLabel:entry=>'Reopen group ('+entry.members.length+')',
    drawTabSearch:()=>refresh++, closeTabSearch:()=>calls.push('close'),
    newTab:(url,opts={})=> {const t={id:100+tabs.length,view:{url},opts,tab:{querySelector:()=>({focus:()=>focused++})}};tabs.push(t); selected=t;return t;},
    activate:id=>{selected=tabs.find(t=>t.id===id);},current:()=>selected,
    updateStartLists:detail=>notices.push(JSON.parse(JSON.stringify(detail))),
    tabSearch:{hidden:false}});
  vm.runInContext(['tabSearchMatches','pickTabSearch','reopenClosed','recentList'].map(section).join('\n'),context);
  return {closedTabs,tabs,calls,notices,input,context,get focused(){return focused},get selected(){return selected},get refresh(){return refresh}};
}
const entry=(id,url,title='Same title')=>({id,url,title});
test('closed search keeps duplicate titles distinct and reopens only the selected entry',()=>{
  const f=fixture();f.closedTabs.push(entry(1,'https://one.test/a'),entry(2,'https://two.test/b'));
  f.input.value='Same title';const results=f.context.tabSearchMatches();
  assert.deepEqual(Array.from(results,r=>r.closed.id),[2,1]);
  f.context.pickTabSearch(results[1]);
  assert.equal(f.selected.view.url,'https://one.test/a');assert.equal(f.focused,1);
  assert.deepEqual(f.closedTabs.map(e=>e.id),[2]);
  assert.deepEqual(f.notices[0].closed,[{id:2,title:'Same title',host:'two.test'}]);
});
test('stale selected closed item cannot reopen after it has disappeared',()=>{
  const f=fixture();f.closedTabs.push(entry(10,'https://example.test/old'));
  const selected=f.context.tabSearchMatches()[0];f.closedTabs.pop();
  f.context.pickTabSearch(selected);assert.equal(f.refresh,1);assert.equal(f.tabs.length,0);assert.deepEqual(f.calls,[]);
});
test('overflow is workspace scoped, while global search finds closed groups by member and restores the selected tab',()=>{
  const f=fixture();f.tabs.push({id:1,ws:0,title:'Fixture local',view:{url:'https://local.test'},group:{id:5}},
    {id:2,ws:2,title:'Fixture external',view:{url:'https://other.test'}});
  f.closedTabs.push({id:3,title:'Fixture team',url:'https://first.test/',ws:2,color:'red',selected:1,
    members:[{title:'First',url:'https://first.test/'},{title:'Second',url:'https://second.test/',tabMuted:true}]});
  f.context.stripSearch=true;f.input.value='Fixture';assert.deepEqual(Array.from(f.context.tabSearchMatches(),r=>r.t.id),[1]);
  f.context.stripSearch=false;f.input.value='Second';const result=f.context.tabSearchMatches();assert.equal(result.length,1);
  f.context.pickTabSearch(result[0]);assert.equal(f.selected.view.url,'https://second.test/');
  assert.equal(f.selected.opts.ws,2);assert.equal(f.selected.opts.tabMuted,true);assert.equal(f.selected.group.id,6);
  assert.equal(f.tabs[2].group,f.tabs[3].group);assert.equal(f.closedTabs.length,0);
});
test('start-page recent summaries disclose only five IDs, titles and hosts, never complete URLs',()=>{
  const f=fixture();for(let i=0;i<8;i++) f.closedTabs.push(entry(i,`https://example.test/private/${i}?draft=secret`,'x'.repeat(150)));
  const summary=JSON.parse(JSON.stringify(f.context.recentList()));
  assert.deepEqual(summary.map(e=>e.id),[7,6,5,4,3]);
  assert(summary.every(e=>Object.keys(e).sort().join(',')==='host,id,title'&&e.title.length===100&&e.host==='example.test'));
});
