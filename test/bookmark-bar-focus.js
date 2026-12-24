'use strict';
// Regression for the real updateBar function in a minimal DOM focus model.
// A real Chromium keyboard/scroll pass is a separate validation gate.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(process.env.BOOKMARK_FIXTURE || path.resolve(__dirname, '../bookmarks-ui.js'), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('  function updateBar()');
const end = source.indexOf('\n  function manager(', start);
assert(start >= 0 && end > start);
function fixture(items) {
  const body = {}, outside = {}, document = { activeElement: body };
  function element(tag, props = {}) {
    return Object.assign({ tag, children: [], dataset: {}, hidden: false,
      append(...nodes) { this.children.push(...nodes); },
      contains(node) { return this === node || this.children.some(child => child.contains(node)); },
      replaceChildren() { if (this.contains(document.activeElement)) document.activeElement = body; this.children = []; },
      querySelectorAll(selector) { return this.children.flatMap(n => [...(selector === 'button' && n.tag === 'button' ? [n] : []), ...n.querySelectorAll(selector)]); },
      focus() { document.activeElement = this; }, setAttribute(){}, addEventListener(){} }, props);
  }
  const bar = element('div', {hidden: true});
  const el = (tag, props, ...children) => {const e=element(tag,props); e.append(...children); return e;};
  const context = vm.createContext({document,bar,mode:'real',settings:{bookmarksBar:true},favorites:items,
    syncCurrentPage(){}, el, button:(_text,_run,cls)=>element('button',{className:cls}), icon:()=>element('svg'), folderIcon:()=>element('svg'),
    letterTile:()=>element('span'), bindSavedLink(){}, T:x=>x,
    parent:item=>item.folderId||'', isFolder:item=>item.type==='folder', key:item=>item.type==='folder'?item.id:item.url});
  vm.runInContext('let lastItems;\n'+source.slice(start,end),context);
  context.updateBar();
  return {document,body,outside,bar,buttons:()=>bar.querySelectorAll('button'),
    redraw(next){context.favorites=next;context.updateBar();}};
}
const link = (url,title=url) => ({url,title});
const folder = (id,title) => ({type:'folder',id,title});
test('bookmark bar retains focused URL after reorder or rename; duplicate titles do not confuse identity',()=>{
  const f=fixture([link('https://a.test/','Same'),link('https://b.test/','Same'),folder('folder-1','Same')]);
  f.buttons()[2].focus();
  f.redraw([folder('folder-1','Renamed'),link('https://a.test/','Same'),link('https://b.test/','New')]);
  assert.equal(f.document.activeElement,f.buttons()[3]);
  assert.equal(f.document.activeElement.title,'https://b.test/');
  f.buttons()[1].focus();
  f.redraw([link('https://a.test/','Same'),folder('folder-1','Renamed again'),link('https://b.test/','New')]);
  assert.equal(f.document.activeElement,f.buttons()[2]);
});
test('removing the focused bookmark moves to the nearest surviving button, or home when empty',()=>{
  const f=fixture([link('https://a.test/'),link('https://b.test/'),link('https://c.test/')]);
  f.buttons()[2].focus();f.redraw([link('https://a.test/'),link('https://c.test/')]);
  assert.equal(f.document.activeElement,f.buttons()[2]);
  f.redraw([]);assert.equal(f.document.activeElement,f.buttons()[0]);
});
test('home stays focused and external focus is never stolen',()=>{
  const f=fixture([link('https://a.test/')]);f.buttons()[0].focus();f.redraw([link('https://b.test/')]);
  assert.equal(f.document.activeElement,f.buttons()[0]);
  f.document.activeElement=f.outside;f.redraw([link('https://c.test/')]);
  assert.equal(f.document.activeElement,f.outside);
});
