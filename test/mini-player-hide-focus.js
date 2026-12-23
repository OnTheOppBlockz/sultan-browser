// Model deferred native blur after hiding Next or the player itself.
// Uses actual production drawMini; no live media, Electron or Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(process.env.SULTAN_COMMANDS || path.join(__dirname, '../renderer-commands.js'), 'utf8');
const draw = source.slice(source.indexOf('function drawMini()'),source.indexOf('function scanMini()'));
assert(draw.startsWith('function drawMini()'));
function fixture({sources=1, active='mp-next', busy=true, title=true, play=true, bossOn=false, blocked=false, hasFocus=true, playDisabled=busy}={}) {
  const calls=[];
  const doc={hasFocus:()=>hasFocus,body:{matches:()=>blocked}};
  const miniEl={hidden:false,classList:{toggle(){}}};
  function button(id, visible=true){
    return {id,hidden:false,disabled:false,
      getClientRects(){return visible && !this.hidden && (!id.startsWith('mp-') || !miniEl.hidden) ? [{}] : [];},
      focus(options) {
        assert.equal(options.preventScroll,true);
        calls.push(id);
        if (!this.disabled && this.getClientRects().length) doc.activeElement=this;
      }, setAttribute(){}, after(){}};
  }
  const miniPlay=button('mp-play',play), miniTitle=button('mp-title',title), miniNext=button('mp-next'), urlEl=button('url'), settings=button('settings');
  miniPlay.disabled=playDisabled;
  const controls=[miniPlay,miniTitle,miniNext,urlEl,settings];
  doc.activeElement=controls.find(b=>b.id===active);
  doc.getElementById=id=>controls.find(b=>b.id===id);
  doc.querySelector=()=>({textContent:''});
  const miniSources=Array.from({length:sources},()=>({title:'Synthetic track',paused:false}));
  vm.runInNewContext(draw+'\ndrawMini()', {document:doc,miniPlay,miniNext,miniEl,miniSrc:miniSources[0]||null,miniSources,miniBusy:busy,bossOn,urlEl,T:x=>x});
  return {active:doc.activeElement.id,calls,playerHidden:miniEl.hidden,nextHidden:miniNext.hidden};
}
test('Next disappears, busy Play and omitted title: address',()=>{
  assert.equal(fixture({title:false}).active,'url');
});
test('Next disappears, available Play: Play',()=>{
  assert.equal(fixture({busy:false}).active,'mp-play');
});
test('Next disappears after pending action finishes: Play is enabled first',()=>{
  assert.equal(fixture({busy:false,playDisabled:true}).active,'mp-play');
});
test('Next disappears while Play busy: visible title',()=>{
  assert.equal(fixture().active,'mp-title');
});
test('Next disappears with Play excluded from custom toolbar: title',()=>{
  assert.equal(fixture({busy:false,play:false}).active,'mp-title');
});
test('last source gone: focused title, Play or Next moves to address',()=>{
  for (const active of ['mp-title','mp-play','mp-next']) {
    assert.equal(fixture({sources:0,active}).active,'url',active);
  }
});
test('last source gone while Settings focused: no focus theft',()=>{
  assert.deepEqual(fixture({sources:0,active:'settings'}).calls,[]);
});
test('do not move focus into ordinary shell while boss enabled',()=>{
  assert.deepEqual(fixture({bossOn:true,active:'mp-title'}).calls,[]);
});
test('do not move focus in modal/covered or background shell',()=>{
  assert.deepEqual(fixture({blocked:true}).calls,[]);
  assert.deepEqual(fixture({hasFocus:false}).calls,[]);
});
test('Next still usable: preserve Next focus',()=>{
  assert.deepEqual(fixture({sources:2}).calls,[]);
});
