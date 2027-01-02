// Actual Sultan shell functions, mocked Electron guest/DOM; no native app or network.
// Run with node test/tab-creation-urgent.js from an installed or source-only checkout.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const parts = (s, a, b) => {
  const i = s.indexOf(a), j = b ? s.indexOf(b, i + a.length) : s.length;
  assert.ok(i >= 0 && j > i, 'source region ' + a);
  return s.slice(i, j);
};
const tabSource = read('ui-tabs.js'), menu = read('ui-menu.js');
const address = read('ui-address-bar.js'), tools = read('ui-tab-tools.js'), look = read('ui-look.js');

function shell() {
  let guestSerial = 0;
  const nodes = new Map(), doc = { activeElement: null };
  class Node {
    constructor(tag = 'div') {
      this.tag = tag; this.children = []; this.classes = new Set(); this.attrs = new Map();
      this.style = { setProperty() {}, removeProperty() {} }; this.dataset = {}; this.events = new Map();
      this.hidden = false; this.value = ''; this.selectionStart = 0; this.selectionEnd = 0;
      this.offsetWidth = 100; this.queries = new Map(); this.parent = null; this.isConnected = true;
      if (tag === 'webview') this.guest = ++guestSerial;
      this.classList = {
        add: (...xs) => xs.forEach(x => this.classes.add(x)), remove: (...xs) => xs.forEach(x => this.classes.delete(x)),
        contains: x => this.classes.has(x),
        toggle: (x, on = !this.classes.has(x)) => { if (on) this.classes.add(x); else this.classes.delete(x); return !!on; },
      };
    }
    get className() { return [...this.classes].join(' '); }
    set className(v) { this.classes = new Set(v.split(/\s+/).filter(Boolean)); }
    get firstElementChild() { return this.children[0] || null; }
    get nextElementSibling() { return this.parent?.children[this.parent.children.indexOf(this) + 1] || null; }
    getURL() { return this.src || ''; }
    loadURL(v) { this.src = v; return Promise.resolve(); }
    getWebContentsId() { return this.guest; }
    setAttribute(k,v) { this.attrs.set(k, String(v)); }
    removeAttribute(k) { this.attrs.delete(k); }
    querySelector(s) {
      if (!this.queries.has(s)) this.queries.set(s, new Node('mock'));
      return this.queries.get(s);
    }
    addEventListener(k,f) { if (!this.events.has(k)) this.events.set(k, []); this.events.get(k).push(f); }
    fire(k,e={}) { for (const f of this.events.get(k) || []) f({ button:0, preventDefault(){}, stopPropagation(){}, ...e }); }
    focus() { doc.activeElement = this; }
    select() { this.selectionStart = 0; this.selectionEnd = this.value.length; }
    scrollIntoView() {}
    prepend(n) { this.insertBefore(n, this.firstElementChild); }
    appendChild(n) { this.insertBefore(n, null); }
    append(...ns) { for (const n of ns) this.appendChild(n); }
    insertBefore(n, before) {
      if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1);
      const at = before ? this.children.indexOf(before) : this.children.length;
      assert.ok(at >= 0, 'valid DOM insertion node');
      this.children.splice(at, 0, n); n.parent = this; n.isConnected = true;
      if (n.className === 'tab-select') this.queries.set('.tab-select', n);
    }
    replaceChildren(...ns) {
      this.children.forEach(n => { n.parent = null; n.isConnected = false; });
      this.children = []; this.append(...ns);
    }
    remove() {
      if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this),1);
      this.parent = null; this.isConnected = false;
    }
  }
  doc.createElement = tag => new Node(tag);
  doc.getElementById = id => {
    if (['page-translate-target','page-qr'].includes(id)) return null;
    if (!nodes.has(id)) nodes.set(id,new Node(id)); return nodes.get(id);
  };
  const tabsEl=doc.getElementById('tabs'), viewsEl=doc.getElementById('views');
  const urlEl=doc.getElementById('url'); urlEl.dataset.edited = '0'; urlEl.dataset.fresh = '0';
  const suggestEl=doc.getElementById('suggest'); suggestEl.hidden = true;
  const callbacks={}, notices=[];
  const noop=()=>{};
  const start='file:///sultan/start.html#local';
  const runtime=vm.createContext({
    document: doc, URL, URLSearchParams, location:{href:'file:///sultan/index.html'},
    tabsEl, viewsEl, urlEl, tabs:[], activeId:null, nextId:1, currentWs:0, START_PAGE:start,
    interfaceReady:true, mode:'real', bossOn:false, pickedTabs:new Set(), groupLabels:new Map(),
    splitPair:null, guestPartition:'sultan-private', lastMove:null, linkHint:new Node(),
    miniSources:[], history:[], previewFor:null, mutedSites:new Set(), settings:{},
    tabObserver:{observe:noop}, pageFind:{close:noop}, pageSnapshot:{cancel:noop},
    // mock scope and UI effects only: source performs its own tab selection, creation,
    // address changes, guest creation, URL load, ordering, and suggestion navigation.
    spaceOf:ws=>ws===9?9:0,
    inWs:t=>t.ws===runtime.currentWs || t.pinned && t.space===(runtime.currentWs===9?9:0),
    el:(tag,props,...children)=>{const n=new Node(tag); Object.assign(n,props); n.append(...children);return n},
    tabSilent:()=>false, T:s=>s, sound:noop, announceTab:noop, closeSiteInfo:noop,
    enableTabDrag:noop, enableTabPreview:noop, hueOf:()=>0, playEntrance:noop, updateStrip:noop, revealTab:noop, showSiteEnd:noop,
    scheduleTabSearchRefresh:noop, applyAudio:noop, updateNav:noop, updateShield:noop, refreshIslands:noop,
    refreshGroups:noop, applyWsVisibility:noop, drawWorkspaces:noop, clearPicked:noop, restSoon:noop,
    showPermbar:noop, hidePreview:noop, closeModal:noop, reportActiveTab:noop,
    updateTranslateBtn:noop, toast:s=>notices.push(s), focusPage:()=>runtime.current()?.view?.focus(),
    queueMicrotask:noop, setTimeout:noop, clearTimeout:noop,
    calculationRow:()=>null, toUrl:s=>s.trim() || start,
    window:{sultan:{onOpenTab:fn=>callbacks.open=fn,onTabWasDownload:noop,onOpenTabBehind:fn=>callbacks.behind=fn}},
  });
  vm.runInContext('function current(){return tabs.find(t=>t.id===activeId)}',runtime);
  const fragments=[
    parts(tools,'function safeUrl(', '// For checks that run every second'),
    parts(tools,'const readable =','/* ---------- tab islands'),
    parts(tabSource,'function go(', '// marks tabs'),
    parts(tabSource,'function newTab(', 'function openSavedBackground('),
    parts(tabSource,'function openSavedBackground(', 'function attachTabView('),
    parts(tabSource,'function attachTabView(', 'function remember('),
    'function releaseStrip() {}',
    parts(tabSource,'function wakeTab(', '// Speaker on the tab'),
    parts(tabSource,'function updateTabAudio(', '// A close may select'),
    parts(tabSource,'function activate('),
    parts(menu,'window.sultan.onOpenTab((url)', 'window.sultan.onToast('),
    parts(address,"document.getElementById('url-form').addEventListener", '/* ---------- address suggestions'),
    address.split('\n').find(l=>l.includes("document.getElementById('btn-newtab').addEventListener")),
    'const HOTKEYS = { '+look.split('\n').find(l=>l.includes("'new-tab': () => newTab()"))+' };',
    "const suggestEl=document.getElementById('suggest'); let suggestions=[], suggestSel=-1; const ICONS={go:'',tab:'',fav:'',hist:'',later:''}, KIND_LABEL={};",
    parts(address,'function drawSuggest()', "urlEl.addEventListener('input', () => { suggestions ="),
  ];
  if (address.includes('function formatCommittedAddress('))
    fragments.unshift(parts(address,'function formatCommittedAddress(', '// File names, not sites'));
  vm.runInContext(fragments.join('\n')+'\nfunction makeResults(rows, i=0) { suggestions=rows; suggestSel=i; drawSuggest(); }',runtime);
  const run=s=>vm.runInContext(s,runtime);
  return {runtime, run, start, callbacks, notices, nodes, tabsEl, viewsEl, urlEl, suggestEl, doc,
    add:(url,opts)=>runtime.newTab(url,opts), current:()=>runtime.current(), all:()=>runtime.tabs,
    results:(rows,i)=>runtime.makeResults(rows,i), submit:()=>doc.getElementById('url-form').fire('submit'), plus:()=>doc.getElementById('btn-newtab').fire('click'), ctrlT:()=>run("HOTKEYS['new-tab']()")};
}

let passed=0, failed=0;
function test(name,fn) {
  try { fn(); passed++; console.log('PASS '+name); }
  catch(e) { failed++; console.error('FAIL '+name+' — '+e.message); }
}
const url = i => 'https://example.invalid/page-'+i;
const addN=(s,n)=>Array.from({length:n},(_,i)=>s.add(url(i)));
function intact(s,records) {
  assert.equal(new Set(s.all().map(t=>t.id)).size,s.all().length,'unique tab IDs');
  assert.equal(new Set(s.all().map(t=>t.view)).size,s.all().length,'unique guest identities');
  assert.equal(s.tabsEl.children.length,s.all().length,'one strip node per tab');
  assert.equal(s.viewsEl.children.length,s.all().length,'one guest per tab');
  for(const [t,u] of records) { assert.ok(s.all().includes(t),'original tab retained'); assert.equal(t.view.getURL(),u,'original URL retained'); }
}
test('40 foreground tabs: every new tab preserves earlier pages',()=>{
  const s=shell(), records=[];
  for(let i=0;i<40;i++){const t=s.add(url(i)); records.push([t,url(i)]);assert.equal(s.current(),t);intact(s,records)}
});
test('actual plus control adds 25 distinct pages after 17 existing tabs',()=>{
  const s=shell(), original=addN(s,17);const records=original.map((t,i)=>[t,url(i)]);
  for(let i=0;i<25;i++){
    s.plus(); const fresh=s.current();assert.equal(s.all().length,18+i);
    s.urlEl.value=url(400+i);s.submit();
    records.push([fresh,url(400+i)]);intact(s,records);
  }
});
test('existing-tab IPC plus 30 background link tabs from the same opener',()=>{
  const s=shell(), original=addN(s,17), opener=original[3], selected=s.current();
  const records=original.map((t,i)=>[t,url(i)]);
  for(let i=0;i<30;i++){
    s.callbacks.behind(url(100+i),opener.view.guest,{space:0});
    assert.equal(s.current(),selected);
    assert.equal(s.all().length,18+i);
    const t=s.all().find(t=>t.view.getURL()===url(100+i));
    assert.equal(t.openedBy,opener.id);
    records.push([t,url(100+i)]);intact(s,records);
  }
  s.callbacks.open(url(200)); assert.equal(s.current().view.getURL(),url(200)); intact(s,records);
});
test('more than 20 tabs across two workspaces keep their opener and session',()=>{
  const s=shell();const normal=addN(s,17);
  s.runtime.currentWs=9; const own=s.add(url(50),{ws:9});
  for(let i=0;i<10;i++)s.callbacks.behind(url(60+i),own.view.guest,{space:9});
  assert.equal(s.all().length,28);assert.equal(s.current(),own);
  for(const t of s.all().filter(t=>t.openedBy===own.id)){assert.equal(t.ws,9);assert.equal(t.view.attrs.get('partition'),'space:9')}
  intact(s,normal.map((t,i)=>[t,url(i)]));
});
test('17 loaded pages: actual Ctrl+T handler clears old suggestion and edit before Enter',()=>{
  const s=shell(), original=addN(s,17), source=s.current(), other=original[3];
  s.urlEl.focus(); s.urlEl.value='old edit'; s.urlEl.dataset.edited='1';
  s.results([{kind:'tab',tabId:other.id,url:url(3),label:'switch'}]);
  s.ctrlT();const fresh=s.current();
  assert.equal(s.all().length,18);
  assert.equal(s.urlEl.dataset.edited,'0','old draft must not survive the new tab');
  assert.equal(s.urlEl.value,'','new local start page has its own blank address');
  assert.equal(s.suggestEl.hidden,true,'stale result must be closed');
  s.urlEl.value=url(300); s.submit();
  assert.ok(s.current()===fresh,'submit stays on the newly created tab');
  assert.equal(fresh.view.getURL(),url(300));
  assert.equal(source.view.getURL(),url(16));
  for(let i=18;i<25;i++)s.add(url(i));
  intact(s,original.map((t,i)=>[t,url(i)]));
});
test('stale tab-switch suggestion never navigates the selected page',()=>{
  const s=shell(), original=addN(s,25), selected=s.current(), closed=original[3];
  s.runtime.tabs.splice(s.runtime.tabs.indexOf(closed),1);closed.tab.remove();closed.view.remove();
  s.results([{kind:'tab',tabId:closed.id,url:url(3),label:'closed'}]);s.submit();
  assert.equal(s.current(),selected);
  assert.equal(selected.view.getURL(),url(24),'missing switch destination is not navigation');
});
test('old suggestion pointer callback cannot navigate newly selected page',()=>{
  const s=shell(), original=addN(s,21);
  s.results([{kind:'go',url:url(99),label:'old result'}]);
  const stale=s.suggestEl.children[0];
  const newTab=s.add(url(22));stale.fire('click');
  assert.equal(s.current(),newTab);assert.equal(newTab.view.getURL(),url(22));
  intact(s,original.map((t,i)=>[t,url(i)]));
});
test('queued activation of an invalid ID keeps a live selected page',()=>{
  const s=shell();addN(s,25);const selected=s.current();s.runtime.activate(999999);
  assert.ok(s.current()===selected,'selected tab identity preserved');assert.equal(selected.view.classList.contains('active'),true);
});
test('default web start page resets another tab’s edit without loading it into that tab',()=>{
  const s=shell(), original=addN(s,17), selected=s.current();
  s.runtime.START_PAGE='https://start.invalid/';
  s.urlEl.focus();s.urlEl.value='old input';s.urlEl.dataset.edited='1';
  s.results([{kind:'go',url:url(99),label:'stale'}]);
  s.plus();const fresh=s.current();
  assert.ok(fresh!==selected);assert.equal(s.urlEl.value,'https://start.invalid/');
  assert.equal(s.suggestEl.hidden,true);
  s.urlEl.value=url(600);s.submit();assert.equal(fresh.view.getURL(),url(600));
  intact(s,original.map((t,i)=>[t,url(i)]));
});
test('intentional current live switch and direct navigation still work',()=>{
  const s=shell(), original=addN(s,25), t=original[4];
  s.results([{kind:'tab',tabId:t.id,url:url(4),label:'switch'}]);s.submit();
  assert.equal(s.current(),t);assert.equal(t.view.getURL(),url(4));
  s.results([{kind:'go',url:url(100),label:'go'}]);s.submit();
  assert.equal(s.current(),t);assert.equal(t.view.getURL(),url(100));assert.equal(s.all().length,25);
});
console.log(`${passed}/${passed+failed} scenarios; simulated DOM/guests, NOT native Electron.`);
if(failed)process.exitCode=1;
