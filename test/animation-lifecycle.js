// node --test test/animation-lifecycle.js. Exercise real lifecycle handlers with fake time/DOM.
const assert = require('node:assert/strict'), { test } = require('node:test');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = name => fs.readFileSync(process.env.BASE_FIXTURES ? '/tmp/astra-' + name.replace('.js','-base.js') : path.join(__dirname, '..', name), 'utf8');
test('Glow cancels pending frame, idle timer and effects when calmed or hidden', () => {
  const timers = new Map(), frames = new Map(); let id = 0;
  const classes = () => { const s = new Set(); return { add: x=>s.add(x), remove: x=>s.delete(x), contains:x=>s.has(x) }; };
  const make = () => ({ style: {}, classList: classes(), setAttribute(){}, append(){}, remove(){}, querySelectorAll:()=>[] });
  const spot=make(),tail=make(),aura=make(); aura.querySelector=x=>x==='.spot'?spot:tail;
  const root={dataset:{motion:'full',look:'trace'},classList:classes()};
  const listeners={},doc={hidden:false,documentElement:root,body:{...make(),prepend(){}},createElement:tag=>tag==='div'?aura:make(),querySelector:()=>null,getElementById:()=>null,addEventListener:(n,f)=>listeners[n]=f};
  const ctx={document:doc,window:{},matchMedia:()=>({matches:false,addEventListener(){}}),MutationObserver:class {observe(){}},
    setTimeout:f=>{timers.set(++id,f);return id;},clearTimeout:i=>timers.delete(i),requestAnimationFrame:f=>{frames.set(++id,f);return id;},cancelAnimationFrame:i=>frames.delete(i),addEventListener:(n,f)=>listeners[n]=f,innerWidth:1000};
  vm.runInNewContext(read('glow.js'),ctx);
  const glow=ctx.window.SultanGlow;
  glow.aim({x:10,y:15}); glow.sweep();
  assert.equal(frames.size,1); assert(timers.size>=2);
  glow.calm(); assert.equal(frames.size,0); assert.equal(timers.size,0);
  glow.aim({x:100,y:100}); assert.equal(frames.size,1); // the mouse wakes it, also over a window that is not in front
  glow.calm();
  glow.wake(); glow.aim({x:30,y:20}); assert.equal(frames.size,1);
  doc.hidden=true; listeners.visibilitychange(); assert.equal(frames.size,0); assert.equal(timers.size,0);
  doc.hidden=false; listeners.visibilitychange(); assert.equal(timers.size,1);
  listeners.pagehide(); assert.equal(timers.size,0);
});
test('Start clock runs only while visible and enabled, then resumes once', () => {
  const source=read('start.js'), timers=new Set();let id=0,ticks=0,visible=true;
  const ctx={data:{c:true},pageVisible:()=>visible,tick:()=>ticks++,setInterval:()=>{timers.add(++id);return id;},clearInterval:i=>timers.delete(i)};
  const code=source.split('function tick()')[1].split('/* ---------------- living wallpapers ---------------- */')[0];
  const lifecycle=code.slice(code.indexOf('let clockTimer')>=0?code.indexOf('let clockTimer'):code.indexOf('tick();\nsetInterval'));
  vm.createContext(ctx);vm.runInContext(lifecycle,ctx);
  assert.match(lifecycle,/function syncClock/);
  const sync=()=>vm.runInContext('syncClock()',ctx);
  sync();sync();assert.equal(timers.size,1);assert.equal(ticks,1);
  visible=false;sync();assert.equal(timers.size,0);
  visible=true;sync();assert.equal(timers.size,1);assert.equal(ticks,2);
  ctx.data.c=false;sync();assert.equal(timers.size,0);
});
test('Sword lifecycle cancels queued drawing and closes audio immediately on hide', () => {
  const source=read('swords.js'); const start=source.indexOf('  let ended = false'), end=source.indexOf('  draw(0);',start);
  let removed=0,closed=0; const frames=new Set([42]), timers=new Set([12,13]);
  const ctx={document:{hidden:false,addEventListener(){},removeEventListener(){}},addEventListener(){},removeEventListener(){},
    canvas:{remove:()=>removed++},audio:{close:()=>{closed++;return Promise.resolve();}},cancelAnimationFrame:i=>frames.delete(i),clearTimeout:i=>timers.delete(i),
    performance:{now:()=>2000},HIT:600,END:1850,requestAnimationFrame(){},draw(){},setTimeout:()=>99};
  vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
  assert.match(source.slice(start,end),/function onVisibility/);
  vm.runInContext('pendingFrame=42; resumeTimer=12; audioTimer=13; begun=1000; document.hidden=true; onVisibility()',ctx);
  assert.equal(removed,1);assert.equal(closed,1);assert.equal(frames.size,0);assert.equal(timers.size,0);
  vm.runInContext('onVisibility()',ctx);assert.equal(closed,1);
});
test('Shell keeps local start motion stopped while the boss cover is on', () => {
  const source=read('ui-look.js'), start=source.indexOf('function syncStartMotion()'), end=source.indexOf('window.sultan.onWinFocus',start);
  assert(start>=0);
  const scripts=[],calls=[];
  const ctx={focusLost:false,bossOn:true,SultanGlow:{wake:()=>calls.push('wake'),calm:()=>calls.push('calm')},tabs:[{view:{executeJavaScript:script=>{scripts.push(script);return Promise.resolve();}}}],safeUrl:()=> 'file:///start.html#test'};
  vm.createContext(ctx);vm.runInContext(source.slice(start,end)+'\nsyncStartMotion()',ctx);
  assert.equal(calls[0],'calm');assert.match(scripts[0],/detail: false/);
  ctx.bossOn=false;vm.runInContext('syncStartMotion()',ctx);assert.equal(calls[1],'wake');assert.match(scripts[1],/detail: true/);
});
