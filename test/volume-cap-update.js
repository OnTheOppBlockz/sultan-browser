'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const source=fs.readFileSync(process.env.SULTAN_RENDERER||path.join(__dirname,'../renderer.js'),'utf8');
const start=source.indexOf('const capScript = (percent) =>');const end=source.indexOf("document.getElementById('btn-mute')",start);
assert(start>=0&&end>start,'production cap script exists');
const build=vm.runInNewContext(source.slice(start,end)+'\ncapScript');
function fixture(){
  const listeners=new Map(),media=[];let mutation,observers=0;
  function element(value){const events=new Map();const m={volume:value,addEventListener(n,f){events.set(n,f)},emit(n){events.get(n)?.()}};listeners.set(m,events);media.push(m);return m;}
  const ctx=vm.createContext({window:{},document:{documentElement:{},querySelectorAll:()=>media},MutationObserver:class{constructor(fn){mutation=fn;observers++}observe(){}}});
  return {element,cap:percent=>vm.runInContext(build(percent),ctx),mutate:()=>mutation(),observers:()=>observers,listeners};
}
test('initial cap and later volume/play events clamp existing audio/video',()=>{const f=fixture(),v=f.element(.95),a=f.element(.7);f.cap(65);assert.equal(v.volume,.65);assert.equal(a.volume,.65);v.volume=.9;v.emit('volumechange');assert.equal(v.volume,.65);a.volume=.9;a.emit('play');assert.equal(a.volume,.65);});
test('lowering cap immediately clamps all already-hooked media without media events',()=>{const f=fixture(),v=f.element(.95),a=f.element(.5),quiet=f.element(.1);f.cap(65);f.cap(25);assert.deepEqual([v.volume,a.volume,quiet.volume],[.25,.25,.1]);assert.equal(f.observers(),1);assert.equal(f.listeners.get(v).size,2);});
test('raising cap does not raise current volume and added media are clamped',()=>{const f=fixture(),v=f.element(.9);f.cap(25);f.cap(80);assert.equal(v.volume,.25);const a=f.element(.95);f.mutate();assert.equal(a.volume,.8);assert.equal(f.observers(),1);});
