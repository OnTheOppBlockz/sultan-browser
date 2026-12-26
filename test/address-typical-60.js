'use strict';
// Sixty additional expected/observed destinations. Offline, Node 24+.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.argv[2]||path.resolve(__dirname,'..');
const search=require(path.resolve(root,'search-engines.js')),math=require(path.resolve(root,'local-math.js'));
const settings={searchEngine:'google',siteSearch:[]},engine=()=>search.selected(settings);
const source=fs.readFileSync(path.join(root,'ui-address-bar.js'),'utf8').replace(/\r\n/g,'\n');
const ctx={settings,mode:'real',SultanSearch:search,engine,START_PAGE:'start.html',URL,encodeURI,encodeURIComponent};
vm.runInNewContext(source.slice(0,source.indexOf('async function pasteAndGo'))+'\nthis.resolve=toUrl;this.preview=pasteTarget;',ctx);
const cases=[];
const route=(input,want)=>cases.push([input,()=>ctx.resolve(input),want]);
const query=input=>route(input,search.url(engine(),input));
const calc=(input,want)=>cases.push([input,()=>math.solve(input),want]);
const paste=(input,want)=>cases.push([input,()=>ctx.preview(input)?.href??null,want]);
[
 ['https://example.test/','https://example.test/'],['http://example.test:80','http://example.test:80'],
 ['https://',''],['https://example.test:99999',''],['http://[::1',''],
 ['example.com:0','https://example.com:0'],['example.com:65535','https://example.com:65535'],
 ['localhost:3000','http://localhost:3000'],['localhost:1','http://localhost:1'],
 ['localhost:65535/a','http://localhost:65535/a'],['127.0.0.1','http://127.0.0.1'],
 ['10.0.0.2:8080','http://10.0.0.2:8080'],['[::1]:8080','http://[::1]:8080'],
 ['[2001:db8::4]/test','http://[2001:db8::4]/test'],['server:1234','http://server:1234'],
 ['router/','http://router/'],['example.com.','https://example.com.'],['example.com/a?b=c#d','https://example.com/a?b=c#d'],
 ['österreich.at','https://österreich.at'],['例子.中国','https://例子.中国'],['مثال.مصر','https://مثال.مصر'],
 ['example.xn--p1ai','https://example.xn--p1ai'],['  hello.example  ','https://hello.example'],
 ['https://münchen.de/a%20b','https://münchen.de/a%20b'],['https://example.com/path with space','https://example.com/path with space'],
 ['about:blank','about:blank'],['C:\\Temp\\a #.pdf','file:///C:/Temp/a%20%23.pdf']
].forEach(([input,want])=>route(input,want||null));
[
 'https//example.com','htps:example.com',
 'foo bar','example.com has an issue','بحث عن الطقس','東京 天気','café near me',
 'a\nb','word\tword','test@example.test','notes.txt','one + two','3.14',
].forEach(query);
['example.com:65536','localhost:65536','127.0.0.1:99999','999.999.999.999','256.0.0.1','[12345::1]','example..com'].forEach(input=>route(input,null));
route('localhost:3000/notes here','http://localhost:3000/notes here');
[['8+9','17'],['2×5','10'],['15 / 3','5'],['1/0',null],['4 km to m','4000 m'],['32 f to c','0 °C']].forEach(([input,want])=>calc(input,want));
[
 ['https://example.test:99999',null],['localhost:65536',null],
 ['localhost:3000','http://localhost:3000/'],['こんにちは 世界','https://www.google.com/search?q=%E3%81%93%E3%82%93%E3%81%AB%E3%81%A1%E3%81%AF%20%E4%B8%96%E7%95%8C'],
 ['word\nword','https://www.google.com/search?q=word%0Aword'],['[::1]:8080','http://[::1]:8080/']
].forEach(([i,w])=>paste(i,w));
assert.equal(cases.length,60);
let fail=0;
console.log('input | expected | observed | result');
for(const [input,run,want] of cases){
 let actual;try{actual=run()}catch(e){actual='THREW:'+e.message}
 const pass=actual===want;if(!pass)fail++;
 console.log([JSON.stringify(input),JSON.stringify(want),JSON.stringify(actual),pass?'PASS':'FAIL'].join(' | '));
}
console.log((60-fail)+'/60 passed');if(fail)process.exitCode=1;
