// Run: node --test test/login-list-1000.js
// Actual renderer controller with DOM stand-ins; metrics are not native timing.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const source = fs.readFileSync(process.env.LOGIN_UI_SOURCE || path.join(__dirname, '../ui-logins.js'), 'utf8');
function fixture({ blank = false } = {}) {
  const count = { formats:0, writes:0, moves:0, created:0 };
  const doc = {};
  class Node {
    constructor(tag, props = {}, ...children) {
      this.tag=tag; this.children=[]; this.dataset={}; this.attrs={}; this.listeners={};
      this.classList={add(){},remove(){}}; this.style={}; this.value=''; this.scrollTop=0;
      this.textContent=''; Object.assign(this,props); this.append(...children); count.created++;
    }
    get textContent(){return this.text;}
    set textContent(value){this.text=value; count.writes++;}
    get firstElementChild(){return this.children[0] || null;}
    get nextElementSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1] || null;}
    get isConnected(){return this===doc.body || !!this.parent?.isConnected;}
    contains(n){return n===this || this.children.some(c=>c.contains(n));}
    focus(){if(this.isConnected) doc.activeElement=this;}
    remove(){if(!this.parent)return; if(this.isConnected && this.contains(doc.activeElement))doc.activeElement=doc.body;
      this.parent.children.splice(this.parent.children.indexOf(this),1); this.parent=null; count.moves++;}
    insertBefore(n,b){if(n===b)return; n.remove();const i=b?this.children.indexOf(b):this.children.length;
      assert(i>=0);this.children.splice(i,0,n);n.parent=this;count.moves++;}
    append(...ns){for(const n of ns)if(n instanceof Node)this.insertBefore(n,null);}
    replaceChildren(...ns){for(const n of [...this.children])n.remove();this.append(...ns);}
    matches(q){if(q.startsWith('.'))return (this.className||'').split(' ').includes(q.slice(1));
      if(q==='input[type=search]')return this.tag==='input'&&this.type==='search';
      const attr=q.match(/^\[data-([\w-]+)(?:="([^"]+)")?\]$/);
      if(attr)return attr[2]===undefined?attr[1] in this.dataset:this.dataset[attr[1]]===attr[2];
      return this.tag===q;}
    querySelectorAll(q){return this.children.flatMap(n=>[...(n.matches(q)?[n]:[]),...n.querySelectorAll(q)]);}
    querySelector(q){return this.querySelectorAll(q)[0]||null;}
    closest(q){return this.matches(q)?this:this.parent?.closest(q)||null;}
    setAttribute(k,v){this.attrs[k]=String(v);}
    removeAttribute(k){delete this.attrs[k];}
    reportValidity(){return !this.required || !!this.value;}
    addEventListener(k,f){this.listeners[k]=f;}
  }
  doc.body=new Node('body');doc.activeElement=doc.body;
  const ids=new Map();doc.getElementById=id=>{if(!ids.has(id))ids.set(id,new Node('button'));return ids.get(id);};
  const container=new Node('main');doc.body.append(container);
  const list=Array.from({length:1000},(_,i)=>({origin:'https://site'+(i+1)+'.test',username:'demo-'+(i+1),updated:1}));
  list.push({origin:'http://site2.test',username:'demo-2',updated:1},{origin:'https://unicode.test',username:'Cafe\u0301',updated:1});
  if (blank) list.push({origin:'https://site2.test',username:'',updated:1});
  list.sort((a,b)=>a.origin.localeCompare(b.origin));
  const calls=[];
  const data={document:doc,URL,SULTAN_LANG:'en-US',mode:'real',T:x=>x,el:(...a)=>new Node(...a),
    panelEmpty:()=>new Node('div'), window:{sultan:{loginsList:async()=>list.slice(),
      loginsSave:async r=>{calls.push(r);if (!list.some(l=>l.origin===r.url&&l.username===r.username)) list.push({origin:r.url,username:r.username,updated:1});return list.slice();},loginsReveal:async()=> 'dummy'}}};
  vm.runInNewContext(source+'\nthis.draw=renderLogins',data);
  const measure=fn=>{const before={...count};const t=performance.now();fn();return {...Object.fromEntries(Object.keys(count).map(k=>[k,count[k]-before[k]])),ms:+(performance.now()-t).toFixed(2)};};
  return {data,doc,container,list,calls,measure,draw:()=>data.draw(container),rows:()=>container.querySelectorAll('.login-row'),
    byText:t=>container.querySelectorAll('button').find(n=>n.textContent===t),
    input:p=>container.querySelectorAll('input').find(n=>n.placeholder===p),
    search:q=>{const input=container.querySelector('input[type=search]');input.value=q;input.listeners.input();}};
}
test('natural order and stable 1000-record broad search; normalized Unicode matches',async()=>{
  const f=fixture();const t=performance.now();await f.draw();const open=performance.now()-t;
  assert.equal(f.rows().length,1002);
  const names=f.rows().map(n=>n.querySelector('b').textContent);
  const first=f.rows()[0];
  const broad=f.measure(()=>f.search('site'));
  assert.equal(f.rows().length,1001);
  const repeated=f.measure(()=>f.search('SITE'));
  console.log({openMs:+open.toFixed(2),broad,repeated});
  assert(names.indexOf('site2.test')<names.indexOf('site10.test'));
  assert.equal(repeated.created,0);
  f.search('Café');assert.equal(f.rows().length,1);assert.equal(f.rows()[0].querySelector('small').textContent,'Cafe\u0301');
  f.search('');assert.equal(f.rows().length,1002);
});
test('editing selects exact account, leaves other origin alone, and requires a new password',async()=>{
  const f=fixture();await f.draw();
  const site=f.input('Site address (https://...)'),user=f.input('Username or email (optional)'),pass=f.input('Password');
  f.search('site2.test');
  const https=f.rows().find(n=>n.querySelector('b').title==='https://site2.test');
  assert(https,'exact origin available in site tooltip');
  const edit=https.querySelectorAll('button').find(n=>n.textContent==='Edit');assert(edit);edit.listeners.click();
  assert.equal(site.value,'https://site2.test');assert.equal(user.value,'demo-2');assert.equal(pass.value,'');
  assert.equal(site.readOnly,true);assert.equal(user.readOnly,true);assert.equal(f.doc.activeElement,pass);
  await f.byText('Update').listeners.click();assert.equal(f.calls.length,0);
  pass.value='dummy replacement';await f.byText('Update').listeners.click();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[{url:'https://site2.test',username:'demo-2',password:'dummy replacement'}]);
  assert.equal(pass.value,'');assert.equal(site.readOnly,false);
  assert.equal(f.rows().length,2);
});
test('cancel password edit clears form without saving',async()=>{
  const f=fixture();await f.draw();f.search('site1.test');
  const edit=f.rows()[0].querySelectorAll('button').find(n=>n.textContent==='Edit');assert(edit);edit.listeners.click();
  f.input('Password').value='dummy';f.byText('Cancel').listeners.click();
  assert.equal(f.input('Password').value,'');assert.equal(f.input('Username or email (optional)').readOnly,false);assert.equal(f.calls.length,0);
});

test('password-only entries can be added and edited independently of named accounts',async()=>{
  const f=fixture({blank:true});await f.draw();
  const site=f.input('Site address (https://...)'),user=f.input('Username or email (optional)'),pass=f.input('Password');
  assert.equal(user.attrs['aria-label'],'Username or email (optional)');
  f.search('site2.test');
  assert.equal(f.rows().length,3);
  const blank=f.rows().find(n=>n.querySelector('b').title==='https://site2.test'&&n.querySelector('small').textContent==='Username or email: —');
  assert(blank);
  assert(f.rows().some(n=>n.querySelector('b').title==='https://site2.test'&&n.querySelector('small').textContent==='demo-2'));
  blank.querySelectorAll('button').find(n=>n.textContent==='Edit').listeners.click();
  assert.equal(user.value,'');assert.equal(user.readOnly,true);
  await f.byText('Update').listeners.click();assert.equal(f.calls.length,0);
  pass.value='dummy replacement';await f.byText('Update').listeners.click();
  assert.equal(f.calls[0].username,'');assert.equal(f.calls[0].url,'https://site2.test');
  assert.equal(f.rows().length,3);
  f.search('');site.value='new.test';pass.value='dummy new password';
  await f.byText('Add login').listeners.click();
  assert.equal(f.calls[1].username,'');assert.equal(f.calls[1].url,'https://new.test');
  f.search('new.test');assert.equal(f.rows().length,1);
  assert.equal(f.rows()[0].querySelector('small').textContent,'Username or email: —');
  assert.equal(pass.value,'');
});
