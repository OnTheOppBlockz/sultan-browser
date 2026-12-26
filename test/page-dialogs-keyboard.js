// Run: node --test test/page-dialogs-keyboard.js
// Actual renderer functions with a small DOM/event stand-in. Not a native layout test.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(process.env.PAGE_TOOLS_SOURCE || path.join(root, 'ui-page-tools.js'), 'utf8');
const { options } = require(process.env.PRINT_OPTIONS_SOURCE || '../print-options');
function fixture() {
  let focused = null;
  const timers = [];
  function el(tag, attrs = {}, ...children) {
    const node = {
      tag, children: [], events: {}, attrs: {}, parent: null, scrollHeight: 10, clientHeight: 10, tabIndex: -1,
      ...attrs,
      get isConnected() { return this.root || !!this.parent?.isConnected; },
      append(...items) { for (const n of items) if (n && typeof n === 'object') { n.parent=this; this.children.push(n); } },
      replaceChildren(...items) { for (const n of this.children) n.parent=null; this.children=[]; this.append(...items); },
      addEventListener(name, fn) { this.events[name]=fn; },
      setAttribute(k,v) { this.attrs[k]=v; },
      removeAttribute(k) { delete this.attrs[k]; },
      focus() { if (this.isConnected) focused=this; },
      querySelector(selector) { return all(this).find(n=>selector === '#' + n.id); }
    };
    if (tag === 'input' && attrs.placeholder) node.setAttribute('aria-label', attrs.placeholder);
    node.append(...children);
    return node;
  }
  function all(n) { return [n,...n.children.flatMap(all)]; }
  const doc = el('div', {root:true});
  const data = {addresses:[],cards:[]};
  const calls = [];
  let resolveSave;
  const sandbox = { el, T:s=>s, mode:'real', setTimeout:fn=>timers.push(fn), document:{getElementById:id=>doc.querySelector('#'+id)},
    window:{sultan:{autofillList:async()=>data, autofillSave:async (...args)=>{calls.push(args);return new Promise(resolve=>{resolveSave=resolve;});}}} };
  const askSource = source.slice(source.indexOf('const askButton'), source.indexOf('let askTimer'));
  const addressSource = source.slice(source.indexOf('function renderAutofillSection'), source.indexOf('async function offerAutofillSave'));
  vm.runInNewContext(askSource+'\n'+addressSource+'\nthis.asks=ASKS; this.address=renderAutofillSection;',sandbox);
  function openTalk(type, text, long) {
    const [title, parts] = sandbox.asks.talk({type,text,site:'example.test',value:'',again:false},()=>{});
    doc.replaceChildren(...parts);
    const detail = doc.querySelector('#page-ask-detail');
    if(long) detail.scrollHeight = 5000;
    return detail;
  }
  return {doc,all,timers,openTalk,get focused(){return focused;},renderAddress:()=>sandbox.address(doc),calls,get resolveSave(){return resolveSave;}};
}
test('copied Arabic and Hebrew page ranges tolerate directional punctuation, not joined digits',()=>{
  assert.deepEqual(options({pages:'\u200f٣\u061c-\u200f٥،\u200e8־9\u200f'}).pageRanges,[{from:2,to:4},{from:7,to:8}]);
  for (const pages of ['1\u200f2','\u200f','8־2','1,,2','10000','1\u202e-2','1-2-3','1'.repeat(257)]) assert.equal(options({pages}),null,pages);
  assert.deepEqual(options({pages:'  1, 3-5, 6  '}).pageRanges,[{from:0,to:0},{from:2,to:5}]);
});
test('long page prompt gets keyboard-readable focus; short prompt retains field focus',()=>{
  const f=fixture();
  const detail=f.openTalk('prompt','שלום '.repeat(2000),true);
  f.timers.shift()();
  assert.equal(detail.tabIndex,0);
  assert.equal(detail.attrs.role,'region');
  assert.equal(f.focused,detail);
  f.openTalk('prompt','مرحبا',false);
  f.timers.shift()();
  assert.equal(f.focused.id,'talk-field');
});
test('closed page message does not later steal focus',()=>{
  const f=fixture();
  f.openTalk('alert','مرحبا',false);
  f.openTalk('prompt','שלום '.repeat(2000),true);
  f.doc.focus();
  f.timers.shift()();
  assert.equal(f.focused,f.doc);
  f.timers.shift()();
  assert.equal(f.focused.id,'page-ask-detail');
});
test('address editor uses named fields and a keyboard form; one save while pending',async()=>{
  const f=fixture();
  f.renderAddress();
  await Promise.resolve();
  f.all(f.doc).find(n=>n.textContent==='Add address').events.click();
  const form=f.all(f.doc).find(n=>n.className==='add-login af-form');
  assert.equal(form.tag,'form');
  const inputs=form.children.filter(n=>n.tag==='input');
  assert.equal(inputs.length,9);
  assert(inputs.every(n=>n.attrs['aria-label']===n.placeholder && n.dir==='auto'));
  inputs[0].value='عنوان تجريبي';
  const save=f.all(form).find(n=>n.textContent==='Save');
  const cancel=f.all(form).find(n=>n.textContent==='Cancel');
  assert.equal(save.type,'submit');assert.equal(cancel.type,'button');
  let prevented=0;
  const event={preventDefault(){prevented++;}};
  const pending=form.events.submit(event);
  await form.events.submit(event);
  await cancel.events.click();
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0][1].name,'عنوان تجريبي');
  assert.equal(save.attrs['aria-disabled'],'true');
  f.resolveSave({ok:true,addresses:[],cards:[]});
  await pending;
  assert.equal(prevented,2);
  assert.equal(f.focused.textContent,'Add address');
});

test('address validation leaves typed values and lets the user retry',async()=>{
  const f=fixture();
  f.renderAddress();
  await Promise.resolve();
  f.all(f.doc).find(n=>n.textContent==='Add address').events.click();
  const form=f.all(f.doc).find(n=>n.className==='add-login af-form');
  const input=form.children.find(n=>n.tag==='input');
  input.value='Example';
  const save=f.all(form).find(n=>n.textContent==='Save');
  const msg=f.all(form).find(n=>n.attrs.role==='status');
  const pending=form.events.submit({preventDefault(){}});
  f.resolveSave({ok:false,error:'Could not save'});
  await pending;
  assert.equal(input.value,'Example');
  assert.equal(msg.textContent,'Could not save');
  assert.equal(save.attrs['aria-disabled'],undefined);
  const retry=form.events.submit({preventDefault(){}});
  f.resolveSave({ok:true,addresses:[],cards:[]});
  await retry;
  assert.equal(f.calls.length,2);
});
