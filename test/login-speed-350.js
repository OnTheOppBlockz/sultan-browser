'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),{performance}=require('node:perf_hooks');
test('1000 logins: list, renderer search index, add, update, remove',()=>{
 const handles={},old=Module._load;
 const logins=Array.from({length:1000},(_,i)=>({origin:'https://site'+((i*7919)%1000)+'.invalid',username:'person'+i,password:i%3?'mock-secret-'+i:'shared',updated:i}));
 const ctx={mode:'real',vaultKey:Buffer.alloc(32),logins,loginsAllowed:()=>true,saveVault:()=>{},T:s=>s};
 try{Module._load=function(name,...args){return name==='electron'?{ipcMain:{handle:(n,f)=>handles[n]=f}}:old.call(this,name,...args)};require('../saved-logins')(ctx)}finally{Module._load=old}
 const event={},call=(name,data)=>handles['logins:'+name](event,data);
 const expected=logins.map(({origin,username})=>({origin,username})).sort((a,b)=>a.origin.localeCompare(b.origin)||a.username.localeCompare(b.username));
 const ms={list:[],search:[],add:[],update:[],remove:[]};
 const measure=(name,fn)=>{const start=performance.now(),ans=fn();ms[name].push(performance.now()-start);return ans};
 const source=require('node:fs').readFileSync(require.resolve('../ui-logins'),'utf8');
 const start=source.indexOf('  const collator =',source.indexOf('async function renderLogins'));const end=source.indexOf('  index();',start);
 assert.ok(start>0&&end>start);
 const build=Function('list','SULTAN_LANG','T','hostOf',source.slice(start,end)+';return next=>{list=next;index();return indexed;};');
 const refresh=build([],'en',s=>s,v=>new URL(v).hostname);
 for(let i=0;i<60;i++){
 const list=measure('list',()=>call('list'));assert.equal(list.length,1000);
 assert.deepEqual(list.map(({origin,username})=>({origin,username})),expected);
 assert.ok(list.every(l=>!('password' in l)));
 const found=measure('search',()=>refresh(list).filter(r=>r.search.includes('person42')));
 assert.equal(found.length,11);
 const item={url:'https://extra.invalid',username:'new',password:'fake-password'};
 assert.equal(measure('add',()=>call('save',item)).length,1001);
 assert.equal(measure('update',()=>call('save',{...item,password:'changed-fake-password'})).length,1001);
 assert.equal(call('reveal',{origin:item.url,username:item.username}),'changed-fake-password');
 assert.equal(measure('remove',()=>call('remove',{origin:item.url,username:item.username})).length,1000);
 }
 const initial=call('list');refresh(initial);
 const altered=initial.map((l,i)=>i===0?{...l,short:!l.short,sites:99}:l);
 const indexed=refresh(altered);
 const changed=indexed.find(r=>r.l.origin===altered[0].origin);
 assert.equal(changed.l,altered[0]);assert.match(changed.search,/same password on 99 sites/);
 for(const [name,values] of Object.entries(ms)){const v=values.slice(10).sort((a,b)=>a-b);console.log(name+' median='+v[25].toFixed(3)+'ms p95='+v[47].toFixed(3)+'ms');}
});
