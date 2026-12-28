// Run: node --test test/download-list-500.js
// Actual renderer controller with DOM stand-ins; metrics are not native timing.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const source = fs.readFileSync(process.env.DOWNLOAD_UI_SOURCE || path.join(__dirname, '../downloads-ui.js'), 'utf8');
function fixture() {
  const count = { formats:0, writes:0, moves:0, created:0 };
  const doc = {};
  class Node {
    constructor(tag, props = {}, ...children) {
      this.tag=tag; this.children=[]; this.dataset={}; this.attrs={}; this.listeners={};
      this.classList={add(){},remove(){}}; this.style={}; this.value=''; this.scrollTop=0;
      this.textContent=''; Object.assign(this,props); this.append(...children); count.created++;
    }
    get textContent(){return this.text;}
    set textContent(value){this.text=value; count.writes++;}
    get firstElementChild(){return this.children[0] || null;}
    get nextElementSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1] || null;}
    get isConnected(){return this===doc.body || !!this.parent?.isConnected;}
    contains(n){return n===this || this.children.some(c=>c.contains(n));}
    focus(){if(this.isConnected) doc.activeElement=this;}
    remove(){if(!this.parent)return; if(this.isConnected && this.contains(doc.activeElement))doc.activeElement=doc.body;
      this.parent.children.splice(this.parent.children.indexOf(this),1); this.parent=null; count.moves++;}
    insertBefore(n,b){if(n===b)return; n.remove();const i=b?this.children.indexOf(b):this.children.length;
      assert(i>=0);this.children.splice(i,0,n);n.parent=this;count.moves++;}
    append(...ns){for(const n of ns)if(n instanceof Node)this.insertBefore(n,null);}
    replaceChildren(...ns){for(const n of [...this.children])n.remove();this.append(...ns);}
    matches(q){if(q.startsWith('.'))return (this.className||'').split(' ').includes(q.slice(1));
      if(q==='input[type=search]')return this.tag==='input'&&this.type==='search';
      const attr=q.match(/^\[data-([\w-]+)(?:="([^"]+)")?\]$/);
      if(attr)return attr[2]===undefined?attr[1] in this.dataset:this.dataset[attr[1]]===attr[2];
      return this.tag===q;}
    querySelectorAll(q){return this.children.flatMap(n=>[...(n.matches(q)?[n]:[]),...n.querySelectorAll(q)]);}
    querySelector(q){return this.querySelectorAll(q)[0]||null;}
    closest(q){return this.matches(q)?this:this.parent?.closest(q)||null;}
    setAttribute(k,v){this.attrs[k]=String(v);}
    removeAttribute(k){delete this.attrs[k];}
    addEventListener(k,f){this.listeners[k]=f;}
  }
  doc.body=new Node('body');doc.activeElement=doc.body;
  const container=new Node('main');doc.body.append(container);
  const items=new Map(Array.from({length:500},(_,i)=>[i+1,{
    id:i+1,name:'File '+(i+1)+'.pdf',state:i===499?'progressing':'completed',
    started:1700000000000-i*3600000,received:i===499?100:1000,total:1000,speed:30,path:'/dummy',check:i===499?'':'clean',
    canOpenAfter:i===499,openAfter:false
  }]));
  const intl={DateTimeFormat:Intl.DateTimeFormat, RelativeTimeFormat:Intl.RelativeTimeFormat,
    NumberFormat:function(...args){const fmt=new Intl.NumberFormat(...args);return {format(v){count.formats++;return fmt.format(v);}};}};
  const calls=[];
  const data={document:doc,Intl:intl,SULTAN_LANG:'en-US',mode:'real',panelName:'downloads',
    drawer:new Node('aside'),drawerBody:container,downloadsList:items,el:(...a)=>new Node(...a),
    panelCleanup:null,T:x=>x,panelEmpty:()=>new Node('div'),toast(){},refreshBadge(){},
    window:{sultan:{downloadAction:async(id,action)=>{calls.push([id,action]);return false;}}}};
  vm.runInNewContext(source+'\nthis.draw=()=>drawDownloads(drawerBody)',data);
  data.renderDownloads=data.draw;data.panelRedraw=data.draw;
  const measure=fn=>{const before={...count};const t=performance.now();fn();return {...Object.fromEntries(Object.keys(count).map(k=>[k,count[k]-before[k]])),ms:+(performance.now()-t).toFixed(2)};};
  return {data,doc,container,items,measure,calls,draw:data.draw,rows:()=>container.querySelectorAll('.dl'),
    row:id=>container.querySelectorAll('.dl').find(n=>n.dataset.download===String(id)),
    search:q=>{const input=container.querySelector('input[type=search]');input.value=q;input.listeners.input();}};
}
test('500 downloads: one progress update formats only the changed transfer, search keeps order',()=>{
  const f=fixture(),open=f.measure(f.draw);
  assert.equal(f.rows().length,500);
  const live=f.row(500), pause=live.querySelector('[data-action="pause"]');pause.focus();
  f.container.scrollTop=400;
  f.items.get(500).received=200;
  const progress=f.measure(f.draw);
  assert.equal(f.row(500),live);
  assert.equal(f.doc.activeElement,pause);
  assert.equal(f.container.scrollTop,400);
  assert.equal(live.querySelector('.prog').attrs['aria-valuenow'],'20');
  const search=f.measure(()=>f.search('File 1'));
  assert.equal(f.rows().length,111);assert.equal(f.rows()[0].dataset.download,'1');
  f.search('');assert.equal(f.rows().length,500);assert.equal(f.container.scrollTop,400);
  console.log({open,progress,search});
  assert(progress.formats<=4,'avoid formatting 499 unchanged terminal downloads');
});
test('one state change preserves surviving controls in place, scroll and new check state',()=>{
  const f=fixture();f.draw();const row=f.row(1),btn=row.querySelector('[data-action="show"]');btn.focus();
  f.container.scrollTop=280;
  Object.assign(f.items.get(500),{state:'completed',check:'checking',received:1000});
  const complete=f.measure(f.draw);
  assert.equal(f.row(1),row);assert.equal(f.doc.activeElement,btn);assert.equal(f.container.scrollTop,280);
  assert(!f.row(500).querySelector('[data-action="open"]'));
  assert.match(f.row(500).querySelector('.meta').textContent,/Checking for viruses/);
  f.items.get(500).check='threat';f.draw();
  assert(f.row(500).querySelector('[data-action="delete"]'));
  assert(!f.row(500).querySelector('[data-action="open"]'));
  f.items.get(500).check='kept';f.draw();
  assert(f.row(500).querySelector('[data-action="open"]'));
  assert.match(f.row(500).querySelector('.meta').textContent,/threat/);
  Object.assign(f.items.get(1),{total:3000,received:3000});f.draw();
  assert.match(row.querySelector('.meta').textContent,/3 kB/);
  console.log({complete});
  assert(complete.moves<50,'do not detach hundreds of unchanged rows');
});
test('failed open-after IPC restores the checkbox even if the data did not change',async()=>{
  const f=fixture();f.draw();const option=f.row(500).querySelector('[data-action="open-after"]');
  option.checked=true;option.focus();await option.onchange();
  assert.deepEqual(f.calls,[[500,'open-after']]);
  assert.equal(option.checked,false);assert.equal(option.disabled,false);
  assert.equal(f.doc.activeElement,f.row(500));
});
