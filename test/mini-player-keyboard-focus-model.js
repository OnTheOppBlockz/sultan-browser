// Independent P1/08 + P7 keyboard-focus audit. Real source section in a
// synthetic focus model, not Chromium or Electron. Nonzero on focus escape.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const text=fs.readFileSync(path.join(__dirname,'../renderer.js'),'utf8');
const start=text.indexOf('/* ---------- background media sources ---------- */');
const end=text.indexOf('/* ---------- the Sultan menu',start);
assert(start>=0&&end>start,'Expected pre-refactor media section; do not silently test the wrong source');
const source=text.slice(start,end);
function fixture(){
  let active;
  const body={id:'document'};
  active=body;
  function node(id,parent=null){
    return {id,parent,_hidden:false,_disabled:false,title:'',classList:{toggle(){}},attrs:{},listeners:{},
      get hidden(){return this._hidden;},set hidden(v){this._hidden=!!v;if(v&&(active===this||this===mini&&active?.parent===mini))active=body;},
      get disabled(){return this._disabled;},set disabled(v){this._disabled=!!v;if(v&&active===this)active=body;},
      setAttribute(k,v){this.attrs[k]=String(v);},addEventListener(k,fn){this.listeners[k]=fn;},
      focus(){if(!this.disabled&&!this.hidden&&!this.parent?.hidden)active=this;},
      after(n){this.nextSibling=n;}};
  }
  const mini=node('miniplayer'),play=node('mp-play',mini),title=node('mp-title',mini),address=node('url'),span={textContent:''};
  mini.hidden=true;
  const nodes={'miniplayer':mini,'mp-play':play,'mp-title':title,'url':address};
  const calls=[],replies=[],toasts=[];
  const views=[1,2].map(n=>({isConnected:true,live:true,getURL:()=> 'https://fixture.test/'+n,
    isCurrentlyAudible(){return this.live;},isAudioMuted:()=>false,executeJavaScript:()=>new Promise(resolve=>{calls.push(n);replies.push(resolve);})}));
  const tabs=views.map((view,i)=>({id:i+1,title:'Track '+(i+1),view,playing:true,tabMuted:false,sleeping:false}));
  const globals={document:{get activeElement(){return active;},getElementById:id=>nodes[id],querySelector:()=>span},el:(_tag,opts)=>Object.assign(node(opts.id,mini),opts),
    T:s=>s,shouldMute:()=>false,mutedSites:new Set(),audioHost:()=> 'fixture.test',panelViews:new Map(),panelOpen:null,panelHost:()=>'',tabs,activeId:0,bossOn:false,
    setInterval(){},updateTabAudio(){},toast:t=>toasts.push(t),sound(){},openWebPanel(){},activate(){},urlEl:address};
  const api=vm.runInNewContext(source+'\n({scanMini,miniNext,miniPlay,miniEl,get src(){return miniSrc;}})',globals);
  api.scanMini();
  return {api,play,title,address,tabs,views,reply:replies,calls,toasts,
    scan:api.scanMini,focus:()=>active.id,inMini:()=>active.parent===mini,mini};
}
async function run(){
  const results=[],record=(f,phase,pass)=>results.push({phase,pass,focus:f.focus(),hidden:f.mini.hidden,disabled:f.play.disabled});
  const f=fixture();
  f.play.focus();
  const response=f.play.listeners.click();
  record(f,'pending keyboard Play/Pause retains usable focus',f.inMini());
  assert.deepEqual(f.calls,[1]);
  f.views[0].live=false;f.reply.shift()('paused');await response;
  record(f,'settled Play/Pause retains usable focus',f.inMini());
  assert.equal(f.play.title,'Play');
  const g=fixture();g.api.miniNext.focus();g.tabs[1].tabMuted=true;g.scan();
  record(g,'Next disappears while one source remains',g.focus()==='mp-play');
  g.play.focus();g.tabs[0].tabMuted=true;g.scan();
  record(g,'final source disappearance moves focus to a safe visible control',g.focus()!=='document'&&!g.inMini());
  const h=fixture();h.play.focus();const p=h.play.listeners.click();h.address.focus();
  h.views[0].live=false;h.reply.shift()('paused');await p;
  record(h,'late media result does not steal focus from address bar',h.focus()==='url');
  console.log(JSON.stringify({kind:'synthetic DOM model (not Chromium)',results},null,2));
  if(results.some(r=>!r.pass))process.exitCode=1;
}
run().catch(e=>{console.error(e);process.exitCode=1;});
