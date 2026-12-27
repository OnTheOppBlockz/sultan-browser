'use strict';
// 300 invented address-bar entries, no browser or network. Node 24+.
// Compare Chrome Help: https://support.google.com/chrome/answer/157179
// Chromium's input classifier distinguishes spaces in the host from URL path
// spaces, known TLDs/ports/localhost from queries and emails, and incomplete IPv4:
// https://chromium.googlesource.com/chromium/src/+/lkgr/components/omnibox/browser/autocomplete_input.cc
// This suite declares Sultan's expected choices, not a byte-for-byte Chrome oracle.
const assert = require('node:assert/strict'), vm = require('node:vm');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const search = require(path.join(root, 'search-engines.js'));
const math = require(path.join(root, 'local-math.js'));
const settings = {searchEngine: 'google', siteSearch: [{key:'docs',template:'https://docs.example.test/?q=%s&lang=en'}]};
const engine = () => search.selected(settings), START_PAGE = 'start.html';
const src = fs.readFileSync(path.join(root, 'ui-address-bar.js'), 'utf8');
const resolver = src.slice(0, src.indexOf('async function pasteAndGo'));
const calc = src.slice(src.indexOf('function calculationRow('), src.indexOf('const ICONS ='));
const ctx = {URL, encodeURI, encodeURIComponent, SultanSearch:search, SultanMath:math, settings, engine, START_PAGE, mode:'real', T:x=>x};
vm.runInNewContext(resolver + '\n' + calc + '\nthis.resolve=toUrl;this.preview=pasteTarget;this.calculate=calculationRow;',ctx);
const rows=[];
function route(input,want){rows.push({kind:'route',input,want,run:()=>{const r=ctx.calculate(input);return r?['math',r.value]:ctx.resolve(input)}})}
function query(input){route(input,search.url(engine(),input))}
function arithmetic(input,want){route(input,['math',want])}
function paste(input,want){rows.push({kind:'paste',input,want,run:()=>{const p=ctx.preview(input);return p?[p.href,p.host,p.search]:null}})}
function web(input,url){route(input,url)}
function group(name,fn){const n=rows.length;fn();assert.equal(rows.length-n,25,name);for(let i=n;i<rows.length;i++)rows[i].group=name}
group('bare host/path',()=>{
 for(const name of ['example.com','sample.org','demo.net','fictional.de','www.example.test'])for(const tail of ['', '/guide','?q=lamp','#top','/photo.png'])web(name+tail,'https://'+name+tail);
});
group('URL spaces and copy/paste',()=>{
 for(const name of ['example.com','news.example.test','münchen.de','例子.中国','sample.org'])for(const tail of ['/two words','/a  b','/docs?q=red blue','/a%20b','/a#part two'])web(name+tail,'https://'+name+tail);
});
group('explicit scheme, local, and partial addresses',()=>{
 for(const h of ['localhost','127.0.0.1','192.0.2.10','[::1]','[::ffff:192.0.2.1]'])for(const tail of ['',':8080','/a',':3000/a','/two words'])web(h+tail,'http://'+h+tail);
});
group('ports and error cases',()=>{
 for(const h of ['nas','server','testbox','router','local'])for(const port of [80,443,3000,65535])web(h+':'+port,'http://'+h+':'+port);
 for(const i of ['localhost:65536','https://','https://example.test:99999','http://[::1','999.999.999.999'])route(i,null);
});
group('ordinary searches and dotted filenames',()=>{
 ['and/or','node.js','settings.json','report.pdf','image.png','notes.txt','photo.jpg','one.two. three','example.com is down','hello world','foo bar','search for router','c++','c#','x.y','3.5','2026-12-27','1.2.3','me@example.test','@someone@example.test','site:example.test','time:now','javascript:alert(1)','"example.com"','"two words"'].forEach(i=>i==='@someone@example.test'?route(i,null):query(i));
});
group('international text',()=>{
 ['münchen.de','österreich.at','例子.中国','пример.рф','مثال.مصر','παράδειγμα.gr','日本語.jp','한국.kr','ไทย.th','café.example','xn--mnchen-3ya.de','example.xn--p1ai'].forEach(h=>web(h,'https://'+h));
 ['東京 天気','مرحبا بالعالم','пример текста','café near me','天气预报','한국 날씨','ภาษา ไทย','Ελληνικά νέα','שלום עולם','emoji 🦊','über uns','résumé pdf','mañana'].forEach(query);
});
group('explicit and malformed web URLs',()=>{
 for(const scheme of ['http','https'])for(const h of ['example.test','example.com','münchen.de','[::1]','127.0.0.1'])for(const tail of ['/one','/two words'])web(scheme+'://'+h+tail,scheme+'://'+h+tail);
 for(const i of ['https://exam\nple.test/a','https://exam\tple.test/a','https://example.test/a\nb','https://example.test/a\u0000b','https://example..test/'])route(i,null);
});
group('literal Windows file paths',()=>{
 for(const drive of ['C','D','E','F','Z'])for(const name of ['a.txt','two words.pdf','a #1.pdf','100%.csv','Köln.xlsx']){
  const i=drive+':\\Temp\\'+name;route(i,'file:///'+drive+':/Temp/'+encodeURIComponent(name));
 }
});
group('sums and conversions',()=>{
 for(let n=1;n<=10;n++)arithmetic(n+'+4',String(n+4));
 for(let n=1;n<=5;n++)arithmetic(n+'×3',String(n*3));
 for(let n=1;n<=5;n++)arithmetic(n+' km to m',String(n*1000)+' m');
 for(const [i,w] of [['1/0',null],['=(2+3)*4','20'],['32 f to c','0 °C'],['1 m to kg',null],['=not math',null]])arithmetic(i,w);
});
group('site-search shortcuts',()=>{
 for(const words of ['red blue','foo','東京','münchen','one & two','abc','hello','100%','test','a/b']){
  web('@docs '+words,'https://docs.example.test/?q='+encodeURIComponent(words)+'&lang=en');
  web('@DOCS '+words,'https://docs.example.test/?q='+encodeURIComponent(words)+'&lang=en');
 }
 for(const i of ['@unknown words','@docs','@docs  ','@unknown'])route(i,null);
 web('@@docs',search.url(engine(),'@docs'));
});
group('paste preview chooses actual host',()=>{
 for(const name of ['example.com','sample.org','münchen.de','例子.中国','news.example.test'])for(const end of ['/one two','/a%20b','/guide','/two  spaces']){const u=new URL('https://'+name+end);paste(name+end,[u.href,u.host,false]);}
 const u=new URL('http://[::ffff:192.0.2.1]:8080/hello');paste('[::ffff:192.0.2.1]:8080/hello',[u.href,u.host,false]);
 for(const i of ['https://a:b@example.test/','file:///C:/data.txt','javascript:alert(1)','https://example.test:65536'])paste(i,null);
});
group('paste searches and restricted multi-line',()=>{
 for(const q of ['hello world','"example.com"','кошка','a\nb','report.pdf','photo.jpg','red blue','100%','green\tblue','node.js','café','Tokyo weather','abc def','a & b','example.com is down','三 四','emoji 😃','today news','weather tomorrow','what time']){
  const u=new URL(search.url(engine(),q));paste(q,[u.href,u.host,true]);
 }
 for(const i of ['https://a\nb.example.test/','https://a\tb.example.test/','https://example.test/a\nb','about:blank','@unknown foo'])paste(i,null);
});
assert.equal(rows.length,300);
const counts={};let fail=0;
for(const r of rows){let actual;try{actual=r.run();assert.deepEqual(JSON.parse(JSON.stringify(actual)),r.want)}catch(e){fail++;console.error('FAIL',r.group,r.kind,JSON.stringify(r.input),'wanted',JSON.stringify(r.want),'got',JSON.stringify(actual));}const c=counts[r.group]??=[0,0];c[1]++;if(JSON.stringify(actual)===JSON.stringify(r.want))c[0]++;}
for(const [group,[passed,total]] of Object.entries(counts))console.log(group+': '+passed+'/'+total);
console.log((rows.length-fail)+'/'+rows.length+' passed (offline source functions, no Chrome/Electron launch).');if(fail)process.exitCode=1;
