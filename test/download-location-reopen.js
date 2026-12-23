// Node-only model of location preference replies across drawer replacement.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../downloads-ui.js'),'utf8');
const code=src.slice(0,src.indexOf('const downloadDate ='));
const tick=()=>new Promise(setImmediate);
async function main(){
 let passed=0;
 for(const kind of ['reopened-idle','reopened-reading','reopened-changing','cancelled','rejected','closed','stale-read']){
   const outside={};
   let live=null;
   const doc={activeElement:outside,hasFocus:()=>true,querySelector:()=>live};
   const nodes=[],requests=[];
   function el(tag,props,...children){
     const n={tag,...props,children,isConnected:true,style:{},setAttribute(){},append(...c){this.children.push(...c);},focus(){doc.activeElement=this;}};
     nodes.push(n);return n;
   }
   const cx=vm.createContext({el,T:s=>s,document:doc,window:{sultan:{downloadLocation(command){
     return new Promise((resolve,reject)=>requests.push({command,resolve,reject}));
   }}}});
   vm.runInContext(code,cx);
   function open(){
     const from=nodes.length;
     live=cx.downloadLocationControls();
     const created=nodes.slice(from);
     return {group:live,choose:created.find(n=>n.tag==='button'),status:created.find(n=>n.role==='status')};
   }
   const first=open();
   if(kind!=='stale-read')requests[0].resolve({folder:'/old',ask:true});
   await tick();
   const pending=kind==='stale-read'?null:first.choose.onclick();
   first.group.isConnected=false; live=null;
   const next=kind==='closed'?null:open();
   if(kind==='stale-read'){
     requests[1].resolve({folder:'/new',ask:true});
     requests[0].resolve({folder:'/old',ask:true});
     await tick();
     assert.equal(next.status.textContent,'/new');
     assert.equal(requests.length,2);
   }else{
     if(next&&kind!=='reopened-reading'){requests[2].resolve({folder:'/old',ask:true});await tick();}
     const newer=kind==='reopened-changing'?next.choose.onclick():null;
     if(kind==='rejected')requests[1].reject(Error('fixture'));
     else requests[1].resolve(kind==='cancelled'?null:{folder:'/new',ask:true});
     await pending;await tick();
     if(kind==='reopened-reading'){
       assert.equal(requests.length,3,'no overlapping read');
       requests[2].resolve({folder:'/old',ask:true});
       await tick();
       assert.equal(requests[3]?.command,'read','queued refresh');
       requests[3].resolve({folder:'/new',ask:true});
       await tick();
       assert.equal(next.status.textContent,'/new');
     }else if(kind==='reopened-changing'){
       assert.equal(requests.length,4,'no overlapping choice');
       requests[3].resolve({folder:'/newer',ask:false});await newer;
       assert.equal(requests[4]?.command,'read','queued refresh');
       requests[4].resolve({folder:'/newer',ask:false});await tick();
       assert.equal(next.status.textContent,'/newer');
     }else if(kind==='reopened-idle'){
       assert.equal(requests[3]?.command,'read','refresh visible group');
       requests[3].resolve({folder:'/new',ask:true});await tick();
       assert.equal(next.status.textContent,'/new');
     }else if(kind==='closed')assert.equal(requests.length,2);
     else{
       assert.equal(requests.length,3,'no refresh for rejected/invalidated response');
       assert.equal(next.status.textContent,'/old');
     }
   }
   assert.equal(doc.activeElement,outside,kind+' no focus theft');
   passed++;
 }
 console.log('PASS '+passed+'/7 replaced drawer, queued preference refresh and failure scenarios');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
