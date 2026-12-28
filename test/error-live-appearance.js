'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),path=require('path');
const dir=process.argv[2]||path.join(__dirname,'..');const js=fs.readFileSync(path.join(dir,'error.js'),'utf8'),css=fs.readFileSync(path.join(dir,'error.html'),'utf8');
let count=0;function check(v,m){assert.ok(v,m);count++;}
function run(code,look='dark',calm=false,os=false){
 const events={},mainEvents={},prefEvents={},attrs=new Set(),values={};const root={dataset:{},style:{setProperty:(k,v)=>values[k]=v},toggleAttribute:(k,v)=>v?attrs.add(k):attrs.delete(k)};
 const nodes={};function element(){return {textContent:'',hidden:false,id:'',classList:{add(){}},addEventListener(){},cloneNode(){return this},replaceWith(){},before(e){nodes[e.id]=e},after(e){nodes[e.id]=e}};}
 for(const name of ['title','detail','url','code','retry'])nodes[name]=element();const icon={};const main={addEventListener:(k,fn)=>mainEvents[k]=fn,querySelector:()=>icon};
 const doc={documentElement:root,querySelector:()=>main,getElementById:k=>nodes[k],createElement:element,addEventListener(){},hidden:false,title:''};
 const location={href:'file:///error.html?x',search:`?c=${code}&u=https%3A%2F%2Fexample.invalid%2F&a=%23aabbcc&o=%23001122&look=${look}${calm?'&calm=1':''}`};
 const w={matchMedia:()=>({matches:os,addEventListener:(k,fn)=>prefEvents[k]=fn}),addEventListener:(k,fn)=>events[k]=fn};
 vm.runInNewContext(js,{URLSearchParams,document:doc,window:w,location,history:{length:1}});
 const fire=detail=>events['sultan-appearance']?.({detail});const read=()=>[root.dataset.look,values['--accent'],values['--on-accent'],attrs.has('data-calm')].join('|');
 return {root,attrs,values,doc,location,nodes,fire,read,mainEvents,prefEvents,main,icon};
}
for(const c of [-105,-202,2001,2002,2003,3001,1001,0]){
  const t=run(c); const original=[t.doc.title,t.nodes.detail.textContent,t.nodes.url.textContent,t.nodes.retry,t.nodes.back,t.location.href];
  check(t.read()==='dark|#aabbcc|#001122|false','initial');
  t.fire({look:'light',a:['#112233','#445566','#ffffff'],motion:'reduced'});
  check(t.read()==='light|#112233|#ffffff|true','live light');check(!('entryMotion'in t.root.dataset),'no entry replay');
  t.fire({look:'trace',a:['#ffffff','#445566','#000000'],motion:'full'});
  check(t.read()==='trace|#ffffff|#000000|false','live trace');check(!('entryMotion'in t.root.dataset),'no replay after full');
  const prior=t.read();for(const d of [null,{}, {look:'bogus',a:['#abcdef','#123456','#ffffff'],motion:'full'}, {look:'dark',a:['url(x)','#000000','#000000'],motion:'off'}, {look:'dark',a:['#abcdef','#123456','#000000'],motion:'bad'}]){t.fire(d);check(t.read()===prior,'invalid unchanged');}
  t.fire({look:'dark',a:['#445566','#123456','#ffffff'],motion:'off'});check(t.read()==='dark|#445566|#ffffff|true','live dark');
  check(original.every((v,i)=>v===[t.doc.title,t.nodes.detail.textContent,t.nodes.url.textContent,t.nodes.retry,t.nodes.back,t.location.href][i]),'error content, button identity, URL untouched');
}
let t=run(-105,'trace');check('entryMotion'in t.root.dataset,'initial trace entry');t.mainEvents.animationend({target:t.icon,animationName:'ring'});check(!('entryMotion'in t.root.dataset),'trace entry clears');
t=run(-105,'dark',true);check(!('entryMotion'in t.root.dataset),'initial calm skips entry');t=run(-105,'dark',false,true);check(!('entryMotion'in t.root.dataset),'OS reduced skips entry');
check(/\[data-look~=trace\]\[data-entry-motion\]:not\(\[data-calm\]\) \.icon/.test(css),'trace animation guarded');
console.log(`PASS ${count} executed JS model checks; no rendered/native claim`);
