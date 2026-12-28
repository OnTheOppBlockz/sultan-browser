// 5,000 links / 200 folders: source UI model, not native layout or I/O timing.
// Run node test/bookmarks-5000.js; --before=/absolute/path/to/baseline.js compares prior source.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const root = path.resolve(__dirname, '..');
const beforeFile=process.argv.find(x=>x.startsWith('--before='))?.slice(9);
const baseline = !!beforeFile;
const model = require('../bookmarks');

function fixture() {
  let created = 0;
  let doc;
  class Node {
    constructor(tag, props = {}, ...children) {
      this.tagName = tag;
      this.children = [];
      this.attributes = {};
      this.dataset = {};
      this.listeners = {};
      this.classList = { add() {}, remove() {} };
      this.textContent = '';
      this.value = '';
      this.scrollTop = 0;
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
    select() {}
    querySelectorAll(selector) { const final=selector.trim().split(/\s+/).at(-1);const matches=n=>final.startsWith('.')?String(n.className||'').split(' ').includes(final.slice(1)):final==='input[type=search]'?n.tagName==='input'&&n.type==='search':final.startsWith('button')?n.tagName==='button':n.tagName===final;const out=[];const walk=n=>{for(const child of n.children){if(matches(child))out.push(child);walk(child)}};walk(this);return out;}
    querySelector(selector) {return this.querySelectorAll(selector)[0]||null;}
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
  doc.body.append(body);
  const el = (tag, props, ...children) => new Node(tag, props, ...children);
  const favorites = Array.from({ length: 200 }, (_, i) => ({ type:'folder', id:'f'+i, title:'Folder '+i }));
  favorites.push(...Array.from({ length:5000 }, (_,i) => ({
    title:'Bookmark '+i, url:'https://example.test/bookmark/'+i, folderId:'f'+i%200 })));
  const c = vm.createContext({ document:doc, el, T:x=>x, mode:'real', SULTAN_LANG:'en-US', settings:{}, favorites,
    drawer:new Node('aside'), panelName:'favs', drawerBody:body, letterTile:()=>el('span',{}), bindSavedLink:(n,u,run)=>{n.run=run;},
    panelEmpty:()=>el('div',{}), current:()=>null,
    closePanel(){}, toast(){}, Option:class extends Node {constructor(text,value){super('option',{textContent:text,value});}},
    MutationObserver:class {observe(){} disconnect(){}}, enableListDrag(){}, URL,
    refreshStartPage(){}, window:{ sultan:{ bookmarkSources:()=>Promise.resolve([]), changeBookmark:async request=>{const next=model.change(c.favorites,request);return next?{ok:true,favorites:structuredClone(next)}:{ok:false};} }},
    tabUrl:()=>'',
  });
  const load = (file, call) => vm.runInContext(fs.readFileSync(path.resolve(root,file),'utf8')+'\n'+call,c);
  const find = (n, test) => test(n) ? n : n.children.map(ch=>find(ch,test)).find(Boolean);
  const measure = fn => {
    const before = created, t = performance.now(); fn();
    return {nodes:created-before,ms:+(performance.now()-t).toFixed(2)};
  };
  return { body, doc, c, favorites, load, find, measure };
}

async function round(){
 const f=fixture(),stats={};
 const find=(test)=>f.find(f.body,test);
 const items=()=>find(n=>n.className==='bm-items');
 const input=()=>find(n=>n.type==='search');
 const set=q=>{const s=input();s.value=q;s.listeners.input()};
 const rows=()=>items().children.filter(n=>n.className==='fav');
 const run=async (name,fn)=>{const t=performance.now();await fn();stats[name]=+(performance.now()-t).toFixed(2)};
 stats.open=f.measure(()=>f.load(baseline?path.resolve(beforeFile):'bookmarks-ui.js','SultanBookmarks.manager(drawerBody)')).ms;
 assert.equal(rows().length,200);
 stats.broad=f.measure(()=>set('Bookmark')).ms;assert.equal(rows().length,5000);
 const old=rows()[0];stats.same=f.measure(()=>set('example.test/bookmark')).ms;assert.equal(rows().length,5000);assert.equal(rows()[0],old);
 stats.narrow=f.measure(()=>set('Bookmark 1')).ms;assert.equal(rows().length,1111);
 const edit=async(target,title,folderId)=>{
  const row=rows().find(r=>r.dataset.url===target);assert(row);
  row.children[1].listeners.click({currentTarget:row.children[1]});
  const editor=find(n=>n.className==='bm-editor');
  const inputs=editor.querySelectorAll('input');inputs[0].value=title;
  if(folderId)editor.querySelector('select').value=folderId;
  await editor.querySelectorAll('button').at(-1).listeners.click();
 };
 const target='https://example.test/bookmark/1001';
 const stable=rows().find(r=>r.dataset.url==='https://example.test/bookmark/1002');
 f.body.scrollTop=333;
 await run('rename',()=>edit(target,'Bookmark 1001 renamed'));
 const queryAfterRename=input().value;
 const focusedAfterRename=f.doc.activeElement?.title;
 if(!baseline){assert.equal(queryAfterRename,'Bookmark 1');assert.equal(focusedAfterRename,target);assert.equal(f.body.scrollTop,333);assert.equal(rows().find(r=>r.dataset.url==='https://example.test/bookmark/1002'),stable);}
 set('Bookmark 1');
 await run('move',()=>edit(target,'Bookmark 1001 renamed','f199'));
 assert.equal(f.c.favorites.find(x=>x.url===target).folderId,'f199');
 const queryAfterMove=input().value;
 if(!baseline){assert.equal(queryAfterMove,'Bookmark 1');assert.equal(rows().find(r=>r.dataset.url===target).children[0].children[1].lastChild.textContent,target+' · Folder 199');}
 set('Bookmark 1');
 const row=rows().find(r=>r.dataset.url===target);
 await run('delete',async()=>{row.children[2].listeners.click();const editor=find(n=>n.className==='bm-editor');await editor.querySelectorAll('button').at(-1).listeners.click()});
 assert(!f.c.favorites.some(x=>x.url===target));assert.equal(f.c.favorites.length,5199);
 return {stats,queryAfterRename,queryAfterMove,focusedAfterRename};
}
(async()=>{for(let i=0;i<5;i++){const result=await round();console.log(JSON.stringify(result))}console.log('PASS model checks; Undo not implemented by existing model, native and persistence timing not measured.');})().catch(e=>{console.error(e);process.exit(1)});
