// Node-only model of the actual drawDownloads stable/reused-row branches.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../downloads-ui.js'),'utf8');
const start=src.indexOf('function downloadTerminalMeta');
const code=src.slice(start<0?src.indexOf('function drawDownloads'):start);
function main(){
 let passed=0;
 for(const kind of ['stable-completed','stable-unknown-total','reused-completed','stable-active','stable-cancelled','stable-failed']){
   const state=kind.includes('active')?'progressing':kind.includes('cancelled')?'cancelled':kind.includes('failed')?'failed':'completed';
   const d={id:1,state,name:'fixture.bin',started:1,total:kind==='stable-unknown-total'?0:400,received:250};
   const actualMeta={textContent:state==='completed'?'Done · 100 B':state==='cancelled'?'Cancelled':state==='failed'?'Failed':'old active'};
   const layoutKey=d=>JSON.stringify([d.id,!!d.path,d.name,d.state,!!d.paused,!!d.private,!!d.stream,!!d.retryable,!!d.canOpenAfter,d.started]);
   const control={dataset:{action:'forget'},closest:()=>row,focus(){doc.activeElement=this;}};
   const row={dataset:{layout:layoutKey(d),download:'1'},contains:n=>n===control,querySelector:()=>actualMeta};
   const other={dataset:{layout:'removed',download:'2'},contains:()=>false};
   const doc={activeElement:control};
   const rows=kind==='reused-completed'?[row,other]:[row];
   let redraws=0,updates=0;
   const body={querySelectorAll:()=>rows,contains:()=>true,replaceChildren(){redraws++;},append(){}};
   const input={value:''};
   const container={scrollTop:12,querySelector:s=>s==='.download-list'?body:input};
   const cx=vm.createContext({panelName:'downloads',SULTAN_LANG:'en-US',downloadsList:new Map([[1,d]]),
     document:doc,T:s=>s,downloadSize:n=>n+' B',downloadDate:{format:()=> 'date'},
     el:(tag,props,...children)=>({tag,...props,children}),bindDownloadAction(){},
     updateDownloadProgress(r,record){updates++;r.querySelector('.meta').textContent=record.received+' B';}
   });
   vm.runInContext(code,cx); cx.drawDownloads(container);
   const expected=state==='completed'?'Done · '+(d.total||d.received)+' B':state==='progressing'?'250 B':state==='cancelled'?'Cancelled':'Failed';
   assert.equal(actualMeta.textContent,expected,kind+' metadata');
   assert.equal(doc.activeElement,control,kind+' focus');
   assert.equal(redraws,kind==='reused-completed'?1:0);
   assert.equal(updates,state==='progressing'?1:0);
   assert.equal(container.scrollTop,12);
   passed++;
 }
 console.log('PASS '+passed+'/6 terminal/reused row and active progress scenarios');
}
try{main();}catch(e){console.error(e);process.exitCode=1;}
