// Node-only model of per-row and batch download removal coordination.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):require('./source')('renderer.js');
const start=src.indexOf('const pendingDownloadForgets =');
const code=src.slice(start<0?src.indexOf('async function clearFinishedDownloads'):start,src.indexOf('window.sultan.onDownload('));
async function main(){
  let passed=0;
  for(const kind of ['batch-first','row-first','two-batches','partial','reject-retry','active-before','active-during','filtered','missing']){
    const list=new Map([[1,{id:1,state:'completed'}],[2,{id:2,state:'cancelled'}],[3,{id:3,state:'progressing'}]]);
    const calls=[], deferred=new Map();
    const cx=vm.createContext({downloadsList:list,panelName:'downloads',refreshBadge(){},panelRedraw(){},
      window:{sultan:{downloadAction(id,action){
        calls.push([id,action]);
        return new Promise((resolve,reject)=>deferred.set(id,{resolve,reject}));
      }}}});
    vm.runInContext(code,cx);
    const entries=[...list.values()];
    const clear=(items)=>cx.clearFinishedDownloads(items);
    // Baseline row Remove is exactly the original uncoordinated native call.
    const row=async id=>{
      if(cx.forgetFinishedDownload)return cx.forgetFinishedDownload(id);
      const ok=await cx.window.sultan.downloadAction(id,'forget');
      if(ok)list.delete(id);
      return ok;
    };
    if(['batch-first','row-first','two-batches'].includes(kind)){
      const one=kind==='row-first'?row(1):clear([entries[0]]);
      const two=kind==='batch-first'?row(1):clear([entries[0]]);
      assert.deepEqual(calls,[[1,'forget']],kind+': one call');
      deferred.get(1).resolve(true);
      await Promise.all([one,two]);
      assert(!list.has(1));
    }else if(kind==='partial'){
      const pending=clear(entries);
      assert.deepEqual(calls,[[1,'forget'],[2,'forget']]);
      deferred.get(1).resolve(true); deferred.get(2).resolve(false);
      await assert.rejects(pending);
      assert.deepEqual([...list.keys()],[2,3]);
    }else if(kind==='reject-retry'){
      const pending=row(1);
      deferred.get(1).reject(Error('fixture'));
      await assert.rejects(pending);
      assert(list.has(1));
      const retry=clear([entries[0]]);
      deferred.get(1).resolve(true);
      await retry;
      assert(!list.has(1));
      assert.equal(calls.length,2);
    }else if(kind==='active-before'){
      list.set(1,{id:1,state:'progressing'});
      await clear([entries[0]]);
      assert.equal(calls.length,0);
      assert.equal(list.get(1).state,'progressing');
    }else if(kind==='active-during'){
      const pending=clear([entries[0]]);
      list.set(1,{id:1,state:'progressing'});
      deferred.get(1).resolve(true);
      await pending;
      assert.equal(list.get(1).state,'progressing');
    }else if(kind==='filtered'){
      const pending=clear([entries[1]]);
      assert.deepEqual(calls,[[2,'forget']]);
      deferred.get(2).resolve(true);
      await pending;
      assert.deepEqual([...list.keys()],[1,3]);
    }else {
      list.delete(1);
      await clear([entries[0]]);
      assert.equal(calls.length,0);
    }
    assert(list.has(3),'active transfer never removed');
    passed++;
  }
  console.log('PASS '+passed+'/9 batch/row download removal scenarios');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
