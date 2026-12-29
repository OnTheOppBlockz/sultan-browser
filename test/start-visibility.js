// node test/start-visibility.js [repository root] [--measure]
// Deterministic clock and canvas-controller simulation; reports live RGBA
// backing-store capacity implied by dimensions, not GPU/process memory.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const root = process.argv[2] || path.join(__dirname, '..');
const text = fs.readFileSync(path.join(root, 'start.js'), 'utf8').replace(/\r\n/g, '\n');
const fragment = text.slice(text.indexOf('/* ---------------- clock ---------------- */'), text.indexOf('/* GX search effect'));
function page() {
  let now = 0, id = 0, ticks = 0, drawCalls = 0;
  const timers = new Map(), frames = new Map(), events = {}, docEvents = {};
  const grad = {addColorStop(){}};
  const painter = () => new Proxy({}, {get:(_, key) => key.startsWith('create') ? ()=>grad : ()=>{drawCalls++;}, set:()=>true});
  const makeCanvas = () => ({width:300,height:150,getContext:painter});
  const canvas = makeCanvas(), date = {}, clock = {set textContent(v){ticks++; this.value=v;}};
  const doc = {hidden:false,documentElement:{lang:'en-US',dataset:{},toggleAttribute(){},classList:{toggle(){}}},body:{classList:{toggle(){}}},
    querySelector:()=>({addEventListener(){}}),getElementById:n=>n==='clock'?clock:n==='date'?date:canvas,
    createElement:()=>makeCanvas(),addEventListener:(name, fn)=>docEvents[name]=fn};
  const win = {innerWidth:800,innerHeight:600,devicePixelRatio:1.5,matchMedia:()=>({matches:false,addEventListener(){}}),
    addEventListener:(name,fn)=>events[name]=fn};
  const schedule = (fn, delay, repeat) => {const token=++id; timers.set(token,{fn,at:now+delay,delay,repeat}); return token;};
  class Clock extends Date { constructor(...params){super(...(params.length?params:[now]));} static now(){return now;} }
  const context = vm.createContext({dialMotion:new Set(),window:win, document:doc, Date:Clock, Intl, data:{c:true,motion:'full'},
    wallpaper:'grid',lastWallpaper:'grid',cssCache:{'--accent':'#8822ff','--accent-2':'#aa77ff'},isRecord:x=>!!x,
    applyAccent:()=>false,applyLook:x=>x.w,performance:{now:()=>now},getComputedStyle:()=>({getPropertyValue:()=> '#8822ff'}),
    setTimeout:(f,n)=>schedule(f,n,false),clearTimeout:t=>timers.delete(t),setInterval:(f,n)=>schedule(f,n,true),clearInterval:t=>timers.delete(t),
    requestAnimationFrame:f=>{const token=++id;frames.set(token,f);return token;},cancelAnimationFrame:t=>frames.delete(t)});
  vm.runInContext(fragment,context);
  function advance(end) {
    for (;;) {
      const due=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
      if (!due) break;
      const [token,t]=due; now=t.at;
      if(t.repeat)t.at+=t.delay; else timers.delete(token);
      t.fn();
    }
    now=end;
  }
  return {advance, hide(){doc.hidden=true;docEvents.visibilitychange();}, show(){doc.hidden=false;docEvents.visibilitychange();},
    event(n,detail){events[n]({detail});}, resize(w,h){win.innerWidth=w;win.innerHeight=h;events.resize();},
    snapshot(){return {ticks,drawCalls,timers:timers.size,frames:frames.size,bytes:vm.runInContext('4 * (canvas.width * canvas.height + (cache ? cache.width * cache.height : 0))',context)};}};
}
const pages=Array.from({length:30},page);
const initial=pages.map(p=>p.snapshot());
for(const p of pages.slice(1))p.hide();
const hidden=pages.map(p=>p.snapshot());
for(const p of pages)p.advance(300000);
const after=pages.map(p=>p.snapshot());
const sum = (arr,key)=>arr.reduce((s,p)=>s+p[key],0);
const hiddenOnly=arr=>arr.slice(1);
console.log(JSON.stringify({pages:30,active:1,virtualMinutes:5,initialBytes:sum(initial,'bytes'),
  hiddenBytes:sum(hiddenOnly(hidden),'bytes'),visibleBytes:hidden[0].bytes,
  visibleClockUpdates:after[0].ticks-hidden[0].ticks,hiddenClockUpdates:sum(hiddenOnly(after),'ticks')-sum(hiddenOnly(hidden),'ticks'),
  hiddenTimers:sum(hiddenOnly(hidden),'timers'),hiddenFrames:sum(hiddenOnly(hidden),'frames')}));
if(process.argv.includes('--measure'))process.exit(0);
assert.equal(sum(hiddenOnly(after),'bytes'),0,'hidden backing stores released');
assert.equal(after[0].ticks-hidden[0].ticks,5,'one tick per minute');
assert.equal(sum(hiddenOnly(after),'ticks')-sum(hiddenOnly(hidden),'ticks'),0);
assert.equal(sum(hiddenOnly(after),'timers')+sum(hiddenOnly(after),'frames'),0);
assert.equal(sum(hiddenOnly(after),'drawCalls')-sum(hiddenOnly(hidden),'drawCalls'),0);
const p=pages[1];p.resize(900,600);assert.equal(p.snapshot().bytes,0,'hidden resize does not allocate');
p.show();assert.ok(p.snapshot().bytes>0,'show recreates buffers synchronously');assert.equal(p.snapshot().timers,1);assert.equal(p.snapshot().frames,1);
p.event('sultan-start-visibility',false);assert.equal(p.snapshot().bytes,0);
p.event('sultan-start-visibility',true);assert.ok(p.snapshot().bytes>0);
p.event('pagehide');assert.equal(p.snapshot().bytes,0);assert.equal(p.snapshot().timers,0);
p.event('pageshow');assert.ok(p.snapshot().bytes>0);assert.equal(p.snapshot().timers,1);
p.event('sultan-window-focus',false);assert.ok(p.snapshot().bytes>0,'unfocused but displayed retains static picture');assert.equal(p.snapshot().timers+p.snapshot().frames,0);
p.event('sultan-window-focus',true);assert.ok(p.snapshot().bytes>0);
for (const w of ['particles','rain','aurora','none']) {
  p.event('sultan-appearance',{w,c:true,motion:'off'});
  assert.ok(p.snapshot().bytes>0, w+' is drawn');
  p.hide();assert.equal(p.snapshot().bytes,0,w+' release');
  p.show();assert.ok(p.snapshot().bytes>0,w+' wake');
  assert.equal(p.snapshot().frames,0,w+' reduced motion');
}
p.hide();p.advance(330000);p.show();const beforeBoundary=p.snapshot().ticks;
p.advance(359999);assert.equal(p.snapshot().ticks,beforeBoundary,'no early tick after mid-minute resume');
p.advance(360000);assert.equal(p.snapshot().ticks,beforeBoundary+1,'next minute boundary');
console.log('PASS hidden, minute cadence, resize, synchronous wake, host cover, pagehide and focus cycle');
