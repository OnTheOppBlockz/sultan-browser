// Run: node --test test/sidebar-acceptance.js. Actual functions, mock UI/IPC.
// This supplements test/side-panel.js; not a native webview or layout test.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../ui-sidebar.js'),'utf8');
function fixture(){
  const sites=Array.from({length:7},(_,i)=>({url:'https://site'+i+'.test/',title:'Site '+i}));
  const calls=[],writes=[],views=new Map(),unread=new Map();
  const grip={listeners:{},addEventListener(k,f){this.listeners[k]=f;}};
  const webPanel={style:{width:'420px'},get offsetWidth(){return parseInt(this.style.width);}};
  const data={URL, panelSites:sites, panelViews:views,panelUnread:unread,panelOpen:'',
    sideSetup:{hidden:true}, panelHost:u=>new URL(u).hostname,
    savePanelSites(){writes.push(data.panelSites.map(p=>p.url));},drawPanelButtons(){calls.push('draw');},
    drawSideSetup(){calls.push('setup');},toggleWebPanel:u=>calls.push(['toggle',u]),
    closeWebPanel(){calls.push('close');data.panelOpen='';},
    toast:t=>calls.push(['toast',t]),settings:{sidebarPosition:'left'},webPanel,
    document:{getElementById:id=>id==='wp-resize'?grip:{clientWidth:800}},
    applyPanelPin:()=>calls.push('pin'),saveSetting:x=>calls.push(x)};
  const begin=source.indexOf('function addPanelSite('),end=source.indexOf('function toggleWebPanel(',begin);
  assert(begin>=0&&end>begin);
  vm.runInNewContext(source.slice(begin,end),data);
  const a=source.indexOf('(() => {',source.indexOf('// drag the panel')),b=source.indexOf('// Shield:',a);
  assert(a>=0&&b>a);vm.runInNewContext(source.slice(a,b),data);
  const key=k=>grip.listeners.keydown({key:k,preventDefault(){}});
  return {data,calls,writes,sites,views,grip,key,webPanel};
}
test('sidebar accepts the eighth site, refuses a ninth and reuses an existing exact URL',()=>{
  const f=fixture();
  assert.equal(f.data.addPanelSite('site7.test','Eight'),true);
  assert.equal(f.data.panelSites.length,8);assert.equal(f.writes.length,1);
  assert.equal(f.data.addPanelSite('site8.test','Nine'),false);
  assert.equal(f.data.panelSites.length,8);assert.equal(f.writes.length,1);
  assert.equal(f.data.addPanelSite('https://site0.test/','Duplicate'),true);
  assert.equal(f.writes.length,1);assert.deepEqual(f.calls.at(-1),['toggle','https://site0.test/']);
});
test('removing the open site removes only its view, closes its panel and saves surviving sites',()=>{
  const f=fixture(),a=f.sites[0].url,b=f.sites[1].url;let removed=0;
  f.views.set(a,{remove(){removed++;}});f.views.set(b,{remove(){assert.fail('wrong site removed');}});
  f.data.panelOpen=a;f.data.removePanelSite(a);
  assert.equal(removed,1);assert.equal(f.views.has(a),false);assert.equal(f.views.has(b),true);
  assert.equal(f.data.panelOpen,'');assert.equal(f.data.panelSites.length,6);
  assert.deepEqual(f.calls.slice(0,2),['close','draw']);assert.equal(f.writes.length,1);
  assert(!f.writes[0].includes(a));assert(f.writes[0].includes(b));
});
test('keyboard resizing follows the physical sidebar edge and clamps to stage width',()=>{
  const f=fixture();
  f.key('ArrowRight');assert.equal(f.webPanel.style.width,'440px');
  f.key('ArrowLeft');assert.equal(f.webPanel.style.width,'420px');
  f.data.settings.sidebarPosition='right';
  f.key('ArrowLeft');assert.equal(f.webPanel.style.width,'440px');
  f.key('ArrowRight');assert.equal(f.webPanel.style.width,'420px');
  f.webPanel.style.width='675px';f.key('ArrowLeft');assert.equal(f.webPanel.style.width,'680px');
  f.webPanel.style.width='325px';f.key('ArrowRight');assert.equal(f.webPanel.style.width,'320px');
  assert.equal(f.calls.at(-1).panelWidth,320);
});
