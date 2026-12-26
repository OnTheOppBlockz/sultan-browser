'use strict';
// Node-only checks of actual palette command builder and recency, no browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.argv[2]||path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'palette.js'),'utf8');
const ctx={URL,mode:'real',T:x=>x,settings:{},TOGGLES:[['keepHistory','Keep history','Remember visited pages'],['adblock','Block ads','Stop trackers']],
 QUICK_SWITCHES:[['adblock','Block ads']],SIDEBAR_ITEMS:[['favs','btn-favs','Favorites']],
 SETTINGS_PAGES:{look:'Look and feel',privacy:'Privacy and blocking',lock:'Lock and wipe',hiding:'Hiding',tabs:'Tabs and interface',shortcuts:'Shortcuts',language:'Language and writing',video:'Video and sound',downloads:'Downloads',bookmarks:'Bookmarks',about:'About'},
 tabs:[{id:1,title:'Example tab',url:'https://example.test',tab:{querySelector:()=>null}},
 {id:2,title:'Second open tab',url:'https://example.test/',tab:{querySelector:()=>null}}],
 favorites:[{title:'Same as open tab',url:'https://example.test/'},{title:'Favorite',url:'https://favorite.test'}],
 history:[{title:'Duplicate favorite',url:'https://favorite.test/',at:2},{title:'Older visit',url:'https://visited.test',at:1}],
 toolbarEditor:{open(){}},inWs:()=>true,tabUrl:t=>t.url,knownTabUrl:t=>t.url,
 limiterLast:{},newTab:()=>{},activate:()=>{},saveSetting:async()=>true,sound(){},
 menuEntries:fn=>['New tab','Reopen closed tab','Command palette','Page snapshot','History','Favorites','Settings','Saved logins'].forEach(label=>fn(label,'',()=>{})),
 document:{getElementById:()=>({click(){ctx.opened=true}}),querySelector:selector=>({click(){ctx.chosen=selector}})}
};
vm.runInNewContext(source.replace('return { open, close };','return { open, close, commands, score, fold, remember:typeof remember==="undefined"?null:remember, recentRank:typeof recentRank==="undefined"?null:recentRank };')+'\nthis.palette=commandPaletteImpl;',ctx);
const p=ctx.palette,items=p.commands();
assert.equal(items.filter(x=>x.title==='Block ads').length,1);
assert.equal(items.filter(x=>x.title==='Command palette').length,0);
assert.equal(items.filter(x=>x.title==='Tab sleep').length,0);
assert.equal(items.filter(x=>x.group==='Search in open tabs').length,2,'distinct open tab IDs stay switchable');
assert.equal(items.filter(x=>x.savedUrl).length,3,'saved links deduplicate within and across sources; switching a tab is a distinct action');
assert.ok(items.some(x=>x.savedUrl==='https://favorite.test/'));
assert.ok(!items.some(x=>x.title==='Duplicate favorite'));
const rank=(item,q)=>{const label=p.score(item.label,q);return label<=2?label:Math.min(label,2+p.score(item.extra,q));};
for(const [query,id] of [['screenshot','menu:Page snapshot'],['undo','menu:Reopen closed tab'],['trackers','toggle:adblock'],['theme','settings-page:look'],['passwords','menu:Saved logins']]){
 const row=items.find(x=>x.id===id);assert(row,id);assert(Number.isFinite(rank(row,query)),query);
}
for(const id of Object.keys(ctx.SETTINGS_PAGES)) assert(items.some(x=>x.id==='settings-page:'+id),id);
items.find(x=>x.id==='settings-page:look').run();assert(ctx.opened);assert.equal(ctx.chosen,'.settings-nav [data-category="look"]');
const a=items.find(x=>x.id==='menu:New tab'),b=items.find(x=>x.id==='menu:Page snapshot');
p.remember(a);p.remember(b);p.remember(a);
assert.equal(p.recentRank(a),0);assert.equal(p.recentRank(b),1);
p.remember(items.find(x=>x.savedUrl));assert.equal(p.recentRank(a),0);
ctx.mode='decoy';const decoy=p.commands();assert.ok(!decoy.some(x=>x.id?.startsWith('settings-page:')||x.savedUrl));
console.log('PASS command aliases, 11 settings pages, URL deduplication, separate switchable tabs, recent command IDs and decoy scope.');
