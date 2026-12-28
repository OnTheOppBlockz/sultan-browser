// Exercises actual drawSideSetup with a minimal DOM model, no layout or native IPC.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../ui-sidebar.js'), 'utf8');
const document = { activeElement: null, getElementById: () => null };
class Node {
  constructor(tag, props = {}, ...children) {
    Object.assign(this, { tag, children: [], dataset: {}, attrs: {}, events: {}, textContent: '', hidden: false, disabled: false }, props);
    this.append(...children);
  }
  append(...children) { for (const n of children) { this.children.push(typeof n === 'string' ? new Node('text', {textContent:n}) : n); } }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  get childElementCount() { return this.children.length; }
  addEventListener(name, fn) { this.events[name] = fn; }
  setAttribute(name, val) { this.attrs[name] = val; }
  getAttribute(name) { return this.attrs[name]; }
  focus() { document.activeElement = this; }
  contains(n) { return n === this || this.children.some(c => c.contains(n)); }
  querySelectorAll(sel) {
    const match = n => sel === 'interactive' ? ['input','button'].includes(n.tag) :
      sel === 'input[type=text]' ? n.tag === 'input' && n.type === 'text' : n.tag === sel;
    return this.children.flatMap(n => [...(match(n) ? [n] : []), ...n.querySelectorAll(sel)]);
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0]; }
}
const sideSetup = new Node('div'), sideSetupBtn = new Node('button');
const calls = [];
const context = { document, sideSetup, sideSetupBtn, interactive:'interactive', SIDEBAR_ITEMS:[], settings:{}, mode:'real',
  workspaces:[{id:1,name:'LongWorkNameWithNoSpaces',own:true},{id:2,name:'حساب العمل'}], currentWs:1,
  panelSites:[], el:(...args)=>new Node(...args), T:x=>x,
  setOwnSignIns:async (id,on)=>{calls.push([id,on]);context.workspaces.find(w=>w.id===id).own=on;},
  removeWorkspace:id=>{calls.push(['remove',id]);context.workspaces=context.workspaces.filter(w=>w.id!==id);context.drawSideSetup();},
};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('function drawSideSetup() {'),source.indexOf('new MutationObserver')),context);
const byKey = k => sideSetup.querySelectorAll('interactive').find(n=>n.dataset.setupKey===k);
const all = () => { const walk=n=>[n,...n.children.flatMap(walk)];return walk(sideSetup);};
const byClass = c=>all().filter(n=>(n.className||'').split(' ').includes(c));
const event = { preventDefault(){}, stopPropagation(){} };
(async()=>{
  context.drawSideSetup();
  assert.equal(byClass('ws-current')[0].children[0].textContent,'LongWorkNameWithNoSpaces');
  assert.equal(byClass('ws-current')[0].children[1].textContent,'Own sign-ins');
  let own=byKey('workspace-own:1'); assert.equal(own.getAttribute('role'),'switch');
  assert.equal(own.getAttribute('aria-label'),'Own sign-ins: LongWorkNameWithNoSpaces');
  own.focus();own.checked=false;own.events.change();
  let ask=byClass('ws-ask')[0];assert(!ask.hidden);assert(own.checked);assert.equal(calls.length,0);
  assert.equal(ask.getAttribute('aria-labelledby'),'ws-ask-name-1');assert.equal(ask.getAttribute('aria-describedby'),'ws-ask-text-1');
  assert.equal(document.activeElement,ask.querySelector('button'));
  ask.events.keydown({...event,key:'Escape'});assert(ask.hidden);assert.equal(document.activeElement,own);
  own.checked=false;own.events.change();ask.querySelectorAll('button')[1].onclick();
  await Promise.resolve();await Promise.resolve();
  own=byKey('workspace-own:1');assert.equal(document.activeElement,own);assert(!own.checked);
  assert.deepEqual(calls,[[1,false]]);
  assert.equal(byClass('ws-current')[0].children[1].textContent,'Shared sign-ins');
  context.workspaces[0].own=true;context.drawSideSetup();
  let del=byKey('workspace:1');del.focus();del.events.click(event);ask=byClass('ws-ask')[0];
  assert(!ask.hidden);assert(!ask.children[2].hidden);
  ask.querySelectorAll('button')[0].onclick();assert.equal(document.activeElement,del);
  del.events.click(event);ask.querySelectorAll('button')[1].onclick();
  assert.equal(document.activeElement,byKey('workspace-input'));assert.deepEqual(calls,[[1,false],['remove',1]]);
  context.currentWs=0;context.drawSideSetup();assert.equal(byClass('ws-current')[0].children[0].textContent,'Main');
  console.log('workspace menu actual-function model: account status, switch state/name, cancel/escape, turn-off and removal focus PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
