// Local mutation checks of the very predicates used by the native tests.
// No Electron instance needed; this is NOT a native Windows run.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm=require('node:vm');
const {test} = require('node:test');
function predicate(file,name,globals={}) {
  const src=fs.readFileSync(path.join(__dirname,file+'.js'),'utf8').replace(/\r\n/g,'\n');
  const from=src.indexOf('function '+name+'(');
  assert(from >= 0, name+' is present');
  const end=src.indexOf('\n}',from);
  assert(end > from);
  return vm.runInNewContext(src.slice(from,end+2)+'\n'+name,globals);
}
test('missing or enabled save buttons must fail, real pair must pass',()=>{
  let nodes=[];
  const check=predicate('saved-tabs','saveControls',{document:{querySelectorAll:()=>nodes}});
  assert.equal(check(true),false);
  nodes=[{textContent:'Save',disabled:true}]; assert.equal(check(true),false);
  nodes.push({textContent:'Save and close tabs',disabled:true}); assert.equal(check(true),true);
  nodes[0].disabled=false; assert.equal(check(true),false);
  nodes[1].disabled=false; assert.equal(check(false),true);
});
test('absent/empty/plaintext vault must fail, nonempty opaque fixture passes',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-mutation-'));
  try {
    const check=predicate('saved-tabs','vaultFilesClear',{fs,path});
    assert.equal(check(dir),false);
    fs.writeFileSync(path.join(dir,'vault.bin'),''); assert.equal(check(dir),false);
    fs.writeFileSync(path.join(dir,'vault.bin'),'movies'); assert.equal(check(dir),false);
    fs.writeFileSync(path.join(dir,'vault.bin'),Buffer.from([1,2,3,4])); assert.equal(check(dir),true);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
test('missing, duplicate, or unloaded expected tabs must fail',()=>{
  const tabs=[], urls=['https://example.test/a','https://example.test/b'];
  const check=predicate('many-tabs','expectedTabsLoaded',{tabs});
  assert.equal(check(urls),false);
  const tab=url=>({view:{isLoading:()=>false,getURL:()=>url}});
  tabs.push(tab(urls[0])); assert.equal(check(urls),false);
  tabs.push(tab(urls[1])); assert.equal(check(urls),true);
  tabs.push(tab(urls[0])); assert.equal(check(urls),false);
  tabs.pop(); tabs[1].view.isLoading=()=>true; assert.equal(check(urls),false);
});
test('idle IPC instrument must observe its positive control before passing',()=>{
  const check=predicate('many-tabs','idleQuestionsPass');
  assert.equal(check({control:0,asked:0}),false);
  assert.equal(check({control:2,asked:31}),false);
  assert.equal(check({control:2,asked:0}),true);
});
test('robot truncation, lost response and zero completed actions cannot pass',()=>{
  const check=predicate('robot','robotComplete');
  assert.equal(check(false,10,60,8),false);
  assert.equal(check(true,61,60,8),false);
  assert.equal(check(false,61,60,0),false);
  assert.equal(check(false,61,60,8),true);
});
test('strip cannot pass with no children, missing or reordered tabs',()=>{
  const a={}, b={}, tabs=[{tab:a},{tab:b}], tabsEl={children:[]};
  const check=predicate('link-tabs','stripAgrees',{tabs,tabsEl});
  assert.equal(check(),false);
  tabsEl.children=[a];assert.equal(check(),false);
  tabsEl.children=[b,a];assert.equal(check(),false);
  tabsEl.children=[a,b];assert.equal(check(),true);
});
test('look fixture requires all 28 nonpinned title/close controls',()=>{
  const tabs=[];
  const check=predicate('look-choices','nonPinnedTitlesAndClose',{tabs});
  assert.equal(check(),false);
  const t=()=>({pinned:false,tab:{querySelector:()=>({offsetWidth:100})}});
  tabs.push(...Array.from({length:28},t));assert.equal(check(),true);
  tabs[0].tab.querySelector=()=>({offsetWidth:0});assert.equal(check(),false);
});
