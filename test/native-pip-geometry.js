'use strict';
// Disposable test-only observer of an actual hosted Windows Chromium PiP HWND.
// Mutate only a newly visible, uniquely identified overlay of the spawned PID.
// No global input, other-process windows, physical drag or multi-monitor claims.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function probe(pid) {
  assert(process.platform==='win32' && Number.isInteger(pid) && pid>0);
  const koffi=require('koffi');
  const user=koffi.load('user32.dll');
  const setDpi=user.func('int SetProcessDpiAwarenessContext(intptr_t)');
  const threadDpi=user.func('intptr_t GetThreadDpiAwarenessContext()');
  const awareness=user.func('int GetAwarenessFromDpiAwarenessContext(intptr_t)');
  setDpi(-4); // PMv2, or verify current context already per-monitor-aware.
  assert.equal(awareness(threadDpi()),2,'test observer must use monitor-aware coordinates');
  const visitor=koffi.proto('int NativePiPFixtureVisitor(uintptr_t, intptr_t)');
  const enumerate=user.func('EnumWindows','int',[koffi.pointer(visitor),'intptr_t']);
  const owner=user.func('uint32_t GetWindowThreadProcessId(uintptr_t, void *)');
  const visible=user.func('int IsWindowVisible(uintptr_t)');
  const iconic=user.func('int IsIconic(uintptr_t)');
  const getClass=user.func('int GetClassNameW(uintptr_t, void *, int)');
  const style=user.func('int32_t GetWindowLongW(uintptr_t, int)');
  const bounds=user.func('int GetWindowRect(uintptr_t, void *)');
  const client=user.func('int GetClientRect(uintptr_t, void *)');
  const dpi=user.func('uint32_t GetDpiForWindow(uintptr_t)');
  const monitor=user.func('uintptr_t MonitorFromWindow(uintptr_t, uint32_t)');
  const info=user.func('int GetMonitorInfoW(uintptr_t, void *)');
  const position=user.func('int SetWindowPos(uintptr_t, uintptr_t, int, int, int, int, uint32_t)');
  function eligible(h){
    const process=Buffer.alloc(4);
    if(!owner(h,process)||process.readUInt32LE()!==pid||!visible(h)||iconic(h)||!(style(h,-20)&8))return false;
    const name=Buffer.alloc(128),len=getClass(h,name,64);
    return /^Chrome_WidgetWin_\d+$/.test(name.toString('utf16le',0,len*2));
  }
  function list(){const result=[];enumerate(h=>{if(eligible(h))result.push(h);return 1},0);return result;}
  function rect(b,o=0){const x=b.readInt32LE(o),y=b.readInt32LE(o+4);return{x,y,width:b.readInt32LE(o+8)-x,height:b.readInt32LE(o+12)-y};}
  function read(h){
    if(!eligible(h))return null;
    const frame=Buffer.alloc(16),content=Buffer.alloc(16),screen=Buffer.alloc(40);screen.writeUInt32LE(40);
    const scale=dpi(h)/96;
    if(!scale||!bounds(h,frame)||!client(h,content)||!info(monitor(h,2),screen))return null;
    return {frame:rect(frame),client:rect(content),work:rect(screen,20),scale};
  }
  return {list,read,move(h,box,resize=false){
    // Re-check the app PID, visibility, topmost style and class immediately.
    assert(eligible(h),'target no longer the eligible disposable overlay');
    assert(position(h,0,box.x,box.y,box.width,box.height,resize?0x214:0x215),'SetWindowPos failed');
  }};
}
function matches(view,reported){return view&&[view.frame,view.client].some(r=>Math.abs(r.width/view.scale-reported.width)<=2&&Math.abs(r.height/view.scale-reported.height)<=2);}
async function until(fn,label,ms=5500){const end=Date.now()+ms;while(Date.now()<end){const result=await fn();if(result)return result;await sleep(80);}throw Error('timed out: '+label);}
function same(a,b){return a&&b&&Object.keys(a).every(k=>a[k]===b[k]);}
async function stable(api,h){let previous=null;return until(()=>{const v=api.read(h);const key=JSON.stringify(v);const result=v&&key===previous?v:null;previous=key;return result;},'stable native geometry');}
async function identify(api,before,reported){return until(()=>{const candidates=api.list().filter(h=>!before.has(String(h))&&matches(api.read(h),reported));return candidates.length===1?{h:candidates[0],view:api.read(candidates[0])}:null;},'unique new PiP overlay for disposable app PID');}
async function run({main,pid,lane}){
  const api=probe(pid);
  const dir=path.join(__dirname,'..','evidence','native-pip-geometry');fs.mkdirSync(dir,{recursive:true});
  const log={lane,pid,checks:[]};const save=()=>fs.writeFileSync(path.join(dir,lane+'.json'),JSON.stringify(log,null,2));
  const record=(name,value)=>{log.checks.push({name,value});save();console.log('NATIVE PIP GEOMETRY',JSON.stringify({name,value}));};
  const guest=code=>main.evaluate(code=>tabs[0].view.executeJavaScript(code,true),code);
  const pref=()=>main.evaluate(()=>{try{return JSON.parse(localStorage.getItem('sultan-pip-size'));}catch{return null;}});
  const opened=()=>guest(`(async()=>{const v=document.getElementById('v');const p=await v.requestPictureInPicture();return {active:document.pictureInPictureElement===v,width:p.width,height:p.height};})()`);
  const active=()=>guest(`document.pictureInPictureElement===document.getElementById('v')`);
  const exit=()=>guest(`(async()=>{if(document.pictureInPictureElement)await document.exitPictureInPicture();return !document.pictureInPictureElement;})()`);
  try{
    await guest(`(async()=>{const v=document.getElementById('v'),c=document.createElement('canvas');c.width=640;c.height=360;const ctx=c.getContext('2d');window.__pipFixture={c,timer:setInterval(()=>{ctx.fillStyle='#336699';ctx.fillRect(0,0,640,360)},75)};v.muted=true;v.srcObject=c.captureStream(12);await v.play()})()`);
    const before=new Set(api.list().map(String));
    const reported=await opened();assert(reported.active&&reported.width>0&&reported.height>0,'guest entered PiP');
    const {h}=await identify(api,before,reported);
    await until(async()=>{const p=await pref();return p&&p.width>0&&p.height>0;},'shipping PiP memory');
    let v=await stable(api,h);record('initial',{reported,view:v,preference:await pref()});
    const work=v.work,scale=v.scale;
    const gap=Math.max(2,Math.round(8*scale)),far=Math.round(32*scale);
    assert(work.width>=v.frame.width+far*2&&work.height>=v.frame.height+far*2,'work area too small for fixture');
    const corner=async(name,right,bottom)=>{
      assert(await active(),'guest PiP must remain active');v=api.read(h);assert(v&&same(v.work,work)&&v.scale===scale,'monitor or overlay changed');
      const x=right?work.x+work.width-v.frame.width:work.x;
      const y=bottom?work.y+work.height-v.frame.height:work.y;
      api.move(h,{...v.frame,x:x+(right?-gap:gap),y:y+(bottom?-gap:gap)});
      const displaced=api.read(h);record(name+'-displaced',displaced);
      assert(displaced&&displaced.frame.x===x+(right?-gap:gap)&&displaced.frame.y===y+(bottom?-gap:gap),'near-edge displacement must be observed before snap');
      const snapped=await until(()=>{const q=api.read(h);return q&&q.frame.x===x&&q.frame.y===y&&q.frame.width===v.frame.width&&q.frame.height===v.frame.height?q:null;},name+' production snap');
      record(name+'-snapped',snapped);
    };
    await corner('top-left',false,false);await corner('bottom-right',true,true);
    v=api.read(h);assert(v&&await active());
    const inside={...v.frame,x:work.x+far,y:work.y+far};api.move(h,inside);await sleep(850);
    const unchanged=api.read(h);assert(unchanged&&same(unchanged.frame,inside),'interior position must not snap');record('interior-not-snapped',unchanged);
    const w=unchanged.frame.width+Math.round(80*scale),height=Math.round(unchanged.frame.height*w/unchanged.frame.width);
    assert(w<work.width-far*2&&height<work.height-far*2,'resize target exceeds work area');
    api.move(h,{...inside,width:w,height},true);
    const settled=await until(async()=>{const actual=api.read(h),p=await pref();if(!actual||!p||actual.frame.width===unchanged.frame.width||actual.frame.height===unchanged.frame.height)return null;return p.width===Math.round(actual.frame.width/scale)&&p.height===Math.round(actual.frame.height/scale)?{view:actual,preference:p}:null;},'new native dimensions persisted');
    await sleep(350);record('resized-and-remembered',settled);
    assert(await exit(),'PiP exited');await until(()=>!api.read(h),'old overlay no longer visible');
    const beforeAgain=new Set(api.list().map(String));
    const reopened=await opened();assert(reopened.active);const next=await identify(api,beforeAgain,reopened);
    const restored=await until(()=>{const q=api.read(next.h);return q&&Math.round(q.frame.width/q.scale)===settled.preference.width&&Math.round(q.frame.height/q.scale)===settled.preference.height?q:null;},'reopened overlay restores measured remembered size');
    record('reopened-size-restored',{reported:reopened,view:restored,preference:await pref()});
    assert(await exit());record('exited',true);
    return log;
  }catch(e){record('failure',String(e.stack||e));throw e;}
  finally{await guest(`(async()=>{if(document.pictureInPictureElement)await document.exitPictureInPicture();const v=document.getElementById('v');v.pause();v.srcObject?.getTracks().forEach(t=>t.stop());v.srcObject=null;if(window.__pipFixture)clearInterval(window.__pipFixture.timer)})()`).catch(()=>{});}
}
module.exports={run};
