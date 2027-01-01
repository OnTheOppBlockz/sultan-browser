'use strict';
// Actual renderer functions evaluated with modeled elements; not Electron.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../ui-tabs.js'), 'utf8').replace(/\r\n/g, '\n');
const tools = fs.readFileSync(path.join(__dirname, '../ui-tab-tools.js'), 'utf8').replace(/\r\n/g, '\n');
const menu = fs.readFileSync(path.join(__dirname, '../ui-menu.js'), 'utf8').replace(/\r\n/g, '\n');
const extract = (source, name) => source.match(new RegExp('function '+name+'\\([^\\n]*\\) \\{[\\s\\S]*?\\n\\}\\n'))?.[0] || '';
function fixture() {
  class Element {
    constructor() { this.children = []; this.nodes = new Map(); this.parent = null; this.attrs = {}; this.style = {setProperty(){},removeProperty(){}}; const c = new Set(); this.classList = {add:x=>c.add(x),remove:x=>c.delete(x),contains:x=>c.has(x),toggle(x,v){if(v)c.add(x);else c.delete(x);}}; }
    querySelector(s) { if(!this.nodes.has(s)) this.nodes.set(s,new Element()); return this.nodes.get(s); }
    setAttribute(k,v) {this.attrs[k]=v;}
    addEventListener(){} focus(){} select(){}
    prepend(n){this.insertBefore(n,this.firstElementChild);}
    get firstElementChild(){return this.children[0]||null;}
    get nextElementSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1]||null;}
    appendChild(n){this.insertBefore(n,null);}
    insertBefore(n,b){if(n.parent)n.parent.children.splice(n.parent.children.indexOf(n),1); const at=b?this.children.indexOf(b):this.children.length; if(at<0)throw Error('not a child'); this.children.splice(at,0,n);n.parent=this;}
  }
  const tabs=[],tabsEl=new Element(),urlEl=new Element();urlEl.dataset={};
  let active;
  const sb={tabs,tabsEl,urlEl,START_PAGE:'https://test.invalid/start',interfaceReady:false,nextId:1,currentWs:0,
    document:{createElement:()=>new Element()},T:x=>x,el:()=>new Element(),sound(){},spaceOf:()=>0,inWs:()=>true,
    updateTabAudio(){},enableTabDrag(){},enableTabPreview(){},safeUrl:v=>v?.url||'',hueOf:()=>0,tabObserver:{observe(){}},updateStrip(){},revealTab(){},
    scheduleTabSearchRefresh(){},attachTabView(t,url){t.view={url,getWebContentsId:()=>t.id};},current:()=>active,applyAudio(){},
    announceTab(){},activate(id){active=tabs.find(t=>t.id===id);},focusPage(){},URL,Date,window:{sultan:{onOpenTabBehind(fn){sb.route=fn;}}}};
  vm.createContext(sb);
  vm.runInContext(extract(src,'newTab')+extract(tools,'tabRoot')+extract(tools,'islandOf')+
    menu.match(/window\.sultan\.onOpenTabBehind\(\(url, from, extra\) => \{[\s\S]*?\n\}\);/)[0],sb);
  return {sb,tabs,tabsEl,active:()=>active,newTab:(url,opts={})=>sb.newTab(url,opts)};
}
const address = n => 'https://test.invalid/page/'+n;
function sameIdentities(f,expected) {
  assert.equal(f.tabs.length,expected.length);
  assert.equal(new Set(f.tabs.map(t=>t.id)).size,expected.length);
  assert.deepEqual(f.tabs.map(t=>t.view.url),expected.map(t=>t.view.url));
  assert.deepEqual(f.tabs.map(t=>t.tab),f.tabsEl.children);
  expected.forEach(t=>assert.ok(f.tabs.includes(t)));
}
test('32 direct opens retain all IDs, URLs, guests and strip nodes',()=>{
  const f=fixture(),expected=[];
  for(let n=0;n<32;n++){expected.push(f.newTab(address(n)));sameIdentities(f,expected);}
  assert.equal(f.active(),expected.at(-1));
});
test('32 link IPC opens retain existing tabs, opener, order and active tab',()=>{
  const f=fixture(),first=f.newTab(address(0)),tail=f.newTab(address(99)),expected=[first];
  f.sb.activate(first.id);
  for(let n=1;n<=32;n++){f.sb.route(address(n),first.id,{space:0});expected.push(f.tabs.find(t=>t.view.url===address(n)));sameIdentities(f,[...expected,tail]);assert.equal(f.active(),first);}
});
test('65 chained link opens stay one island',()=>{
  const f=fixture(),root=f.newTab(address(0)),tail=f.newTab(address(99)),chain=[root];let opener=root;
  for(let n=1;n<=65;n++){opener=f.newTab(address(n),{opener,background:true});chain.push(opener);}
  sameIdentities(f,[...chain,tail]);
  const island=f.sb.islandOf(opener);assert.equal(island?.root,root);assert.equal(island?.members.length,66);
});
test('a late sibling follows the full 65-tab opener chain',()=>{
  const f=fixture(),root=f.newTab(address(0)),tail=f.newTab(address(99)),chain=[root];let opener=root;
  for(let n=1;n<=65;n++){opener=f.newTab(address(n),{opener,background:true});chain.push(opener);}
  const last=f.newTab(address(100),{opener:root,background:true});
  sameIdentities(f,[...chain,last,tail]);
});
test('cycle guard keeps malformed opener ancestry finite and deterministic',()=>{
  const f=fixture(),a=f.newTab(address(0)),b=f.newTab(address(1)),c=f.newTab(address(2));
  a.openedBy=b.id;b.openedBy=a.id;c.openedBy=b.id;
  const root=f.sb.tabRoot(new Map(f.tabs.map(t=>[t.id,t])));
  assert.equal(root(c),a);assert.equal(root(b),a);assert.equal(root(a),a);
});
