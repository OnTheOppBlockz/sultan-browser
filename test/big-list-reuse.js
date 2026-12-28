// Source-level regression + allocation counts. Not a browser layout benchmark.
// Run: node test/big-list-reuse.js [path-to-source] [--baseline]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const root = process.argv[2] && process.argv[2] !== '--baseline' ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
const baseline = process.argv.includes('--baseline');

function fixture() {
  let created = 0, selectedUrl = '';
  let doc;
  class Node {
  get firstElementChild() { return this.children[0]; }
    constructor(tag, props = {}, ...children) {
      this.tagName = tag;
      this.children = [];
      this.attributes = {};
      this.dataset = {};
      this.listeners = {};
      this.classList = { add() {}, remove() {} };
      this.textContent = '';
      this.value = '';
      Object.assign(this, props);
      this.append(...children);
      created++;
    }
    get childElementCount() { return this.children.length; }
    get firstChild() { return this.children[0]; }
    get lastChild() { return this.children.at(-1); }
    get selectedOptions() { return [this.children.find(n => n.value === this.value) || this.children[0]]; }
    get isConnected() { return this === doc.body || !!this.parent?.isConnected; }
    remove() {
      if (!this.parent) return;
      const a = this.parent.children;
      const i = a.indexOf(this);
      if (i !== -1) a.splice(i, 1);
      this.parent = null;
    }
    append(...nodes) {
      for (const n of nodes) {
        if (typeof n === 'string') continue;
        if (n.tagName === '#fragment') { this.append(...n.children.slice()); continue; }
        n.remove();
        this.children.push(n);
        n.parent = this;
      }
    }
    add(node) { this.append(node); }
    replaceChildren(...nodes) {
      for (const n of this.children) n.parent = null;
      this.children = [];
      this.append(...nodes);
    }
    insertBefore(node, before) {
      node.remove(); node.parent = this;
      this.children.splice(this.children.indexOf(before), 0, node);
    }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    removeAttribute(name) { delete this.attributes[name]; }
    getAttribute(name) { return this.attributes[name] ?? null; }
    style = {};
    addEventListener(name, fn) { this.listeners[name] = fn; }
    focus() { doc.activeElement = this; }
    scrollIntoView() { this.scrolled = true; }
    showModal() {}
    close() {}
    contains(node) { return this === node || this.children.some(n => n.contains(node)); }
  }
  doc = { createDocumentFragment: () => new Node('#fragment'),
    createElementNS: (_, tag) => new Node(tag), querySelector: () => null };
  doc.body = new Node('body');
  doc.getElementById = id => new Node('div', { id });
  const body = new Node('main');
  body.querySelector = () => null;
  doc.body.append(body);
  const el = (tag, props, ...children) => new Node(tag, props, ...children);
  const favorites = Array.from({ length: 200 }, (_, i) => ({ type:'folder', id:'f'+i, title:'Folder '+i }));
  favorites.push(...Array.from({ length:5000 }, (_,i) => ({
    title:'Bookmark '+i, url:'https://example.test/bookmark/'+i, folderId:'f'+i%200 })));
  const history = Array.from({length:2000}, (_,i) => ({
    title:'Visit '+i, url:'https://history.test/'+i, at:1700000000000-i*60000 }));
  const c = vm.createContext({ document:doc, el, T:x=>x, mode:'real', SULTAN_LANG:'en-US', settings:{}, favorites, history,
    drawer:new Node('aside'), panelName:'favs', drawerBody:body, historyBounds:()=>[0,Infinity],
    historyDeletion:null, letterTile:()=>el('span',{}), bindSavedLink:(n,u,run)=>{n.run=run;},
    panelEmpty:()=>el('div',{}), current:()=>null, newTab:url=>{selectedUrl=url;},
    closePanel(){}, toast(){}, Option:class extends Node {constructor(text,value){super('option',{textContent:text,value});}},
    MutationObserver:class {observe(){} disconnect(){}}, enableListDrag(){}, URL,
    window:{ sultan:{ bookmarkSources:()=>Promise.resolve([]) }},
    bossOn:false, closeTabSearch(){}, closeQuick(){}, closeGxMenu(){}, closeModal(){},
    menuEntries:fn=>fn('New tab','Ctrl+T',()=>{}), toolbarEditor:{open(){}}, TOGGLES:[], QUICK_SWITCHES:[],
    SETTINGS_PAGES:{}, SIDEBAR_ITEMS:[], tabs:[], inWs:()=>true, tabUrl:()=>'', knownTabUrl:()=>'', saveSetting(){}, sound(){}, limiterLast:{},
  });
  const load = (file, call) => vm.runInContext(fs.readFileSync(path.join(root,file),'utf8')+'\n'+call,c);
  const find = (n, test) => test(n) ? n : n.children.map(ch=>find(ch,test)).find(Boolean);
  const measure = fn => {
    const before = created, t = performance.now(); fn();
    return {nodes:created-before,ms:+(performance.now()-t).toFixed(2)};
  };
  return { body, doc, c, favorites, history, load, find, measure, getUrl:()=>selectedUrl };
}
const results = {};
{
  const f=fixture();
  const open=f.measure(()=>f.load('history-ui.js','drawHistory(drawerBody)'));
  const list=f.find(f.body,n=>n.className==='history-list');
  const input=f.find(f.body,n=>n.type==='search');
  const rows=()=>list.children.filter(n=>n.className==='hist');
  assert.equal(rows().length,2000);
  const first=rows()[0];
  const broad=f.measure(()=>{input.value='history.test';input.oninput();});
  assert.equal(rows().length,2000);
  if (!baseline) assert.ok(rows()[0]===first, 'history row is reused');
  const narrow=f.measure(()=>{input.value='Visit 1';input.oninput();});
  assert.equal(rows().length,1111);
  assert.equal(rows()[0].firstChild.title,'https://history.test/1');
  f.history[1].title='Visit 1 renamed';
  input.oninput();
  assert.equal(rows()[0].firstChild.children[1].firstChild.textContent,'Visit 1 renamed');
  assert.equal(f.doc.activeElement,input);
  results.history={open,broad,narrow};
}
{
  const f=fixture();
  const open=f.measure(()=>f.load('bookmarks-ui.js','SultanBookmarks.manager(drawerBody)'));
  const list=f.find(f.body,n=>n.className==='bm-items');
  const input=f.find(f.body,n=>n.type==='search');
  const set=q=>{input.value=q;input.listeners.input();};
  assert.equal(list.children.length,200);
  input.focus();
  const broad=f.measure(()=>set('bookmark'));
  assert.equal(list.children.length,5000);
  const item=list.children[1];
  assert.equal(item.draggable,false);
  const same=f.measure(()=>set('example.test/bookmark'));
  if (!baseline) assert.ok(list.children[1]===item, 'favorite row is reused');
  const narrow=f.measure(()=>set('Bookmark 1'));
  assert.equal(list.children.length,1111);
  assert.equal(list.children[0].dataset.url,'https://example.test/bookmark/1');
  assert.equal(list.children[0].firstChild.children[1].lastChild.textContent,'https://example.test/bookmark/1 · Folder 1');
  assert.equal(f.doc.activeElement,input);
  set('');
  assert.equal(list.children.length,200);
  assert.equal(list.children[0].draggable,true);
  results.favorites={open,broad,same,narrow};
}
{
  const f=fixture();
  const open=f.measure(()=>f.load('palette.js','commandPaletteImpl.open()'));
  const list=f.find(f.doc.body,n=>n.id==='command-results');
  const input=f.find(f.doc.body,n=>n.role==='combobox');
  const set=q=>{input.value=q;input.oninput();};
  assert.equal(list.children.length,5105); // 1 browser, 1 toolbar, 3 limiters, 5000 bookmarks, 100 recent visits
  const broad=f.measure(()=>set('bookmark'));
  assert.equal(list.children.length,5000);
  const first=list.children[0];
  const same=f.measure(()=>set('Bookmark'));
  if (!baseline) assert.ok(list.children[0]===first, 'palette row is reused');
  const narrow=f.measure(()=>set('Bookmark 1'));
  assert.equal(list.children[0].firstChild.textContent,'Bookmark 1');
  const key=name=>input.onkeydown({key:name,preventDefault(){},stopPropagation(){}});
  key('ArrowDown');
  assert.equal(input.getAttribute('aria-activedescendant'),list.children[1].id);
  assert.equal(list.children[1].getAttribute('aria-selected'),'true');
  assert.equal(list.children[1].scrolled,true);
  key('ArrowUp'); key('Enter');
  assert.equal(f.getUrl(),'https://example.test/bookmark/1');
  results.palette={open,broad,same,narrow};
}
console.log(JSON.stringify(results,null,2));
console.log('PASS  large-list counts, order, row identity (candidate), fresh text, keyboard/selection, link and drag semantics in source fixture');
