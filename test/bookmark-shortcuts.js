'use strict';
// Model checks for bookmark-only moves and preserving the existing palette toggle.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {change}=require('../bookmarks');
const favorite={url:'https://example.invalid/',title:'Original',pic:'local-metadata',folderId:'',importToRoot:true};
const folder={type:'folder',id:'f',title:'Folder',folderId:''};
const items=[favorite,folder];
const moved=change(items,{op:'move',target:favorite.url,folderId:'f',title:'stale',url:'https://wrong.invalid/'});
assert.deepEqual(moved,[{...favorite,folderId:'f'},folder]);
assert.equal(items[0],favorite);
assert.deepEqual(change(moved,{op:'move',target:favorite.url,folderId:''}),items);
assert.equal(change(items,{op:'move',target:'f',folderId:''}),null);
assert.equal(change(items,{op:'move',target:favorite.url,folderId:'missing'}),null);
assert.equal(change(items,{op:'move',target:'missing',folderId:'f'}),null);
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const palette=read('palette.js'),ui=read('bookmarks-ui.js');
assert.match(ui,/row.addEventListener\('contextmenu'/);
assert.match(ui,/e.key === 'ContextMenu' \|\| \(e.shiftKey && e.key === 'F10'\)/);
assert.match(ui,/op: 'move', target: key\(currentItem\), folderId: dest.value/);
// Exercise the actual command generator and ranking function, not a copied
// implementation. The UI shell globals are inert; only settings are mutable.
const settingsSource=read('ui-settings.js');
const TOGGLES=vm.runInNewContext(settingsSource.slice(settingsSource.indexOf('const TOGGLES'),settingsSource.indexOf('async function saveSetting'))+'\nTOGGLES',{T:s=>s});
const state={bookmarksBar:false},writes=[];
const ctx=vm.createContext({mode:'real',T:s=>s,TOGGLES,QUICK_SWITCHES:[TOGGLES.find(t=>t[0]==='bookmarksBar')],
  settings:state,toolbarEditor:{open(){}},SETTINGS_PAGES:{bookmarks:'Bookmarks'},SIDEBAR_ITEMS:[],tabs:[],favorites:[],history:[],
  menuEntries(cb){cb('Favorites','Ctrl+D',()=>{});},saveSetting:async patch=>{writes.push({...patch});Object.assign(state,patch);return true;},sound(){}});
vm.runInContext(palette.replace('return { open, close };','return { open, close, commands, score };')+'\nthis.api=commandPaletteImpl;',ctx);
(async()=>{
 const items=ctx.api.commands(),find=()=>items.filter(x=>x.id==='toggle:bookmarksBar');
 assert.equal(find().length,1,'no duplicate toggle even if present in quick switches');
 for(const q of ['bookmarks bar','show bookmarks bar','hide bookmarks bar','toggle bookmarks bar','favorites bar']){
   const ranked=items.map(x=>{const label=ctx.api.score(x.label,q);return {x,rank:label<=2?label:Math.min(label,2+ctx.api.score(x.extra,q))};}).sort((a,b)=>a.rank-b.rank);
   assert.equal(ranked[0].x.id,'toggle:bookmarksBar',q+' must select the toggle first');
 }
 const item=find()[0];assert.equal(item.checked(),false);assert.equal(await item.run(),true);assert.equal(item.checked(),true);
 assert.equal(await item.run(),true);assert.equal(item.checked(),false);
 assert.deepEqual(writes,[{bookmarksBar:true},{bookmarksBar:false}]);
 ctx.mode='decoy';assert.equal(ctx.api.commands().some(x=>x.id==='toggle:bookmarksBar'),false);
 console.log('PASS bookmark move model, real palette command and ranking model, context bindings; native UI NOT RUN.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
