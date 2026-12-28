// Run: node --test test/tab-selection-batch.js
// Exact renderer functions in an isolated strip fixture. No Electron guests or network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { performance } = require('node:perf_hooks');
const root = process.env.MANY_TABS_SOURCE || path.resolve(__dirname, '..');
const source = ['tab-groups.js', 'ui-tab-select.js'].map(n => fs.readFileSync(path.join(root, n), 'utf8')).join('\n');
function fixture(n = 200) {
  const stats = { refresh: 0, selection: 0, scroll: 0, pinSaves: 0, loads: 0, audio: 0, closes: 0 };
  const children = [], events = {}, views = new Map();
  class StripNode {
    constructor(id) {
      this.id = id; this.hidden = false; this.classes = new Set(); this.attrs = new Map(); this.textContent = '';
      this.classList = { contains: k => this.classes.has(k), toggle: (k, on) => on ? this.classes.add(k) : this.classes.delete(k) };
      this.style = { setProperty() {}, removeProperty() {} };
      this.selector = { setAttribute: (k, v) => { this.attrs.set(k, v); if (k === 'aria-description') stats.selection++; } };
    }
    get offsetWidth() { return this.hidden || ['ws-hidden','group-hidden','island-hidden'].some(k => this.classes.has(k)) ? 0 : 20; }
    get nextElementSibling() { return children[children.indexOf(this) + 1]; }
    querySelector() { return this.selector; }
    remove() { const i = children.indexOf(this); if (i !== -1) children.splice(i, 1); }
    before(node) { if (node !== this) { node.remove(); children.splice(children.indexOf(this), 0, node); } }
    after(node) { if (node !== this) { node.remove(); children.splice(children.indexOf(this) + 1, 0, node); } }
    scrollIntoView() { stats.scroll++; }
    setAttribute(k,v) { this.attrs.set(k,v); }
    getBoundingClientRect() { const i = children.indexOf(this); return {width:this.offsetWidth,left:i*20,right:i*20+20,top:i*20,bottom:i*20+20,height:20}; }
  }
  let resolveMenu, menuAction = 'mute';
  const ctx = {
    tabs: [], tabsEl:{children}, currentWs:0, activeId:1, workspaces:[{id:2,name:'عمل'}], T:s=>s,
    tabRail:()=>false, getComputedStyle:()=>({direction:'ltr'}), el:(_t,props)=>Object.assign(new StripNode('label'),props),
    inWs:t=>Boolean(t.pinned || (t.ws||0)===ctx.currentWs), current:()=>ctx.tabs.find(t=>t.id===ctx.activeId),
    refreshIslands(){stats.refresh++; ctx.refreshGroups();}, savePins(){stats.pinSaves++;},
    moveToWs(list,id){for(const t of list)t.ws=id;},tabUrl:t=>t.url, wsName:()=> 'Main', window:{addEventListener:(k,fn)=>events[k]=fn,sultan:{tabsMenu:()=>menuAction==='defer'?new Promise(r=>resolveMenu=r):Promise.resolve(menuAction)}},
    modalEl:{hidden:true},drawer:{hidden:true},quickEl:{hidden:true},
    activate(id){const t=ctx.tabs.find(x=>x.id===id);ctx.activeId=id;if(!t.pinned)ctx.currentWs=t.ws;ctx.applyWsVisibility();},
    applyWsVisibility(){for(const t of ctx.tabs)t.tab.classList.toggle('ws-hidden',!ctx.inWs(t));ctx.refreshIslands();},drawWorkspaces(){},
    sound(){},closeTab(id,batch){const i=ctx.tabs.findIndex(t=>t.id===id);if(i<0)return;const [t]=ctx.tabs.splice(i,1);t.tab.remove();stats.closes++;batch.push({id,title:t.title});vm.runInContext('if (pickedTabs.delete(closingTab)) { if (pickedTabs.size < 2) pickedTabs.clear(); showPicked(); }',Object.assign(ctx,{closingTab:t}));},
    rememberClosed(batch){ctx.closed=batch;},newTab(){stats.loads++;},applyAudio(){stats.audio++;},reloadView(){stats.loads++;},sleepTab(){stats.loads++;},
    setTimeout,clearTimeout,performance,console,
  };
  vm.createContext(ctx);vm.runInContext(source,ctx);
  function add(id,ws=0,pinned=false){const tab=new StripNode(id),view=Object.freeze({id});views.set(id,view);const t={id,ws,pinned,tab,view,url:'https://demo.invalid/'+id,title:'صفحة '+id,playing:id%5===0,tabMuted:false};ctx.tabs.push(t);children.push(tab);return t;}
  for(let id=1;id<=n;id++)add(id);
  return {ctx,stats,views,events,children,add,run:code=>vm.runInContext(code,ctx),menu:a=>menuAction=a,resolve:a=>resolveMenu(a),
    selected:()=>Array.from(vm.runInContext('pickedList()',ctx)),
    groupCount:()=>vm.runInContext('groupLabels.size',ctx)};
}
const ids = xs=>Array.from(xs,t=>t.id);
function assertViews(f) { for(const t of f.ctx.tabs){assert.equal(t.view,f.views.get(t.id));assert.equal(t.title,'صفحة '+t.id);}assert.equal(f.stats.loads,0); }
function group(f,id=1){return {id,name:'مجموعة '+id,color:3,folded:false};}
function byId(f,id){return f.ctx.tabs.find(x=>x.id===id);}
function range(f){f.ctx.pickTab(byId(f,50),true,byId(f,1));assert.equal(f.selected().length,50);}

test('200 tabs: keyboard range excludes hidden workspace and fold; names and guests retained',()=>{
  const f=fixture();f.ctx.tabs[15].ws=2;f.ctx.applyWsVisibility();const g=group(f);f.ctx.moveToGroup(byId(f,17),g);g.folded=true;f.ctx.refreshGroups();f.ctx.pickTab(byId(f,52),true,byId(f,1));assert.equal(f.selected().length,50);assert(!ids(f.selected()).includes(16));assert(!ids(f.selected()).includes(17));assertViews(f);let cleared=false;f.events.keydown({key:'Escape',preventDefault(){cleared=true;}});assert(cleared);assert.equal(f.selected().length,0);
});
test('moving 50 selected tabs into a group refreshes once, keeps order, and never touches guest objects',async()=>{
  const f=fixture();const g=group(f);f.ctx.moveToGroup(byId(f,150),g);range(f);f.menu('group-1');const before=f.stats.refresh;await f.ctx.pickedMenu(byId(f,1));assert.equal(f.stats.refresh-before,1);
  assert.deepEqual(ids(f.ctx.tabs.filter(t=>t.group===g)),[150,...Array.from({length:50},(_,i)=>i+1)]);assertViews(f);
});
test('dragging 50 selected loose tabs keeps order and performs one batch refresh',()=>{
  const f=fixture();range(f);const order=f.selected();const pivot=byId(f,25);f.ctx.placeTab(pivot,byId(f,100),false);const before=f.stats.refresh;f.ctx.bringPicked(pivot,order);assert.equal(f.stats.refresh-before,1);const position=f.ctx.tabs.findIndex(t=>t.id===1);assert.deepEqual(ids(f.ctx.tabs.slice(position,position+50)),Array.from({length:50},(_,i)=>i+1));assertViews(f);
});
test('dragging stale source or removed middle member never resurrects it or splits remaining selection',()=>{
  const f=fixture();range(f);const order=f.selected(),pivot=byId(f,25),removed=byId(f,30);removed.tab.remove();f.ctx.tabs.splice(f.ctx.tabs.indexOf(removed),1);f.ctx.placeTab(pivot,byId(f,100),false);f.ctx.bringPicked(pivot,order);const position=f.ctx.tabs.findIndex(t=>t.id===1);assert.deepEqual(ids(f.ctx.tabs.slice(position,position+49)),Array.from({length:50},(_,i)=>i+1).filter(id=>id!==30));const previous=ids(f.ctx.tabs);pivot.tab.remove();f.ctx.tabs.splice(f.ctx.tabs.indexOf(pivot),1);f.ctx.bringPicked(pivot,order);assert.deepEqual(ids(f.ctx.tabs),previous.filter(id=>id!==25));assertViews(f);
});
test('pinned selection cannot be mixed into loose group; pinned drag saves once',()=>{
  const f=fixture();for(let i=0;i<50;i++)f.ctx.tabs[i].pinned=true;const g=group(f);f.ctx.moveToGroup(byId(f,150),g);const before=ids(f.ctx.tabs);f.ctx.moveToGroup(byId(f,1),g);assert(!byId(f,1).group);assert.deepEqual(ids(f.ctx.tabs),before);f.ctx.bringPicked(byId(f,20),f.ctx.tabs.slice(0,50));assert.equal(f.stats.pinSaves,1);assertViews(f);
});
test('workspace move validates existence and stale menu selection',async()=>{
  const f=fixture();range(f);f.menu('defer');let pending=f.ctx.pickedMenu(byId(f,1));f.ctx.clearPicked();f.resolve('ws-2');await pending;assert.equal(f.ctx.tabs.filter(t=>t.ws===2).length,0);range(f);f.menu('defer');pending=f.ctx.pickedMenu(byId(f,1));f.ctx.workspaces=[];f.resolve('ws-2');await pending;assert.equal(f.ctx.tabs.filter(t=>t.ws===2).length,0);assertViews(f);
});
test('move 50 tabs to real workspace, active follows, guest state unchanged',async()=>{
  const f=fixture();range(f);f.menu('ws-2');const before=f.stats.refresh;await f.ctx.pickedMenu(byId(f,1));assert.equal(f.ctx.tabs.filter(t=>t.ws===2).length,50);assert.equal(f.ctx.currentWs,2);assert.equal(f.ctx.activeId,1);assert.equal(f.stats.refresh-before,2);assert.equal(f.selected().length,0);assertViews(f);
});
test('batch close 50 refreshes selection once and picks survivor first',()=>{
  const f=fixture();range(f);const list=f.selected();const before=f.stats.selection;f.ctx.closePicked(list);assert.equal(f.ctx.tabs.length,150);assert.equal(f.stats.closes,50);assert.equal(f.ctx.activeId,51);assert.equal(f.ctx.closed.length,50);assert.equal(f.stats.selection-before,50);assertViews(f);
});
test('fold and remove a single remaining group with RTL-style Arabic label',()=>{
  const f=fixture();const g=group(f);f.ctx.moveToGroup(byId(f,7),g);f.ctx.moveToGroup(byId(f,8),g);const label=f.run('groupLabels.values().next().value');assert.equal(label.dir,'auto');label.onclick();assert.equal(label.textContent,'مجموعة 1 (2)');f.ctx.moveToGroup(byId(f,8),null);assert.equal(f.groupCount(),1);f.ctx.moveToGroup(byId(f,7),null);assert.equal(f.groupCount(),0);assertViews(f);
});
test('side rail and RTL drop ordering; reject cross-workspace and hidden targets',()=>{
  const f=fixture();const a=byId(f,5),b=byId(f,6);f.ctx.tabRail=()=>true;let rect=b.tab.getBoundingClientRect();let result=f.ctx.groupDrop(a,rect.left+3,rect.top+2);assert(result.before);f.ctx.tabRail=()=>false;f.ctx.getComputedStyle=()=>({direction:'rtl'});result=f.ctx.groupDrop(a,rect.left+3,rect.top+2);assert.equal(result.before,false);b.ws=2;const previous=ids(f.ctx.tabs);f.ctx.placeTab(a,b,false);assert.deepEqual(ids(f.ctx.tabs),previous);assertViews(f);
});
test('50 selected audio flags change once; unselected audio unchanged',async()=>{
  const f=fixture();range(f);f.menu('mute');await f.ctx.pickedMenu(byId(f,1));assert.equal(f.ctx.tabs.filter(t=>t.tabMuted).length,50);assert.equal(f.stats.audio,1);assertViews(f);
});
// Optional deterministic operation counters and indicative timings; not native rendering timings.
if(process.env.MANY_TABS_BENCH==='1') test('local fixture benchmark',async t=>{
  const out=[];for(let i=0;i<7;i++){const f=fixture();const g=group(f);f.ctx.moveToGroup(byId(f,150),g);const s=performance.now();range(f);const selected=performance.now();f.menu('group-1');let before=f.stats.refresh;await f.ctx.pickedMenu(byId(f,1));const grouped=performance.now();const groupingRefresh=f.stats.refresh-before;const order=f.selected();f.ctx.placeTab(byId(f,25),byId(f,100),false);before=f.stats.refresh;f.ctx.bringPicked(byId(f,25),order);const dragged=performance.now();const draggingRefresh=f.stats.refresh-before;f.menu('ws-2');before=f.stats.refresh;await f.ctx.pickedMenu(byId(f,1));const moved=performance.now();out.push({select:selected-s,group:grouped-selected,drag:dragged-grouped,workspace:moved-dragged,groupingRefresh,draggingRefresh,workspaceRefresh:f.stats.refresh-before});}const median=k=>out.map(x=>x[k]).sort((a,b)=>a-b)[3];t.diagnostic(JSON.stringify(Object.fromEntries(Object.keys(out[0]).map(k=>[k,median(k)]))));
});
