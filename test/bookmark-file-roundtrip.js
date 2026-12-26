// Run: node --test test/bookmark-file-roundtrip.js
// All fixtures generated in memory; no personal history or bookmarks.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { performance } = require('node:perf_hooks');
const model = require(process.env.BOOKMARK_SOURCE || '../bookmarks');
const folder=(name,children)=>({type:'folder',name,children});
const link=(name,url)=>({type:'url',name,url});
const json=nodes=>JSON.stringify({roots:{bookmark_bar:folder('Bookmarks bar',nodes)}});
const pair=[folder('Notes & 東京',[link('One','https://one.test/')]),
  link('Between','https://between.test/'),folder('Notes & 東京',[link('اثنان','https://two.test/')])];
const names=nodes=>nodes.map(n=>n.name);
test('same-name siblings retain position, distinct children and repeat-import identity',()=>{
  const text=json(pair);
  const first=model.merge([],model.read(text),'Imported');
  const bar=model.tree(first.items)[0].children[0];
  assert.deepEqual(names(bar.children),['Notes & 東京','Between','Notes & 東京']);
  assert.deepEqual(names(bar.children[0].children),['One']);
  assert.deepEqual(names(bar.children[2].children),['اثنان']);
  assert.equal(first.added,3);
  assert.equal(model.merge(first.items,model.read(text),'Imported').items,first.items);
  const appended=model.merge(first.items,model.read(json([pair[0],pair[1],
    folder(pair[2].name,[...pair[2].children,link('Three','https://three.test/')])])),'Imported');
  assert.equal(appended.added,1);
  assert.deepEqual(names(model.tree(appended.items)[0].children[0].children[2].children),['اثنان','Three']);
});
test('existing same-name folders receive their own distinct new links without disturbing existing records',()=>{
  const items=[{type:'folder',id:'a',title:'Same'},{type:'folder',id:'b',title:'Same'},
    {title:'Existing A',url:'https://existing-a.test/',folderId:'a'},
    {title:'Existing B',url:'https://existing-b.test/',folderId:'b'}];
  const result=model.merge(items,[folder('Same',[link('A','https://a.test/')]),folder('Same',[link('B','https://b.test/')])]);
  assert.deepEqual(result.items.slice(0,4),items);
  assert.equal(result.items.find(x=>x.url==='https://a.test/').folderId,'a');
  assert.equal(result.items.find(x=>x.url==='https://b.test/').folderId,'b');
});
test('generated Chromium JSON: 10,000 URLs, Unicode, duplicate URLs and non-web links',()=>{
  const nodes=Array.from({length:100},(_,i)=>folder('Batch',Array.from({length:100},(_,j)=>link('東京 & كتاب '+j,'https://example.test/'+i+'/'+j))));
  nodes.push(link('Duplicate','https://EXAMPLE.test/0/0'),link('Local','file:///dummy'),link('Script','javascript:void(0)'));
  const t=performance.now();
  const result=model.merge([],model.read(json(nodes)),'Imported');
  const elapsed=performance.now()-t;
  assert.equal(result.added,10000);
  assert.equal(model.tree(result.items)[0].children[0].children.length,100);
  assert.equal(model.merge(result.items,model.read(json(nodes)),'Imported').items,result.items);
  const exportText=model.html(result.items,'Bookmarks');
  assert.equal((exportText.match(/<DT><A /g)||[]).length,10000);
  assert(exportText.includes('東京 &amp; كتاب'));assert(!exportText.includes('javascript:'));assert(!exportText.includes('file:///'));
  console.log('10,000 generated JSON links, read+merge ms:',elapsed.toFixed(2));
});
let parse5=true;try{require.resolve('parse5');}catch{parse5=false;}
test('generated Netscape variants (Chrome/Edge/Firefox/Opera/Safari style) round-trip same-name folders', {skip:!parse5&&'parse5 not installed'},()=>{
  // The format is shared, with different optional HTML attributes and syntax.
  const formats=[
    ['Chrome','<DL><p>','<DT><H3 ADD_DATE="1">','<DT><A ADD_DATE="1" HREF="'],
    ['Edge','<dl><p>','<dt><h3>','<dt><a href="'],
    ['Firefox','<DL><p>','<DT><H3 PERSONAL_TOOLBAR_FOLDER="true">','<DT><A HREF="'],
    ['Opera','<DL>','<DT><H3>','<DT><A HREF="'],
    ['Safari','<DL><p>','<DT><H3>','<DT><A HREF="'],
  ];
  for(const [name,dl,h3,a] of formats){
    const text='<!DOCTYPE NETSCAPE-Bookmark-file-1>'+dl+h3+'Same</H3>'+dl+a+'https://one.test/">One</A></DL>'+h3+'Same</H3>'+dl+a+'https://two.test/">Two &amp; 東京</A></DL></DL>';
    const result=model.merge([],model.read(text));
    assert.deepEqual(names(model.tree(result.items)),['Same','Same'],name);
    assert.deepEqual(model.tree(model.merge([],model.read(model.html(result.items,'Bookmarks'))).items),model.tree(result.items),name);
  }
  assert.throws(()=>model.read('<DL><DT><A HREF="https://partial.test/">Cut'),model.ImportError);
});
