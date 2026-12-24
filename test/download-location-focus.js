// Node-only model of download preference focus during asynchronous IPC.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(process.argv[2] || path.join(__dirname, '../downloads-ui.js'), 'utf8');
const code = src.slice(0, src.indexOf('const downloadDate ='));
async function main() {
  let passed = 0;
  for (const kind of ['choose', 'ask', 'reset', 'cancel', 'reject', 'moved', 'closed', 'background', 'read']) {
    const doc = { body:{}, foreground:true, hasFocus() { return this.foreground; }, querySelector() { return null; } };
    const external = {};
    doc.activeElement = external;
    const requests = [], nodes = [];
    function el(tag, props, ...children) {
      const n = {...props, tag, children, isConnected:true, style:{}, attrs:{},
        setAttribute(k,v) { this.attrs[k]=v; },
        append(...c) { this.children.push(...c); },
        focus() { doc.activeElement=this; }
      };
      let disabled=false;
      Object.defineProperty(n,'disabled',{ get:()=>disabled, set(v) {
        disabled=v;
        if (v && doc.activeElement===n) doc.activeElement=doc.body;
      }});
      nodes.push(n); return n;
    }
    const cx=vm.createContext({el,T:s=>s,document:doc,window:{sultan:{downloadLocation(command){
      return new Promise((resolve,reject)=>requests.push({command,resolve,reject}));
    }}}});
    vm.runInContext(code,cx);
    const group=cx.downloadLocationControls();
    const [choose,reset]=nodes.filter(n=>n.tag==='button');
    const ask=nodes.find(n=>n.tag==='input');
    const status=nodes.find(n=>n.role==='status');
    assert.equal(doc.activeElement,external,'initial read must not steal focus');
    requests[0].resolve({folder:'/old',ask:true});
    await new Promise(setImmediate);
    assert.equal(choose.disabled,false,'initial read settled');
    assert.equal(doc.activeElement,external);
    if(kind==='read') { passed++; continue; }
    const active=kind==='ask'?ask:kind==='reset'?reset:choose;
    active.focus();
    let pending;
    if(kind==='ask') { ask.checked=false; pending=ask.onchange(); }
    else pending=active.onclick();
    assert.equal(doc.activeElement,group,kind+': pending group focus');
    assert.equal(group.tabIndex,-1);
    assert.equal(group.role,'group');
    assert.equal(group.attrs['aria-label'],'Folder');
    assert(choose.disabled&&reset.disabled&&ask.disabled);
    if(kind==='moved') doc.activeElement=external;
    if(kind==='closed') group.isConnected=false;
    if(kind==='background') doc.foreground=false;
    if(kind==='reject') requests[1].reject(Error('fixture'));
    else requests[1].resolve(kind==='reset'?{folder:'',ask:true}:kind==='cancel'?{folder:'/old',ask:true}:{folder:'/new',ask:kind!=='ask'});
    await pending;
    const expected=kind==='moved'?external:kind==='closed'||kind==='background'?group:kind==='reset'?choose:active;
    assert.equal(doc.activeElement,expected,kind+': settled focus');
    assert.equal(choose.disabled,false);
    assert.equal(reset.disabled,kind==='reset');
    assert.equal(ask.disabled,kind==='reset');
    assert.equal(ask.checked,kind!=='ask');
    if(kind==='reject') assert.equal(status.textContent,'Not available.');
    passed++;
  }
  console.log('PASS '+passed+'/9 download preference focus scenarios');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
