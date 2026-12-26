// Source-level regression: actual dialog builders, synthetic DOM and answers.
// Native screen reader, focus order and 150% layout still require Electron.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f),'utf8');
const renderer = require('./source')('renderer.js');
const start = renderer.indexOf('const askButton ='), end = renderer.indexOf('let askTimer',start);
assert(start >= 0 && end > start);
const el = (tag, props = {}, ...children) => ({
  tag, ...props, children, handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; }, setAttribute() {},
});
const context = vm.createContext({el, T: s => s, setTimeout() {}, document: {}});
vm.runInContext(renderer.slice(start,end)+'\nthis.asks = ASKS;',context);
const flatten = n => !n || typeof n === 'string' ? [] : [n,...n.children.flatMap(flatten)];
for (const kind of ['alert','confirm','prompt']) {
  let answer;
  const [title, parts] = context.asks.talk({type: kind, site: '', text:'', value:'initial', again:true}, a => {answer=a;});
  assert.equal(title,'Site information');
  const nodes=parts.flatMap(flatten);
  const form=nodes.find(n=>n.tag==='form');
  assert(nodes.some(n=>n.id==='page-ask-detail'));
  assert(nodes.some(n=>n.className==='ask-buttons page-dialog-actions'));
  if(kind==='prompt') {
    const field=nodes.find(n=>n.id==='talk-field');
    assert.equal(field.ariaLabel,'Site information');
    assert.equal(field.dir,'auto');
    field.value='مَرْحَبًا שלום';
  }
  form.handlers.submit({preventDefault(){}});
  assert.equal(answer.yes,true);
  assert.equal(answer.value,kind==='prompt'?'مَرْحَبًا שלום':null);
}
const [name, parts]=context.asks.talk({type:'prompt',site:'example.test',text:'Question?',value:'x'},()=>{});
assert.equal(name,'example.test');
assert.equal(parts.flatMap(flatten).find(n=>n.id==='talk-field').ariaLabel,'Question?');
for(const kind of ['program','again','close']) {
  let answer='unset';
  const [title,parts]=context.asks[kind]({site:'example.test',name:'a'.repeat(120)},a=>{answer=a;});
  assert(title);
  const nodes=parts.flatMap(flatten);
  assert(nodes.some(n=>n.id==='page-ask-detail'));
  const actions=nodes.find(n=>n.className==='ask-buttons page-dialog-actions');
  assert.equal(actions.children.length,2);
  actions.children.find(n=>n.textContent==='Cancel').handlers.click();
  assert.equal(answer,null);
  actions.children.find(n=>n.textContent!=='Cancel').handlers.click();
  assert.equal(answer,true);
  if(kind==='program') assert.equal(nodes.find(n=>n.id==='page-ask-source').dir,'auto');
}
assert(renderer.includes("dialog.setAttribute('aria-describedby', q.kind === 'program'"));
assert(renderer.includes("if (described) dialog.removeAttribute('aria-describedby')"));
const css=require('./source')('styles.css');
assert(css.includes('.page-dialog-actions { flex-wrap: wrap; }'));
assert(css.includes('#modal:has(.page-dialog-actions) #modal-title'));
assert(css.includes('white-space: normal; text-align: center; overflow-wrap: anywhere;'));
console.log('PASS: six page-question variants, nonempty prompt names, bidi text, unchanged submit/cancel results, scoped wrapping and description cleanup');
