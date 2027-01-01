'use strict';
// Ordinary graphics/API contract regression. No browser, device measurements, external requests or sites.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '../guest-preload.js'), 'utf8');
const start = source.indexOf('(function sultanFingerprint() {');
const end = source.indexOf('\n/* ---------- empty frames', start);
assert.ok(start >= 0 && end > start);
const script = new vm.Script(source.slice(start, end));
const mock = `
globalThis.window = globalThis;
class CanvasRenderingContext2D {
  getImageData(x,y,w,h,format) {
    const data = format === 'float'
      ? new Float32Array(w*h*4).fill(0.25)
      : new Uint8ClampedArray(w*h*4).fill(80);
    for(let i=3;i<data.length;i+=4) data[i] = format === 'float' ? 0.75 : 255;
    return { data, width:w, height:h };
  }
}
class WebGLRenderingContext {
  constructor() {
    this.RGBA=0x1908; this.RGB=0x1907; this.UNSIGNED_BYTE=0x1401; this.FLOAT=0x1406;
    this.PACK_ALIGNMENT=0x0d05; this.alignment=4;
    this.UNMASKED_VENDOR_WEBGL=37445; this.UNMASKED_RENDERER_WEBGL=37446;
  }
  getParameter(name) {
    if(name===this.PACK_ALIGNMENT) return this.alignment;
    if(name===this.UNMASKED_VENDOR_WEBGL || name===this.UNMASKED_RENDERER_WEBGL)
      return this.debug ? 'Example graphics capability' : null;
    if(name===this.PACK_ROW_LENGTH || name===this.PACK_SKIP_ROWS || name===this.PACK_SKIP_PIXELS) return 0;
    return 32;
  }
  isContextLost() { return false; }
  readPixels(x,y,w,h,format,type,data,offset=0) {
    const channels=format===this.RGBA?4:3;
    const stride = Math.ceil(w*channels/this.alignment)*this.alignment;
    for(let row=0; row<h; row++) for(let i=0;i<w*channels;i++)
      data[offset+row*stride+i] = type===this.FLOAT ? 0.25 : channels===4 && i%4===3 ? 255 : 80;
  }
}
class WebGL2RenderingContext extends WebGLRenderingContext {
  constructor() { super(); this.PACK_ROW_LENGTH=0x0d02; this.PACK_SKIP_ROWS=0x0d03; this.PACK_SKIP_PIXELS=0x0d04; }
}
class Navigator {
  get hardwareConcurrency() { if(!(this instanceof Navigator)) throw new TypeError('Expected Navigator'); return nativeCores; }
  get deviceMemory() { if(!(this instanceof Navigator)) throw new TypeError('Expected Navigator'); return 4; }
}
Object.assign(window, {CanvasRenderingContext2D, WebGLRenderingContext, WebGL2RenderingContext, Navigator});
const contextBridge = { executeInMainWorld({func,args}) { func(...args); } };
`;
function make(fp, nativeCores=8) {
  const context = vm.createContext({begin: fp ? {fp} : {}, nativeCores});
  vm.runInContext(mock, context); script.runInContext(context);
  return code => vm.runInContext(code,context);
}
const protection = {seed: 42,cores: 8};
const run = make(protection);
const json = (r,s) => JSON.parse(r('JSON.stringify('+s+')'));
const image = `Array.from(new CanvasRenderingContext2D().getImageData(0,0,8,8).data)`;
const pixels = type => `(()=>{const g=new ${type}(), a=new Uint8Array(8*8*4);g.readPixels(0,0,8,8,g.RGBA,g.UNSIGNED_BYTE,a);return Array.from(a)})()`;
const baseImage = Array.from({length:256},(_,i)=>i%4===3?255:80);
let passed=0, failed=0;
function check(name, fn) {
  try { fn(); passed++; console.log('PASS '+name); }
  catch(e) { failed++; console.error('FAIL '+name+': '+e.message.split('\n')[0]); }
}
check('ordinary protected 8-bit image readout is repeatable',()=>{
  const first=json(run,image), second=json(run,image);
  assert.deepEqual(first,second);
  assert.ok(first.some((v,i)=>v!==baseImage[i]),'normal configured privacy transform retained');
  assert.ok(first.every((v,i)=>i%4!==3 || v===255),'alpha retained');
});
check('same profile in a separate mock document gives the same ordinary image readout',()=>{
  assert.deepEqual(json(make(protection),image),json(run,image));
});
check('disabled setting preserves native readout',()=>{
  assert.deepEqual(json(make(null),image),baseImage);
});
check('non-8-bit color samples retain their native representation',()=>{
  assert.ok(run(`new CanvasRenderingContext2D().getImageData(0,0,8,8,'float').data.every((v,i)=>v===(i%4===3?0.75:0.25))`),'floating-point samples changed');
});
check('native unavailable graphics capability remains unavailable',()=>{
  assert.equal(run(`(()=>{const g=new WebGLRenderingContext();return g.getParameter(g.UNMASKED_VENDOR_WEBGL)})()`),null);
});
check('ordinary packed graphics readout remains protected',()=>{
  const actual=json(run,pixels('WebGLRenderingContext'));
  assert.ok(actual.some((v,i)=>v!==baseImage[i]));
  assert.ok(actual.every((v,i)=>i%4!==3||v===255));
});
check('ordinary inherited graphics method transforms once',()=>{
  assert.deepEqual(json(run,pixels('WebGL2RenderingContext')),json(run,pixels('WebGLRenderingContext')));
});
check('offset pixel destination preserves unrelated bytes',()=>{
  assert.ok(run(`(()=>{const g=new WebGL2RenderingContext(), a=new Uint8Array(260).fill(19);g.readPixels(0,0,8,8,g.RGBA,g.UNSIGNED_BYTE,a,4);return a.slice(0,4).every(v=>v===19)})()`),'unrelated destination bytes changed');
});
check('padded rows preserve the separate padding bytes',()=>{
  assert.ok(run(`(()=>{const g=new WebGL2RenderingContext();g.alignment=8;const a=new Uint8Array(32*8).fill(19);g.readPixels(0,0,7,8,g.RGBA,g.UNSIGNED_BYTE,a);for(let y=0;y<8;y++)for(let p=28;p<32;p++)if(a[y*32+p]!==19)return false;return true})()`),'row padding changed');
});
check('floating-point graphics data keeps its native sample values',()=>{
  assert.ok(run(`(()=>{const g=new WebGLRenderingContext(), a=new Float32Array(256);g.readPixels(0,0,8,8,g.RGBA,g.FLOAT,a);return a.every(v=>v===0.25)})()`),'floating-point samples changed');
});
check('one-core device retains its useful native capacity',()=>{
  assert.equal(make({seed:42,cores:1},1)('new Navigator().hardwareConcurrency'),1);
});
check('normal navigator getters preserve native accessor contract',()=>{
  assert.equal(typeof run('new Navigator().deviceMemory'),'number');
  assert.ok(run(`(()=>{try{Object.getOwnPropertyDescriptor(Navigator.prototype,'hardwareConcurrency').get.call({});return false}catch(e){return e instanceof TypeError}})()`),'native accessor validation lost');
});
console.log(passed+'/'+(passed+failed)+' checks passed');
if(failed) process.exitCode=1;
