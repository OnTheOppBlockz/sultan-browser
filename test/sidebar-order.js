// Run: node --test test/sidebar-order.js
// Actual renderer controller with DOM stand-ins; metrics are not native timing.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const source = fs.readFileSync(process.env.SIDEBAR_UI_SOURCE || path.join(__dirname, '../ui-sidebar.js'), 'utf8');
function fixture() {
  const count = { formats:0, writes:0, moves:0, created:0 };
  const doc = {};
  class Node {
    constructor(tag, props = {}, ...children) {
      this.tag=tag; this.children=[]; this.dataset={}; this.attrs={}; this.listeners={};
      this.classList={add(){},remove(){},toggle(){}}; this.style={setProperty(){}}; this.value=''; this.scrollTop=0;
      this.textContent=''; Object.assign(this,props); this.append(...children); count.created++;
    }
    get childElementCount(){return this.children.length;}
    cloneNode(){return new Node(this.tag);}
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
    matches(q){if(q==='button,input')return ['button','input'].includes(this.tag);if(q==='input[type=text]')return this.tag==='input'&&this.type==='text';if(q.startsWith('.'))return (this.className||'').split(' ').includes(q.slice(1));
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
  const ids=new Map();doc.addEventListener=()=>{};doc.getElementById=id=>{if(!ids.has(id)){const node=new Node(id==='sidesetup'||id==='sidepanels'?'div':'button');node.append(new Node('svg'));ids.set(id,node);doc.body.append(node);}return ids.get(id);};
  const container=new Node('main');doc.body.append(container);
  const saves=[],favicon=[];
  const data={document:doc,URL,mode:'real',settings:{sidebarHide:[]},currentWs:0,workspaces:[{id:'one',name:'Work'}],
    T:x=>x,interactive:'button,input',el:(...a)=>new Node(...a),
    MutationObserver:class {observe(){}},hueOf:()=>0,window:{addEventListener(){},sultan:{
      favicon:async u=>{favicon.push(u);return '';},panelsSet:async items=>{saves.push(items.map(p=>p.url));}
    }}};
  const cut=source.indexOf('function toggleWebPanel(');
  vm.runInNewContext(source.slice(0,cut)+`
this.setSites=items=>{panelSites=items;};this.draw=drawPanelButtons;this.setup=drawSideSetup;this.unread=(url,n)=>{panelUnread.set(url,n);drawPanelButtons();};this.move=typeof movePanelSite==='function'?movePanelSite:null;`,data);
  const items=Array.from({length:8},(_,i)=>({url:'https://site'+(i+1)+'.test/',title:'Site '+(i+1)}));
  data.setSites(items);
  return {data,doc,items,saves,favicon,buttons:()=>doc.getElementById('sidepanels').children,setup:doc.getElementById('sidesetup'),count};
}
test('eight site buttons survive unread-title changes without refetch or focus loss',()=>{
  const f=fixture();f.data.draw();const original=f.buttons()[1];original.focus();
  assert.equal(f.favicon.length,8);
  f.data.unread(f.items[1].url,105);
  assert.equal(f.buttons()[1],original);
  assert.equal(f.doc.activeElement,original);
  assert.equal(original.querySelector('.wp-badge').textContent,'99+');
  assert.equal(f.favicon.length,8);
  f.data.unread(f.items[1].url,0);assert.equal(original.querySelector('.wp-badge'),null);
});
test('reorder persists the same sites and keeps the selected logical control and draft text',()=>{
  const f=fixture();f.data.draw();f.data.setup();
  const url=f.items[1].url;const original=f.buttons()[1];
  const control=key=>f.setup.querySelectorAll('button,input').find(n=>n.dataset.setupKey===key);
  const up=control('site:'+url+':up');assert(up);up.focus();
  const input=control('site-input');input.value='unfinished.example.test';f.setup.scrollTop=100;
  up.listeners.click({preventDefault(){}});
  assert.equal(f.buttons()[0],original);assert.equal(f.saves.length,1);assert.equal(f.saves[0][0],url);assert.equal(f.saves[0].length,8);
  assert.equal(control('site-input').value,'unfinished.example.test');assert.equal(f.setup.scrollTop,100);
  assert.equal(f.doc.activeElement,control('site:'+url+':down'));
  assert.equal(f.data.move(url,-1),false);assert.equal(f.data.move('missing',1),false);assert.equal(f.saves.length,1);
});
