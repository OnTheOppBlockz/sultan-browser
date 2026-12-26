'use strict';
// Node-only shared options and real renderer printing callback; no actual printer.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=process.argv[2]||path.resolve(__dirname,'..');
const {options,margins}=require(path.resolve(root,'print-options.js'));
const {pdfOptions}=require(path.resolve(root,'page-export.js'));
const expected={silent:false,printBackground:true};
let count=0,fail=0;
function test(name,fn){try{fn();count++}catch(e){fail++;console.error('FAIL',name,e.message)}}
test('default',()=>assert.deepEqual(options(),expected));
for(const bad of [null,[],42,'all',false,new Date(0)])test('malformed '+JSON.stringify(bad),()=>assert.equal(options(bad),null));
for(const bad of ['0','00','001','2-1','1,','1.2','2--3','10000','1-3-7','1,,2','1'.repeat(257),'²','١\u200e٢','１+２'])
 test('range invalid '+bad.slice(0,20),()=>assert.equal(options({pages:bad}),null));
for(const [input,range] of [['1-9999',[{from:0,to:9998}]],['9,1,3-5,4-8',[{from:0,to:0},{from:2,to:8}]],['１－３',[{from:0,to:2}]],['٣−٥',[{from:2,to:4}]],['1–2,2-3',[{from:0,to:2}]]]){
 test('range '+input,()=>assert.deepEqual(options({pages:input}).pageRanges,range));
 test('PDF '+input,()=>assert.equal(pdfOptions({pages:input}).pageRanges,range.map(r=>r.from===r.to?String(r.from+1):(r.from+1)+'-'+(r.to+1)).join(',')));
}
for(const margin of margins)test('margin '+margin,()=>assert.equal(options({margin}).printBackground,true));
test('no arbitrary print flags',()=>assert.deepEqual(options({silent:true, deviceName:'dummy', printBackground:false}),expected));
test('surrounding bidi mark allowed',()=>assert.deepEqual(options({pages:'١\u200e'}).pageRanges,[{from:0,to:0}]));
test('PDF background preserved for dark content',()=>assert.equal(pdfOptions({pages:'1'}).printBackground,true));
const src=fs.readFileSync(path.resolve(root,'ui-page-tools.js'),'utf8');
function fixture(result,throws=false){
 const toasts=[],calls=[];let modal,body,closeCount=0;
 function el(tag,props={},...children){return {tag,...props,children,value:tag==='select'?'default':'',isConnected:true,append(...x){this.children.push(...x)},setAttribute(){},focus(){}}}
 const view={isConnected:true,getWebContentsId:()=>1,addEventListener(){},removeEventListener(){}};
 const tab={view};
 const sandbox={bossOn:false,mode:'real',current:()=>tab,modalEl:{hidden:true},document:{querySelector:()=>null},safeUrl:()=> 'https://example.test/fixture',el,T:x=>x,SultanPrint:{options,margins},modalCleanup:null,openModal:(_,fn)=>{body=el('div');modal=body;fn(body)},closeModal:()=>{closeCount++},toast:s=>toasts.push(s),window:{sultan:{print:async(...a)=>{calls.push(a);if(throws)throw Error('dummy printer unavailable');return result},exportPage:async()=>null}}};
 vm.runInNewContext(src.slice(src.indexOf('function printPage()'),src.indexOf('async function toggleReader()'))+'\nprintPage()',sandbox);
 const all=n=>[n,...n.children.flatMap(all)],a=all(modal);
 return {toasts,calls,field:a.find(n=>n.id==='print-pages'),form:a.find(n=>n.tag==='form'),get closes(){return closeCount}};
}
(async()=>{
 for(const throws of [false,true]){
   const f=fixture(false,throws);f.form.onsubmit({preventDefault(){}});
   await new Promise(resolve=>setImmediate(resolve));
   test('unavailable printer feedback '+throws,()=>{assert.equal(f.calls.length,1);assert.equal(f.closes,1);assert.match(f.toasts[0],/Printing didn’t work/);});
 }
 const f=fixture(true);f.field.value='2-1';f.form.onsubmit({preventDefault(){}});await new Promise(r=>setImmediate(r));
 test('malformed input does not invoke printer',()=>assert.equal(f.calls.length,0));
 console.log(count+'/'+(count+fail)+' cases passed');if(fail)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=1});
