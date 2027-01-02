'use strict';
// Synthetic regression only: no Chromium/Electron process, heap or timing claims.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(process.env.SULTAN_TEST_ROOT || path.join(__dirname, '..'));
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const modules = ['renderer-tabs.js', 'renderer-media.js', 'renderer-panels.js'];
const names = ['attachTabView','wakeTab','closeTab','dropAsks','safeUrl','isOwnPage','failedPage','tabUrl','inWs','audioHost','tabSilent','markSeen','applyAudio',
  'openPanel','closePanel','releaseDrawerBody','lazyPanel','lazyDrawer'];
function code() {
  if (modules.every(name => fs.existsSync(path.join(root, name)))) return modules.map(read).join('\n');
  const source = require('./source')('renderer.js');
  return names.map(name => {
    const start = source.indexOf('\nfunction ' + name + '(');
    const end = source.indexOf('\n}', start);
    assert(start >= 0 && end > start, name);
    return source.slice(start, end + 2);
  }).join('\n');
}
function fixture(count) {
  function node() {
    const values = new Set();
    return { hidden: false, children: [], events: new Map(),
      classList: { add: key => values.add(key), remove: key => values.delete(key),
        toggle(key, on) { on ? values.add(key) : values.delete(key); } },
      setAttribute() {}, querySelector: () => ({}), contains: () => false,
      addEventListener(name, fn) { this.events.set(name, fn); },
      replaceWith(next) { this.detached = true; next.detached = false; },
      remove() { this.detached = true; }, focus() {} };
  }
  const metrics = { created: 0, removed: 0, cleanup: 0, rendered: 0, listeners: 0 };
  const views = new Set(), scripts = [];
  const ctx = {
    URL, URLSearchParams, location:{href:'file:///fixture/index.html'},
    clearTimeout() {}, pickedTabs:new Set(), showPicked() {}, clearPicked() {}, restSoon() {},
    document:{activeElement:null, getElementById: name => name === 'webpanel' ? {hidden:true} : node(),
      querySelectorAll: () => [], querySelector: () => null,
      head:{append(script) {scripts.push(script);}},
      createElement(tag) {
        const n = node();
        if (tag === 'webview') {
          const id = ++metrics.created;
          n.getURL = () => n.src;
          n.getWebContentsId = () => id;
          n.setAudioMuted = value => { n.mute = value; };
          n.remove = () => { assert(views.delete(n), 'remove exactly one attached guest'); metrics.removed++; };
          const add = n.addEventListener;
          n.addEventListener = function(name,fn) {
            assert(!n.events.has(name), 'no duplicate guest listener: ' + name);
            metrics.listeners++; add.call(n,name,fn);
          };
        }
        return n;
      }},
    tabs: Array.from({length:count}, (_,i) => ({
      id:i+1, ws:0, sleeping:true, sleepUrl:'https://fixture.test/'+i,
      tab:node(), setBadge(){}, title:'Fixture '+i,
    })),
    guestPartition:'sultan-private', activeId:1, currentWs:0, splitPair:null, previewFor:null,
    viewsEl:{appendChild(v) { assert(!views.has(v)); views.add(v); }},
    mode:'real', permQueue:[], askQueue:[], window:{sultan:{permAnswer(){},tabWake(){},tabForget(){},tabClosing(){},tabForgetClosed(){},tabSleep(){}}},
    tabObserver:{unobserve(){}}, closeQuick(){}, closeWebPanel(){},
    closeSiteInfo(){}, sound(){}, announceTab(){}, scheduleTabSearchRefresh(){}, refreshIslands(){}, reportActiveTab(){},
    rememberClosed(){}, hidePreview(){}, fadeTab(){}, current(){return ctx.tabs.find(t=>t.id===ctx.activeId);},
    drawer:{hidden:true,contains:()=>false}, drawerTitle:{}, drawerBody:node(),
    panelCleanup:null, panelName:'', panelRedraw:null, el:() => node(),
    shouldMute:()=>ctx.muted, soundLevel:()=>1, SultanSounds:{silence(){}},
    muted:false, mutedSites:new Set(), panelViews:new Map(),
    updateTabAudio(){}, updateSoundHint(){}, isLocalStart:()=>false, injectCap(){}, applyVideoPref(){},
    go(view,url){view.src=url;}, toast(){}, T:v=>v, setTimeout(){},
  };
  vm.createContext(ctx);
  // Whole classic modules intentionally only declare functions. Supply stubs after
  // evaluation so unrelated production callbacks do not create extra dependencies.
  const stubs = Object.fromEntries(Object.entries(ctx).filter(([key,v]) => typeof v === 'function' && !names.includes(key)));
  vm.runInContext(code(), ctx);
  Object.assign(ctx, stubs);
  return { ctx,metrics,views,scripts };
}
for (const count of [1,10,30]) test(`${count} restored tabs: 50 drawer cycles retain guest identity and mute state`, () => {
  const { ctx:c, metrics:m, views } = fixture(count);
  c.wakeTab(c.tabs[0]);
  const active = c.tabs[0].view;
  active.events.get('dom-ready')();
  assert.equal(views.size,1);
  assert.equal(m.created,1);
  assert.equal(active.mute,false);
  const listeners = m.listeners;
  for (let i=0;i<50;i++) {
    c.openPanel('history','History',body=>{
      assert.notEqual(body.detached,true);
      c.panelCleanup=()=>{m.cleanup++;};
      m.rendered++;
    });
    const body=c.drawerBody;
    c.closePanel();
    assert.equal(body.detached,true);
    assert.notEqual(c.drawerBody,body);
    assert.equal(c.panelCleanup,null);
    assert.equal(c.panelRedraw,null);
    assert.equal(c.drawer.hidden,true);
    c.muted=i%2===0;
    c.applyAudio();
    assert.equal(active.mute,c.muted);
    assert.equal(c.tabs[0].view,active);
    assert.equal(views.size,1);
    assert.equal(m.created,1);
    assert.equal(m.listeners,listeners);
  }
  assert.equal(m.cleanup,50);
  assert.equal(m.rendered,50);
  assert.equal(c.tabs.filter(t=>!t.sleeping).length,1);
  if(count>1) {
    const next=c.tabs[1];
    c.wakeTab(next);
    next.view.events.get('dom-ready')();
    assert.equal(next.view.mute,true,'a tab nobody looked at stays quiet');
    assert.equal(views.size,2);
    c.wakeTab(next);
    assert.equal(m.created,2,'already awake: no extra guest');
    c.closeTab(next.id,[]);
    assert.equal(views.size,1);
    assert.equal(m.removed,1);
    assert.equal(c.tabs[0].view,active);
  }
});
test('late lazy drawer render is suppressed after close; later requests use only current body',()=>{
  const {ctx:c,scripts}=fixture(1);
  const drawn=[];
  const draw=c.lazyDrawer('fixture-local.js',body=>drawn.push(body));
  c.openPanel('history','History',draw);
  const old=c.drawerBody;
  assert.equal(scripts.length,1);
  c.closePanel();
  scripts[0].onload();
  assert.deepEqual(drawn,[]);
  assert.equal(old.detached,true);
  for(let i=0;i<50;i++){
    c.openPanel('history','History',draw);
    assert.equal(drawn.at(-1),c.drawerBody);
    c.closePanel();
  }
  assert.equal(scripts.length,1,'lazy implementation loaded once');
  assert.equal(drawn.length,50);
});
test('pending lazy tool cancel and repeated toggle do not open stale requests',()=>{
  const {ctx:c,scripts}=fixture(1);
  const opened=[];
  const tool=c.lazyPanel('fixture-tool.js',()=>({open(...args){opened.push(args);},close(){}}),{toggle:true});
  tool.open('stale'); tool.cancel(); scripts[0].onload();
  assert.deepEqual(opened,[]);
  tool.open('current'); assert.deepEqual(opened,[['current']]);
  const other=c.lazyPanel('fixture-toggle.js',()=>({open(...args){opened.push(args);}}),{toggle:true});
  other.open('first'); other.open('second'); scripts[1].onload();
  assert.deepEqual(opened,[['current']]);
});
