'use strict';
// Run with Node 24+: no network or native browser is started.
// Executes the exact address resolver and paste-preview function from the UI.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = process.argv[2] || path.join(__dirname, '..');
const search = require(path.resolve(root, 'search-engines.js'));
const math = require(path.resolve(root, 'local-math.js'));
const settings = {searchEngine:'google', siteSearch:[{key:'docs',template:'https://docs.example.test/?q=%s&lang=en'}]};
const engine = () => search.selected(settings);
const src = fs.readFileSync(path.join(root, 'ui-address-bar.js'), 'utf8');
const ctx = {mode:'real',settings,engine,SultanSearch:search,START_PAGE:'start.html',URL,encodeURI,encodeURIComponent};
vm.runInNewContext(src.slice(0, src.indexOf('async function pasteAndGo')) + '\nthis.resolve=toUrl;this.preview=pasteTarget;',ctx);
const cases = [];
const nav = (input, expected) => cases.push(['address',input,()=>assert.equal(ctx.resolve(input),expected)]);
const query = input => nav(input,search.url(engine(),input));
const calc = (input,expected) => cases.push(['calculator',input,()=>assert.equal(math.solve(input),expected)]);
const paste = (input,expected) => cases.push(['paste',input,()=>assert.deepEqual(ctx.preview(input) && JSON.parse(JSON.stringify(ctx.preview(input))),expected)]);
const web = (href, host, isSearch=false) => ({href,host,search:isSearch});
[
 ['','start.html'],['  ','start.html'],['<https://example.com/a>','https://example.com/a'],['"https://example.com/a"','https://example.com/a'],['\u201ehttps://example.com/a\u201c','https://example.com/a'],['\u200bhttps://example.com/a\ufeff','https://example.com/a'],['example.com','https://example.com'],[' EXAMPLE.COM ','https://EXAMPLE.COM'],
 ['www.example.com','https://www.example.com'],['example.com/path','https://example.com/path'],
 ['example.com:8443/x','https://example.com:8443/x'],['example.com?x=1','https://example.com?x=1'],['example.com#part','https://example.com#part'],
 ['example.com/index.html','https://example.com/index.html'],['münchen.de','https://münchen.de'],['фото.рф','https://фото.рф'],
 ['example.xn--p1ai','https://example.xn--p1ai'],['xn--mnchen-3ya.de','https://xn--mnchen-3ya.de'],['example.com.','https://example.com.'],
 ['https://example.test/a%20b','https://example.test/a%20b'],['http://example.test/','http://example.test/'],
 ['about:blank','about:blank'],['view-source:https://example.com','view-source:https://example.com'],
 ['localhost','http://localhost'],['localhost:3000','http://localhost:3000'],['127.0.0.1:8080/a','http://127.0.0.1:8080/a'],
 ['192.168.1.1','http://192.168.1.1'],['[::1]:3000','http://[::1]:3000'],['[2001:db8::1]','http://[2001:db8::1]'],
 ['nas:5000','http://nas:5000'],['router/','http://router/'],['C:\\Users\\me\\a #1.pdf','file:///C:/Users/me/a%20%231.pdf'],
 ['D:/a?b.txt','file:///D:/a%3Fb.txt'],['D:/100%.txt','file:///D:/100%25.txt'],['D:/Köln.txt','file:///D:/K%C3%B6ln.txt'],
 ['D:/bad\ud800.txt',null],['@docs hello world','https://docs.example.test/?q=hello%20world&lang=en'],
 ['@DOCS test','https://docs.example.test/?q=test&lang=en'],['@unknown term',null],['@docs',null],
 ['@@docs',search.url(engine(),'@docs')]
].forEach(([a,b])=>nav(a,b));
['what is 3.5 / 2','1.5','and/or','c++','node.js','report.pdf','site:example.com','me@example.com',
'javascript:alert(1)','e.g. this','example.com is it down','こんにちは 世界','مرحبا بالعالم','emoji 😃','bad\ud800text',
'foo bar','a & b','100%','weather tomorrow','test@example.test','foo.js','file name.txt','café','foo:bar'].forEach(query);
[
 ['2+3','5'],['2×3','6'],['2÷4','0.5'],['1/0',null],['=not math',null],['=2+2','4'],['(2+3)*4','20'],
 ['2 km to m','2000 m'],['32 f to c','0 °C'],['1 kg to g','1000 g'],['1 m to kg',null],
 ['2026-12-26',undefined],['127.0.0.1',undefined],['hello',undefined],['3.5',undefined]
].forEach(([a,b])=>calc(a,b));
[
 ['example.com',web('https://example.com/','example.com')],['nas:5000',web('http://nas:5000/','nas:5000')],
 ['localhost:3000',web('http://localhost:3000/','localhost:3000')],['münchen.de:8080',web('https://xn--mnchen-3ya.de:8080/','xn--mnchen-3ya.de:8080')],
 ['example.xn--p1ai',web('https://example.xn--p1ai/','example.xn--p1ai')],
 ['hello world',web('https://www.google.com/search?q=hello%20world','www.google.com',true)],
 ['bad\ud800text',web('https://www.google.com/search?q=bad%EF%BF%BDtext','www.google.com',true)],
 ['@docs words',web('https://docs.example.test/?q=words&lang=en','docs.example.test',true)],
 ['@unknown words',null],['',null],['file:///C:/test.txt',null],['javascript:alert(1)',null],
 ['https://name:password@example.test/',null],['about:blank',null],['https://example.test:99999/',null],
 ['x'.repeat(8193),null]
].forEach(([a,b])=>paste(a,b));
let failed=0;
for (const [kind,input,fn] of cases) try {fn();} catch(err){failed++;console.error('FAIL',kind,JSON.stringify(input.slice(0,100)),err.message);}
console.log(`${cases.length-failed}/${cases.length} passed (${failed} failed)`);
if(failed) process.exitCode=1;
