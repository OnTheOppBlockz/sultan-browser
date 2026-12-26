// node --test test/sound-lifecycle.js. Fake audio clock/device; no actual audio output.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(process.env.SOUNDS_SOURCE||path.join(__dirname,'../sounds.js'),'utf8');
function page() {
  let time=0,mode='running',fail=false,attempts=0,resumes=0;
  const contexts=[],voices=[];
  const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}});
  class AudioContext {
    constructor(){attempts++;if(fail)throw Error('No device');this.state=mode;this.currentTime=1;this.destination={};contexts.push(this);}
    addEventListener(name,fn){this[name]=fn;}
    setState(state){this.state=state;this.statechange?.();}
    createGain(){return {gain:param(),connect:node=>node,disconnect(){}};}
    createOscillator(){let v={frequency:param(),connect:node=>node,disconnect(){v.disconnected=true;},start(){voices.push(v);},stop(){v.stops=(v.stops||0)+1;}};return v;}
    resume(){resumes++; return new Promise((resolve,reject)=>{this.resolve=()=>{this.setState('running');resolve();};this.reject=reject;});}
    close(){this.setState('closed');return Promise.resolve();}
  }
  const window={};
  vm.runInNewContext(source,{window,AudioContext,location:{pathname:'/index.html'},performance:{now:()=>time}});
  return {api:window.SultanSounds,voices,contexts,advance:n=>{time+=n;},mode:s=>{mode=s;},fail:v=>{fail=v;},attempts:()=>attempts,resumes:()=>resumes};
}
test('zero volume does not create audio; rapid repeats are bounded',()=>{
  const p=page();p.api.play('newTab',0);assert.equal(p.attempts(),0);
  for(let i=0;i<100;i++){p.advance(60);p.api.play('newTab',35);}
  assert(p.voices.length<=12);const before=p.voices.length;
  for(const v of p.voices) v.onended?.();
  p.advance(60);p.api.play('newTab',35);assert.equal(p.voices.length,before+2);
});
test('muting stops active sounds and cannot revive them on a new cue',()=>{
  const p=page();p.api.play('newTab',35);const old=[...p.voices];
  p.api.silence();assert(old.every(v=>v.disconnected && v.stops>=2));
  p.advance(100);p.api.play('click',35);assert.equal(p.voices.length,3);
  assert(old.every(v=>v.disconnected));
});
test('unavailable device does not queue a burst; late resume and mute discard old cue',async()=>{
  const p=page();p.mode('suspended');p.api.play('newTab',35);
  for(let i=0;i<20;i++){p.advance(60);p.api.play('click',35);}
  assert.equal(p.voices.length,0);assert.equal(p.resumes(),1);
  p.contexts[0].resolve();await Promise.resolve();assert.equal(p.voices.length,0);
  p.api.play('error',35);assert.equal(p.voices.length,2);
  p.contexts[0].setState('suspended');p.advance(700);p.api.play('error',35);p.api.silence();
  p.contexts[0].resolve();await Promise.resolve();assert.equal(p.voices.length,2);
});
test('missing then available device; unplug/reopen recovers without stale oscillators',()=>{
  const p=page();p.fail(true);assert.doesNotThrow(()=>p.api.play('click',35));assert.equal(p.voices.length,0);
  p.fail(false);p.advance(80);p.api.play('click',35);assert.equal(p.voices.length,1);
  p.contexts[0].setState('closed');assert.equal(p.voices[0].disconnected,true);
  p.advance(80);p.api.play('click',35);assert.equal(p.contexts.length,2);assert.equal(p.voices.length,2);
});
