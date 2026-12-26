// Source-level performance and behavior test, no browser/DOM required.
// node test/address-suggestion-index.js [source root] [--baseline]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {performance} = require('node:perf_hooks');
const root = process.argv[2] && process.argv[2] !== '--baseline' ? path.resolve(process.argv[2]) : path.resolve(__dirname,'..');
const baseline = process.argv.includes('--baseline');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const src = read('ui-address-bar.js');
const slice = (a,b) => src.slice(src.indexOf(a),src.indexOf(b));
const settings = {keepHistory:true,searchEngine:'google'};
let parses=0;
class CountURL extends URL { constructor(...args){super(...args);parses++;} }
const tabs = Array.from({length:100},(_,i)=>({id:i,title:'Shared tab '+i,url:'https://tab.test/'+i}));
const favorites = Array.from({length:5000},(_,i)=>({title:'Shared favorite '+i,url:'https://fav.test/'+i}));
const history = Array.from({length:2000},(_,i)=>({title:'Shared visit '+i,url:'https://hist.test/'+i}));
const watchLater=[];
const ctx = vm.createContext({URL:CountURL,settings,mode:'real',START_PAGE:'start.html',
  tabs,favorites,history,watchLater,activeId:0,tabUrl:t=>t.url, knownTabUrl:t=>t.url,T:x=>x});
vm.runInContext(read('search-engines.js')+'\n'+read('local-math.js')+'\n'+
  'const engine=()=>SultanSearch.selected(settings);\n'+slice('function siteShortcut','// The menu and palette')+
  slice('function calculationRow','const KIND_LABEL')+'\nthis.build=buildSuggestions;this.toUrl=toUrl;this.dismiss=dismissedSuggestions;',ctx);
const build=q=>JSON.parse(JSON.stringify(ctx.build(q)));
const run = queries => {
  const count=parses,t=performance.now();
  for(const q of queries) build(q);
  return {urlParses:parses-count, elapsedMs:+(performance.now()-t).toFixed(2)};
};
const queries=['s','sh','sha','shar','share','shared','shared ','shared f','shared fa','shared fav'];
const cold=run(queries), warm=run(queries);
if (!baseline) assert.equal(warm.urlParses,queries.length,'warm typing parses only primary destination');
assert.equal(build('shared').length,8);
assert.equal(build('shared')[1].url,'https://tab.test/1');
const duplicate={title:'Café Report',url:tabs[1].url};favorites.unshift(duplicate);
assert.equal(build('CAFE\u0301 REPORT')[1].kind,'fav'); // tab itself doesn't match query
tabs[1].title='Café Report';
assert.equal(build('CAFÉ REPORT')[1].kind,'tab'); // same destination, preferred tab
if (!baseline) {
  assert.equal(build('CAFE REPORT')[1].url,tabs[1].url);
  const preferred={title:'Cafe Report',url:'https://fav.test/plain'};
  favorites.unshift(preferred);
  assert.equal(build('CAFE REPORT')[1].url,preferred.url);
  favorites.shift();
}
tabs[1].title='Café Report revised';tabs[1].url='https://tab.test/new';
assert.equal(build('Café Report revised')[1].url,'https://tab.test/new');
ctx.dismiss.add('https://tab.test/new');
assert.ok(!build('Café Report revised').some(x=>x.url==='https://tab.test/new'));
favorites.unshift({title:'Shared exact',url:'https://fav.test/exact'});
assert.equal(build('shared exact')[1].url,'https://fav.test/exact');
favorites.shift();
assert.ok(!build('shared exact').some(x=>x.url==='https://fav.test/exact'));
settings.keepHistory=false;
assert.ok(!build('Shared visit').some(x=>x.kind==='hist'));
settings.keepHistory=true;
assert.equal(build('Shared visit')[1].kind,'hist');
favorites.unshift({title:'match blocked',url:'https://name:password@invalid.test/'});
assert.ok(!build('match blocked').some(x=>x.kind==='fav'));
const cases=[['[::1]:8080','http://[::1]:8080'],['127.0.0.1:8000','http://127.0.0.1:8000'],
 ['nas:5000','http://nas:5000'],['router/','http://router/'],['localhost:3000','http://localhost:3000'],
 ['example.org:8080','https://example.org:8080']];
for(const [q,expected] of cases) assert.equal(ctx.toUrl(q),expected,q);
assert.equal(build('2+2')[0].value,'4');
assert.equal(build('2/0')[0].value,null);
const veryLong='a'.repeat(10000);assert.equal(build(veryLong)[0].kind,'search');
console.log(JSON.stringify({cold,warm},null,2));
console.log('PASS stable rank, duplicates, canonical accents/case, record mutation/deletion, dismissal, retention, local addresses and bounded math');
