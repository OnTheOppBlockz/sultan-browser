'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {fullPageHtml,expectedDimensions,samplePoints,assertSamples,TOTAL}=require('./native-snapshot-fullpage');
test('controlled guest has 20 solid bands with exact total height',()=>{
  assert.equal(TOTAL,4800);
  assert.equal((fullPageHtml().match(/height:240px/g)||[]).length,20);
});
test('dimensions reflect device density and width cap without changing fixture height',()=>{
  assert.deepEqual(expectedDimensions({width:968,height:542},{height:542,total:TOTAL}),{width:968,height:4800});
  assert.deepEqual(expectedDimensions({width:1936,height:1084},{height:542,total:TOTAL}),{width:1936,height:9600});
  assert.deepEqual(expectedDimensions({width:2400,height:1200},{height:600,total:TOTAL}),{width:2000,height:8000});
  assert.throws(()=>expectedDimensions({width:968,height:2000},{height:2000,total:TOTAL}),/three viewport/);
  assert.throws(()=>expectedDimensions({width:0,height:542},{height:542,total:TOTAL}),/dimensions/);
});
test('oracle checks three interior positions in every band, opaque exact RGBA',()=>{
  const points=samplePoints({width:968,height:4800});
  assert.equal(points.length,60);
  assert.equal(new Set(points.map(p=>p.y)).size,60);
  assert.deepEqual(points[0],{x:484,y:24,expected:[208,32,48,255],band:0,cssY:24});
  assert.equal(points.at(-1).y,4776);
  assert.doesNotThrow(()=>assertSamples(points,points.map(p=>p.expected)));
  const pixels=points.map(p=>p.expected.slice());pixels[59][0]^=1;
  assert.throws(()=>assertSamples(points,pixels),/CSS band 19/);
  assert.throws(()=>assertSamples(points,pixels.slice(0,-1)),/all long-page/);
});
