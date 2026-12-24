'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {assertSignoff,assertVisual,expectedViews}=require('./critical-expanded-signoff.cjs');
const head='candidate';
function report(){
 const names=['static-print-accessibility','browser-print-accessibility','browser-accessibility','browser-alert-contrast','browser-visual-matrix','browser-print-visual-evidence','browser-appearance','browser-appearance-locales',...Array.from({length:152},(_,i)=>'check-'+i)];
 return {git:{head},mode:'static-and-browser',ok:true,rows:names.map(name=>({name,status:'pass'})),counts:{pass:160,fail:0,missing:0,blocked:0}};
}
function raster(){
 const names=[...expectedViews()],meta={browser:'Chrome/159.0.8154.59',views:Object.fromEntries(names.map(name=>[name,{}]))};
 return [meta,structuredClone(meta),{problems:[],rows:names.map(file=>({file,before:true,after:true,status:'match',pixels:0,maxDelta:0}))}];
}
test('complete exact-head signoff accepted; stale head, missing and blocked rows rejected',()=>{
 const r=report();assert.doesNotThrow(()=>assertSignoff(r,head));assert.throws(()=>assertSignoff(r,'stale'));
 const missing=report();missing.rows[0].name='substitute';assert.throws(()=>assertSignoff(missing,head));
 const blocked=report();blocked.rows[0].status='blocked';assert.throws(()=>assertSignoff(blocked,head));
 const duplicate=report();duplicate.rows[0].name=duplicate.rows[1].name;assert.throws(()=>assertSignoff(duplicate,head));
});
test('all 160 known views must exist in each independent pass',()=>{
 const args=raster();assert.doesNotThrow(()=>assertVisual(...args));
 delete args[1].views[[...expectedViews()][0]];assert.throws(()=>assertVisual(...args));
});
test('single-channel or single-pixel delta and duplicate row reject exact comparator acceptance',()=>{
 const args=raster();args[2].rows[0].maxDelta=1;assert.throws(()=>assertVisual(...args));
 const pixel=raster();pixel[2].rows[0].pixels=1;assert.throws(()=>assertVisual(...pixel));
 const dup=raster();dup[2].rows[0].file=dup[2].rows[1].file;assert.throws(()=>assertVisual(...dup));
});
