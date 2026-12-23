// Node-only model of print modal lifecycle and late asynchronous feedback.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const src=fs.readFileSync(process.argv[2]||path.join(__dirname,'../renderer-page-tools.js'),'utf8');
const code=src.slice(src.indexOf('function printPage()'),src.indexOf('async function toggleReader()'));
async function main(){
  let passed=0;
  for(const kind of ['in-page','subframe','main-nav','print-fail','print-boss','print-mode','print-detached','print-replaced','export-success','export-boss','export-reject','export-cancel']){
    const events=new Map(), notices=[], nodes=new Map();
    const view={isConnected:true,getWebContentsId:()=>1,
      addEventListener:(name,fn)=>events.set(name,fn),
      removeEventListener:(name,fn)=>{if(events.get(name)===fn)events.delete(name);}};
    const tab={view}, modal={hidden:true};
    let resolve,reject, jobs=0;
    const ipc=()=>{jobs++;return new Promise((a,b)=>{resolve=a;reject=b;});};
    function el(tag,props,...children) {
      const n={tag,...props,children,value:props.value||'',isConnected:true,
        append(...c){this.children.push(...c);},setAttribute(){},focus(){}};
      if(n.id)nodes.set(n.id,n);
      return n;
    }
    const cx=vm.createContext({current:()=>tab,mode:'real',bossOn:false,modalEl:modal,document:{querySelector:()=>null},
      safeUrl:()=> 'https://example.test/',T:x=>x,el,SultanPrint:{margins:['default'],options:()=>({})},
      toast:x=>notices.push(x),window:{sultan:{print:ipc,exportPage:ipc}},
      modalCleanup:null,openModal:(_,build)=>{modal.hidden=false;build({append(){}});},
      closeModal:()=>{modal.hidden=true;cx.modalCleanup?.();cx.modalCleanup=null;nodes.get('print-form').isConnected=false;}
    });
    vm.runInContext(code,cx); cx.printPage();
    assert.equal(modal.hidden,false);
    if(['in-page','subframe','main-nav'].includes(kind)){
      const event=kind==='main-nav'?'did-start-navigation':'did-navigate-in-page';
      events.get(event)?.({isMainFrame:kind!=='subframe'});
      assert.equal(modal.hidden,kind!=='subframe',kind);
      if(kind==='subframe')cx.closeModal();
      assert.equal(events.size,0,'navigation cleanup');
      assert.equal(jobs,0);
    }else{
      if(kind.startsWith('print')) nodes.get('print-form').onsubmit({preventDefault(){}});
      else nodes.get('save-pdf').onclick();
      assert.equal(jobs,1);
      assert.equal(modal.hidden,true);
      assert.equal(events.size,0);
      if(kind.endsWith('boss'))cx.bossOn=true;
      if(kind.endsWith('mode'))cx.mode='plain';
      if(kind.endsWith('detached'))view.isConnected=false;
      if(kind.endsWith('replaced'))tab.view={};
      if(kind==='export-reject')reject(Error('fixture'));
      else resolve(kind==='export-cancel'?null:kind==='export-success'||kind==='export-boss'?true:false);
      await new Promise(setImmediate);
      const expected=kind==='print-fail'||kind==='export-reject'?['Not available.']:kind==='export-success'?['Saved: PDF']:[];
      assert.deepEqual(notices,expected,kind);
    }
    passed++;
  }
  console.log('PASS '+passed+'/12 print modal lifecycle and feedback scenarios');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
