// Execute the actual bookmark editor key handler, not a second implementation.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.BOOKMARK_UI_FIXTURE||path.resolve(__dirname,'../bookmarks-ui.js'),'utf8').replace(/\r\n/g,'\n');
const handlers=[...src.matchAll(/      editor\.onkeydown = (e => \{\n[\s\S]*?\n      \});/g)];
assert.equal(handlers.length,1,'exactly one editor handler');
function replay(key,isComposing,tagName='INPUT'){
  const calls={cancel:0,save:0,stop:0,prevent:0};
  const context={cancel:()=>calls.cancel++,save:{click:()=>calls.save++}};
  const handle=vm.runInNewContext('('+handlers[0][1]+')',context);
  handle({key,isComposing,target:{tagName},stopPropagation:()=>calls.stop++,preventDefault:()=>calls.prevent++});
  return calls;
}
const idle={cancel:0,save:0,stop:0,prevent:0};
test('composed Escape preserves editor and passes through',()=>assert.deepEqual(replay('Escape',true),idle));
test('composed Enter preserves editor and passes through',()=>assert.deepEqual(replay('Enter',true),idle));
test('ordinary Escape cancels and stops propagation',()=>assert.deepEqual(replay('Escape',false),{cancel:1,save:0,stop:1,prevent:0}));
test('ordinary Enter saves input, but not select or button',()=>{
  assert.deepEqual(replay('Enter',false),{cancel:0,save:1,stop:0,prevent:1});
  assert.deepEqual(replay('Enter',false,'SELECT'),idle);
  assert.deepEqual(replay('Enter',false,'BUTTON'),idle);
});
