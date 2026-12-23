// Runs the production drawMini on a DOM model where disabling a focused
// button need not dispatch focusout immediately (the integrated timing gap).
// This is not a real Chromium or Narrator sign-off.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(process.env.SULTAN_COMMANDS || path.join(__dirname, '../renderer-commands.js'), 'utf8');
const draw = source.slice(source.indexOf('function drawMini()'), source.indexOf('function scanMini()'));
assert.ok(draw.startsWith('function drawMini()'));

function fixture({title=true, sources=1, active='mp-play', hasFocus=true, blocked=false, busy=true, titleRejects=false}={}) {
  const calls = [];
  const doc = { hasFocus:()=>hasFocus, body:{matches:()=>blocked} };
  function button(id, visible=true) {
    return {id, hidden:false, disabled:false, title:'',
      getClientRects(){return visible && !this.hidden ? [{}] : [];},
      focus(options) {
        assert.equal(options.preventScroll,true);
        calls.push(id);
        if (!this.disabled && this.getClientRects().length && !(titleRejects && id==='mp-title')) doc.activeElement=this;
      }, setAttribute(){}, after(){} };
  }
  const play=button('mp-play'), titleButton=button('mp-title',title), next=button('mp-next'), urlEl=button('url'), settings=button('settings');
  const controls = [play,titleButton,next,urlEl,settings];
  doc.activeElement=controls.find(b=>b.id===active);
  doc.getElementById=id=>controls.find(b=>b.id===id);
  doc.querySelector=()=>({textContent:''});
  const miniSrc={title:'Synthetic track',paused:false};
  const miniEl={hidden:false,classList:{toggle(){}}};
  const miniSources=[miniSrc,...Array.from({length:sources-1},()=>({title:'Next'}))];
  vm.runInNewContext(draw+'\ndrawMini()', {document:doc,miniPlay:play,miniNext:next,miniEl,miniSrc,miniSources,miniBusy:busy,bossOn:false,urlEl,T:x=>x});
  return {active:doc.activeElement.id,calls,disabled:play.disabled,nextHidden:next.hidden};
}
test('single source with title omitted moves focus to address synchronously',()=>{
  assert.deepEqual(fixture({title:false}),{active:'url',calls:['url'],disabled:true,nextHidden:true});
});
test('two sources with omitted title move focus to Next',()=>{
  assert.equal(fixture({title:false,sources:2}).active,'mp-next');
});
test('visible title takes precedence over Next',()=>{
  assert.equal(fixture({sources:2}).active,'mp-title');
});
test('unfocusable title falls through to visible Next',()=>{
  assert.equal(fixture({sources:2,titleRejects:true}).active,'mp-next');
});
test('a different focused control is untouched',()=>{
  assert.deepEqual(fixture({active:'settings'}).calls,[]);
});
test('do not move focus in a background document',()=>{
  assert.deepEqual(fixture({hasFocus:false}).calls,[]);
});
test('do not move focus from a covered/modal/plain shell',()=>{
  assert.deepEqual(fixture({blocked:true}).calls,[]);
});
test('settled action does not move focus back to Play',()=>{
  assert.deepEqual(fixture({active:'url',busy:false}).calls,[]);
});
