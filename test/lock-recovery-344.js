'use strict';
// Renderer state/bridge model only, no actual credentials or disk files.
// node test/lock-recovery-344.js [source root]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'lock.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'lock.html'), 'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
const settle = () => new Promise(resolve => setImmediate(resolve));
const configured = {hasPassword:true, recovery:true, remaining:4, panicKey:'Ctrl+Shift+X'};
function fixture(bridge={}) {
  const handlers = {}, fields = {}, queue = new Map(), calls = {state:0, verify:0, setup:0, recover:0, close:0};
  let timerId = 0, closed = false;
  function element(id) {
    const listeners = {};
    return { id, textContent:'', value:'', type:'password', hidden:false, disabled:false, readOnly:false, dataset:{},
      classList:{toggle(){},remove(){}}, addEventListener(name,fn){listeners[name]=fn;}, focus(){}, select(){},
      querySelector(){return eye;}, setAttribute(){}, replaceChildren(...v){this.textContent=v.join(' ');}, before(){},
      click(){if(!this.disabled)return listeners.click?.({preventDefault(){}});} };
  }
  const eye = element('eye');
  for(const id of ids)fields[id] = element(id);
  for(const f of ['pw','pw2','rpw','rpw2','rkey']) if(fields[f]) fields[f].parentElement=element(f+'-wrapper');
  if(fields['load-actions']) fields['load-actions'].hidden = true;
  const document = {documentElement:element('html'),body:element('body'),
    getElementById(id){return fields[id] || null;},createElement(){return element('new');},addEventListener(){},querySelector(){return element('query');}};
  const invoke = (kind, fallback, ...args) => {calls[kind]++; return (bridge[kind] || fallback)(...args);};
  const window = {addEventListener(){},close(){closed=true;calls.close++;},sultan:{
    authState:()=>invoke('state',()=>Promise.resolve(configured)),
    verifyPassword:(...a)=>invoke('verify',()=>Promise.resolve({ok:false,error:'Wrong password.',remaining:3}),...a),
    setupPassword:(...a)=>invoke('setup',()=>Promise.resolve({ok:true}),...a),
    recoverPassword:(...a)=>invoke('recover',()=>Promise.resolve({ok:true}),...a)}};
  const context = vm.createContext({document,window,localStorage:{getItem(){return null;}},SultanTheme:{traceLook(){return false;}},
    SultanGlow:{lively(){return false;}},T:s=>s,matchMedia:()=>({addEventListener(){}}),
    setTimeout(fn,ms){const id=++timerId;queue.set(id,{fn,ms});return id;},clearTimeout:id=>queue.delete(id)});
  vm.runInContext(source,context,{filename:'lock.js'});
  return {fields,calls,closed:()=>closed, async expire(ms){ for(const [id,t] of [...queue])if(t.ms===ms){queue.delete(id);t.fn();}await settle(); }};
}
async function run() {
  assert(ids.includes('retry-load') && ids.includes('close-lock'),'recovery actions must exist in the actual lock HTML');
  let done=0;
  async function check(name,fn){await fn();done++;console.log('PASS',name);}
  await check('rejected read gives retry and close; explicit retry recovers',async()=>{
    let n=0; const f=fixture({state:()=>++n===1?Promise.reject(new Error('read')):configured});await settle();
    assert.equal(f.fields.go.disabled,true);assert.equal(f.fields['load-actions'].hidden,false);assert.equal(f.fields['retry-load'].disabled,false);
    f.fields['retry-load'].click();await settle();assert.equal(f.fields.go.disabled,false);assert.equal(f.calls.state,2);
  });
  await check('slow read times out, late reply cannot mutate current state',async()=>{
    let resolve,n=0; const f=fixture({state:()=>++n===1?new Promise(r=>resolve=r):configured});await settle();
    await f.expire(12000); assert.equal(f.fields['load-actions'].hidden,false);
    f.fields['retry-load'].click();await settle();resolve({hasPassword:false,newProfile:true});await settle();
    assert.equal(f.fields.go.textContent,'Unlock');assert.equal(f.calls.setup,0);
  });
  for(const state of [null,{}, {hasPassword:false}, {hasPassword:'false'}])await check('unknown profile never offers setup: '+JSON.stringify(state),async()=>{
    const f=fixture({state:()=>state});await settle();assert.equal(f.fields.go.disabled,true);assert.equal(f.fields['load-actions'].hidden,false);assert.equal(f.calls.setup,0);
    f.fields.go.click();assert.equal(f.calls.setup,0);
  });
  await check('explicit new profile is offered creation',async()=>{
    const f=fixture({state:()=>({hasPassword:false,newProfile:true,recovery:false})});await settle();
    assert.equal(f.fields.go.textContent,'Create password');assert.equal(f.fields.go.disabled,false);
  });
  await check('ordinary failure shows count with one submission',async()=>{
    const f=fixture();await settle();f.fields.pw.value='invented';f.fields.go.click();await settle();
    assert.equal(f.calls.verify,1);assert.match(f.fields.warn.textContent,/3 attempts/);assert.equal(f.fields.go.disabled,false);
  });
  await check('slow credential response does not trigger a retry or second attempt',async()=>{
    let resolve;const f=fixture({verify:()=>new Promise(r=>resolve=r)});await settle();
    f.fields.pw.value='invented';f.fields.go.click();await settle();await f.expire(25000);
    assert.equal(f.fields['retry-load'].disabled,true);assert.equal(f.fields.go.disabled,true);assert.equal(f.fields.pw.value,'');
    f.fields.go.click();f.fields['retry-load'].click();assert.equal(f.calls.verify,1);assert.equal(f.calls.state,1);
    resolve({ok:false,error:'Wrong password.',remaining:3});await settle();
    f.fields['retry-load'].click();await settle();assert.equal(f.calls.state,2);assert.equal(f.calls.verify,1);
  });
  await check('successful response opens once; opening timeout retries state only',async()=>{
    const f=fixture({verify:()=>({ok:true})});await settle();f.fields.pw.value='invented';f.fields.go.click();await settle();
    assert.equal(f.fields['retry-load'].disabled,true);await f.expire(25000);
    assert.equal(f.fields['retry-load'].disabled,false);f.fields['retry-load'].click();await settle();
    assert.equal(f.calls.verify,1);assert.equal(f.calls.state,2);
  });
  await check('recovery response rejection shows safe controls and clears key',async()=>{
    const f=fixture({recover:()=>Promise.reject(new Error('lost'))});await settle();f.fields.forgot.click();
    f.fields.rkey.value='invented';f.fields.rpw.value=f.fields.rpw2.value='invented';f.fields.rgo.click();await settle();
    assert.equal(f.fields.rkey.value,'');assert.equal(f.calls.recover,1);assert.equal(f.fields['load-actions'].hidden,false);
    f.fields['close-lock'].click();assert.equal(f.calls.close,1);
  });
  await check('malformed credential answer is not accepted',async()=>{
    const f=fixture({verify:()=>({ok:'yes'})});await settle();f.fields.go.click();await settle();
    assert.equal(f.calls.verify,1);assert.equal(f.fields['load-actions'].hidden,false);assert.equal(f.fields.go.disabled,true);
  });
  console.log(done+' renderer-model checks passed; native Electron not run');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
