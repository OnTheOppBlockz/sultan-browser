// Node-only model of displayed progress vs machine-readable ARIA percentage.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../downloads-ui.js'),'utf8');
const code=src.slice(src.indexOf('const downloadDate ='),src.indexOf('function bindDownloadAction'))+
  src.slice(src.indexOf('const pendingOpenChoices ='),src.indexOf('// Terminal reports'));
let count=0;
for(const lang of ['de','ar','en-US','fr','fa','ja']){
  const bar={attrs:{},firstElementChild:{style:{}},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];}};
  const meta={textContent:''};
  const row={querySelector:s=>s==='.prog'?bar:s==='.meta'?meta:null};
  const cx=vm.createContext({SULTAN_LANG:lang,T:x=>x});
  vm.runInContext(code,cx);
  cx.updateDownloadProgress(row,{id:1,total:200,received:100,paused:false,speed:0});
  const formatted=new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:0}).format(0.5);
  assert(meta.textContent.endsWith(' · '+formatted),lang+' localized percentage: '+meta.textContent);
  assert.equal(bar.attrs['aria-valuenow'],'50',lang+' numeric ARIA');
  assert.equal(bar.firstElementChild.style.width,'50%',lang+' CSS width');
  cx.updateDownloadProgress(row,{id:1,total:0,received:100,speed:0});
  assert.equal(bar.attrs['aria-valuenow'],undefined);
  assert(!meta.textContent.includes(formatted));
  cx.updateDownloadProgress(row,{id:1,total:100,received:120,speed:0});
  assert.equal(bar.attrs['aria-valuenow'],'100');
  assert.equal(bar.firstElementChild.style.width,'100%');
  count++;
}
console.log('PASS '+count+'/6 locale, numeric ARIA and unknown/over-total progress scenarios');
