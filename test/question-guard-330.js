'use strict';
// CHROMIUM=/path/to/chromium node test/question-guard-330.js
// Actual Ghostery partition + Chromium CSSOM / style computation on local fixtures.
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),{spawnSync}=require('node:child_process');
const {FiltersEngine}=require('@ghostery/adblocker');
const {cases,rules,html}=require('./native-real-questions-326');
const source=fs.readFileSync(path.join(__dirname,'../ad-hiding.js'),'utf8');
const funcs=source.slice(source.indexOf('const questionField ='),source.indexOf('module.exports ='));
const {questionCosmetics,questionCssCode}=vm.runInNewContext(funcs+'\n({questionCosmetics,questionCssCode})');
const make=(rules,opts)=>questionCosmetics(FiltersEngine.parse(rules.join('\n'),{loadCosmeticFilters:true,loadExtendedSelectors:true}),{url:'http://localhost/test',hostname:'localhost',domain:'localhost',classes:[],ids:[],hrefs:[],getInjectionRules:false,getExtendedRules:true,...opts});
const partition=make(['##.common','localhost##.specific','~other.test##.excluded','##.exception','localhost#@#.exception'],{classes:['common','specific','excluded','exception']});
assert.match(partition.genericStyles,/\.common/);assert.match(partition.genericStyles,/\.excluded/);assert.doesNotMatch(partition.genericStyles,/\.exception|\.specific/);assert.match(partition.styles,/\.specific/);
assert.equal(make(['##.common','@@||localhost^$generichide'],{classes:['common']}).genericStyles,'');
console.log('Ghostery generic/specific/negated/exception partition passed');
const payload=cases.map(c=>{
 const r=make(rules,{classes:c.cls?[c.cls]:[],ids:[c.id]});
 return {name:c.name,id:c.id,expected:c.hidden,late:c.late,html:html(c),specific:r.styles,generic:r.genericStyles};
});
assert(fs.readFileSync(path.join(__dirname,'../hiding-preload.js'),'utf8').includes(source.match(/const questionField = ('.*');/)[1]),'both places know the same fields');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'question-guard-330-'));
try{
 const file=path.join(root,'cases.html');
 const code=questionCssCode('PLACEHOLDER').replace(JSON.stringify('PLACEHOLDER'),'c.generic');
 const script=`const rows=${JSON.stringify(payload).replace(/</g,'\\u003c')};let passed=0, checks=[];
 for(const c of rows){
   const doc=new DOMParser().parseFromString(c.html,'text/html');
   document.body.innerHTML=doc.body.innerHTML;const style=document.createElement('style');style.textContent=c.specific+'\\n'+${code}.css;document.body.append(style);
   const el=document.getElementById(c.id),hidden=getComputedStyle(el).display==='none';let ok=hidden===c.expected;
   if(c.late){const input=document.createElement('input');input.type='password';el.append(input);style.textContent=c.specific+'\\n'+${code}.css;ok=ok&&getComputedStyle(el).display!=='none';}
   if(ok)passed++;checks.push([c.name,ok,hidden]);
 }
 document.body.textContent=JSON.stringify({passed,checks});`;
 fs.writeFileSync(file,'<!doctype html><body><script>'+script+'</script>');
 const chrome=process.env.CHROMIUM || 'chromium';
 const result=spawnSync(chrome,['--headless','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--user-data-dir='+path.join(root,'profile'),'--dump-dom','file://'+file],{encoding:'utf8',timeout:30000,maxBuffer:2**20});
 if(result.error)throw result.error;
 assert.equal(result.status,0,result.stderr);
 const json=result.stdout.match(/<body>(\{.*\})<\/body>/s);assert(json,result.stdout);
 const output=JSON.parse(json[1]);console.log(output);assert.equal(output.passed,cases.length);
}finally{fs.rmSync(root,{recursive:true,force:true})}
