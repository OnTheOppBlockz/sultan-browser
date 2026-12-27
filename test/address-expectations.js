'use strict';
// Source-model: never navigates, never sends searches. Local fixture records only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const src=read('ui-address-bar.js');
const ctx=vm.createContext({URL,mode:'real',START_PAGE:'start.html',settings:{searchEngine:'google',siteSearch:[{key:'docs',template:'https://docs.example.invalid/search?q=%s'}]},T:x=>x,activeId:1,
 tabs:[{id:2,title:'YouTube',url:'https://youtube.example.invalid/'}],knownTabUrl:t=>t.url,
 favorites:[{title:'Gmail',url:'https://mail.example.invalid/'},{title:'Café Berlin',url:'https://cafe.example.invalid/'}],history:[],watchLater:[]});
vm.runInContext(read('search-engines.js')+'\n'+read('local-math.js')+'\n'+
 src.slice(src.indexOf('function siteShortcut'),src.indexOf('// The menu and palette'))+'\n'+
 src.slice(src.indexOf('function calculationRow'),src.indexOf('const KIND_LABEL'))+'\n'+
 'function engine(){return SultanSearch.selected(settings)};this.check=buildSuggestions;',ctx);
const cases=[
 ['yo','search','tab'],['gmail','search','fav'],['wetter berlin','search'],['192.168.1.1','go'],['localhost:3000','go'],
 ['c++ tutorial','search'],['exmaple.com','go'],['  example.com  ','go'],['example.com/a b','go'],['word.','search'],
 ['C:\\Users\\Test\\file.txt','go'],['/home/test/file.txt','go'],['/tmp/a b.txt','go'],['/home/test/file#1?.txt','go'],
 ['file:///tmp/report.txt','go'],['localhost','go'],['localhost:3000/a b','go'],['127.0.0.1:8080','go'],
 ['[::1]:8080','go'],['router/','go'],['nas:5000','go'],['example.com','go'],['example.com.','go'],
 ['example.com:8443/path','go'],['https://example.com','go'],['http://example.com/a b','go'],
 ['https://example.com/?q=test','go'],['www.example.org','go'],['example.co.uk','go'],['bücher.de','go'],
 ['xn--bcher-kva.de','go'],['例え.テスト','go'],['weather','search'],['weather.','search'],
 ['what is a url','search'],['how to fix wifi','search'],['first.last@example.invalid','search'],
 ['readme.md','go'],['readme.txt','search'],['invoice.pdf','search'],['script.js','search'],['image.png','search'],
 ['holiday photos','search'],['berlin wetter','search'],['ruhe in ruhe','search'],['café berlin','search','fav'],
 ['cafe berlin','search','fav'],['youtube','search','tab'],['https://example.com/#test','go'],
 ['example.com/path?query=a b','go'],['example.com/path#heading','go'],['example.com/a%20b','go'],
 ['D:/Demo/a b.txt','go'],['C:\\Demo\\a#b?.txt','go'],['about:blank','go'],
 ['@docs install','search'],['@@example','search'],['3+4','math'],['10 km in m','math'],['example .com','search']
];
assert.equal(cases.length,60);
let failed=0;
for(const [input,expected,suggest] of cases){
 const rows=ctx.check(input);
 try{
  assert.equal(rows[0]?.kind,expected,input);
  if(suggest)assert(rows.slice(1).some(row=>row.kind===suggest),'expected local suggestion '+input);
  if(input.startsWith('/'))assert.equal(new URL(rows[0].url).protocol,'file:');
  if(input==='/home/test/file#1?.txt')assert.equal(rows[0].url,'file:///home/test/file%231%3F.txt');
 }catch(e){failed++;console.error('FAIL',JSON.stringify(input),e.message);}
}
console.log((cases.length-failed)+'/'+cases.length+' address cases passed; go=open, search=search, math=local answer; local suggestions tested separately');
assert.equal(failed,0);
