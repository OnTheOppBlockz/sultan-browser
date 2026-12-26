'use strict';
// Run production focus handlers in small fake DOM fixtures. This verifies
// focus decisions, not native key dispatch, clipping, or actual tab order.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=process.env.KEYBOARD_ROOT||path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8').replace(/\r\n/g,'\n');
const start=read('start.js'), lock=read('lock.js'), quick=read('ui-look.js');
const slice=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i,a);return s.slice(i,j);};
const events={};
const body={}, outside={};
const document={body,activeElement:body,getElementById:()=>menu};
const anchor={isConnected:true,focus(){document.activeElement=this;}};
const menuButton={focus(){document.activeElement=this;}};
let open=true;
const menu={
  contains:n=>n===menuButton,
  matches:()=>open,
  querySelectorAll:()=>[menuButton],
  addEventListener:(k,fn)=>events[k]=fn,
  hidePopover(){events.beforetoggle({newState:'closed'});open=false;document.activeElement=body;}
};
const microtasks=[];
const context=vm.createContext({document,queueMicrotask:fn=>microtasks.push(fn)});
vm.runInContext(slice(start,"const menu = document.getElementById('dial-actions');","let dragged = null;"),context);
const setAnchor=()=>vm.runInContext('menuAnchor = anchor',Object.assign(context,{anchor}));
const drain=()=>{while(microtasks.length)microtasks.shift()();};
setAnchor();document.activeElement=menuButton;
let prevented=false,stopped=false;
events.keydown({key:'Escape',target:menuButton,preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
assert(prevented&&stopped);assert.equal(document.activeElement,anchor);drain();
open=true;setAnchor();document.activeElement=menuButton;menu.hidePopover();drain();
assert.equal(document.activeElement,anchor,'native dismissal restores opener');
open=true;setAnchor();document.activeElement=menuButton;menu.hidePopover();document.activeElement=outside;drain();
assert.equal(document.activeElement,outside,'outside activation keeps focus');
assert.match(start,/const focused = menu\.contains\(document\.activeElement\) && menuAnchor \? menuAnchor : document\.activeElement/);
const eyeEvents={}, eye={classList:{toggle(){}},addEventListener:(k,fn)=>eyeEvents[k]=fn};
const pw={type:'password',parentElement:{querySelector:()=>eye},focus(){document.activeElement=this;}};
const pw2={type:'password'};
vm.runInNewContext(slice(lock,'const eyePairs =','function hideAllPasswords'),{pw,pw2,rpw:pw,rpw2:pw2,document});
document.activeElement=eye;eyeEvents.click();
assert.equal(document.activeElement,eye,'keyboard activation stays on the eye');
assert.equal(pw.type,'text');
document.activeElement=pw;eyeEvents.click();
assert.equal(document.activeElement,pw,'pointer activation keeps input focus');
assert.equal(pw.type,'password');
const fallback={focus(){document.activeElement=this;}};
const target={disabled:true,getClientRects:()=>[1]};
document.activeElement=body;
vm.runInNewContext(slice(quick,'  if (focusIndex >= 0) {','\n}\n\nfunction openQuick'),{
  focusIndex:0,quickBody:{querySelectorAll:()=>[target]},interactive:'button',quickEl:{contains:n=>n===fallback},
  document:{get activeElement(){return document.activeElement},getElementById:()=>fallback}
});
assert.equal(document.activeElement,fallback,'unavailable quick control falls back to close');
assert.match(read('lock.html'),/button.eye:focus-visible\s*\{\s*outline-offset:\s*-2px/);
console.log('PASS keyboard-focus handlers: Escape, native dismissal, outside focus, redraw, eye keyboard/pointer, quick fallback, inset eye ring.');
