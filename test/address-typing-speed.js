'use strict';
// Node 24+: node test/address-typing-speed.js [source-root [comparison-root]]
// Times the real suggestion builder, excluding native input, layout and paint.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {performance}=require('node:perf_hooks');
const queries=Array.from('github.com/on',(_,i)=>'github.com/on'.slice(0,i+1));
function fixture(root) {
  const read=f=>fs.readFileSync(path.join(root,f),'utf8'), src=read('ui-address-bar.js');
  const slice=(a,b)=>{const i=src.indexOf(a), j=src.indexOf(b,i);assert(i>=0&&j>i);return src.slice(i,j)};
  const records=(kind,n)=>Array.from({length:n},(_,i)=>({id:i,title:i%5===0?'GitHub project '+i:kind+' page '+i,url:i%5===0?'https://github.com/'+(i%10===0?'on':'repo')+'/'+kind+i:'https://example.test/'+kind+'/'+i}));
  const tabs=records('tab',40), favorites=records('favorite',5000), history=records('visit',2000);
  favorites[4999]={title:'GitHub on exact',url:'https://github.com/on/exact'};
  const ctx=vm.createContext({URL,settings:{keepHistory:true,searchEngine:'google'},mode:'real',START_PAGE:'start.html',tabs,favorites,history,watchLater:[],activeId:0,tabUrl:t=>t.url,knownTabUrl:t=>t.url,T:x=>x,urlEl:{},suggestEl:{}});
  vm.runInContext(read('search-engines.js')+'\n'+read('local-math.js')+'\nconst engine=()=>SultanSearch.selected(settings);\n'+slice('function siteShortcut','// The menu and palette')+slice('function calculationRow','const KIND_LABEL')+'\nthis.build=buildSuggestions;',ctx);
  return {build:q=>ctx.build(q),favorites};
}
function run(root) {
  const cold=fixture(root), initial=queries.map(q=>{const t=performance.now(), rows=cold.build(q);return {q,ms:performance.now()-t,rows:JSON.stringify(rows)}});
  assert(initial.every(x=>JSON.parse(x.rows).length<=8));
  assert(initial.at(-1).rows.includes('https://github.com/on/'));
  const warm=fixture(root);
  for(let i=0;i<5;i++) for(const q of queries) warm.build(q);
  const records=queries.map(q=>({q,samples:[]}));
  for(let n=0;n<40;n++) for(const r of records){const t=performance.now();warm.build(r.q);r.samples.push(performance.now()-t);}
  const metrics=records.map(r=>({key:r.q,medianMs:+r.samples.sort((a,b)=>a-b)[20].toFixed(3),maxMs:+Math.max(...r.samples).toFixed(3)}));
  warm.favorites[4999].url='https://github.com/on/revised';
  warm.favorites[4999].title='unique revised title';
  assert(warm.build('unique revised title').some(r=>r.url==='https://github.com/on/revised'));
  warm.favorites[4999].url='file:///not-a-web-address';
  assert(!warm.build('unique revised title').some(r=>r.url==='file:///not-a-web-address'));
  return {cold:initial.map(({q,ms})=>({key:q,ms:+ms.toFixed(3)})),warm:metrics,rows:initial.map(x=>x.rows),slowestWarm:metrics.reduce((a,b)=>a.medianMs>b.medianMs?a:b)};
}
const paths=process.argv.slice(2);
const first=run(path.resolve(paths[0]||path.join(__dirname,'..')));
const second=paths[1]?run(path.resolve(paths[1])):null;
if(second)assert.deepEqual(first.rows,second.rows,'every prefix returns identical suggestions');
delete first.rows;if(second)delete second.rows;
console.log(JSON.stringify({fixture:{history:2000,favorites:5000,tabs:40},first,second},null,2));
