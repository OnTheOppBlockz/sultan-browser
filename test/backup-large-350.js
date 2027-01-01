'use strict';
// Node component tests with real filesystem and crypto; not an Electron or physical power-loss test.
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), crypto=require('node:crypto'), Module=require('node:module');
const vm=require('node:vm');
const replaceFile=require('../replace-file'), keyFile=require('../key-file'), sync=require('../sync'), unfinished=require('../unfinished'), passwords=require('../password');
const fault=code=>Object.assign(new Error('simulated storage failure'),{code});
const root=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-storage-350-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
// Exercise real shared file writer without starting Electron or the password UI.
const main=fs.readFileSync(require.resolve('../main.js'),'utf8');
const start=main.indexOf('function writeFileSafe(file, data) {');
const end=main.indexOf('\n}',start)+2;
assert.ok(start>=0&&end>start);
const writeSafe=vm.runInNewContext('('+main.slice(start,end)+')',{fs,replaceFile});
function storage(t){
  const dir=root(t), file=path.join(dir,'backup.sultanbackup'), folder=path.join(dir,'cloud');
  fs.mkdirSync(folder);
  const pw='synthetic-password', salt='9'.repeat(32);
  const auth={salt,hash:crypto.scryptSync(pw,Buffer.from(salt,'hex'),64,{N:16384,r:8,p:1,maxmem:256*1024*1024}).toString('hex')};
  const ctx={unlocked:{},mode:'real',vaultKey:crypto.randomBytes(32),vaultBroken:false,fromUI:()=>true,T:s=>s,
    userFile:n=>path.join(dir,n),readAuth:()=>auth,writeFileSafe:writeSafe,settings:{filterLists:[]},favorites:[],
    logins:[],watchLater:[],ownRules:[],videoPrefs:{},autofillData:{addresses:[],cards:[]},sidePanels:[],pinnedTabs:[],workspaceList:[],savedTabs:[],
    syncData:null,privateVideos:[],loginsAllowed:()=>true,unfinished:unfinished(()=>path.join(dir,'unfinished.json')),isWebUrl:u=>/^https?:/.test(u),saveVault(){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',ctx.vaultKey,iv);const body=Buffer.concat([c.update(JSON.stringify({favorites:ctx.favorites,logins:ctx.logins})),c.final()]);writeSafe(path.join(dir,'fixture-state.bin'),Buffer.concat([iv,c.getAuthTag(),body]))},takeFilters(){}};
  const handlers={},electron={ipcMain:{handle:(n,fn)=>handlers[n]=fn},dialog:{showSaveDialog:async()=>({filePath:file}),showOpenDialog:async()=>({filePaths:[file]})},app:{getPath:()=>dir}};
  const load=Module._load; let api;
  try {
    Module._load=function(n,...args){if(n==='electron')return electron;if(n==='./extension-host')return ()=>({startExtensions(){}});return load.call(this,n,...args)};
    delete require.cache[require.resolve('../backup-sync')];delete require.cache[require.resolve('../folder-sync')];
    api=require('../backup-sync')(ctx);

  } finally {Module._load=load}
  return {dir,file,folder,pw,ctx,handlers,api,export:()=>handlers['backup:export']({},pw),restore:()=>handlers['backup:import']({},pw)};
}


const model=require('../bookmarks');
const words=['Grüße','日本語','😀','עברית','العربية','Zürich','Český','Ελληνικά','한글','नमस्ते'];
const make=()=>{
  const folders=[];
  for(let i=0;i<20;i++)folders.push({type:'folder',id:'folder-'+i,title:words[i%10]+' '+i,folderId:i<10?'':'folder-'+(i%10)});
  const favorites=folders.concat(Array.from({length:5000},(_,i)=>({title:i===4999?'長'.repeat(198)+'😀':words[i%10]+' favorite '+i,url:'https://fixture-'+i+'.invalid/'+(i===4999?'n'.repeat(3000):encodeURIComponent(words[i%10])),folderId:'folder-'+(i%20)})));
  const logins=Array.from({length:1000},(_,i)=>({origin:'https://login-'+i+'.invalid',username:i===999?'ع'.repeat(198)+'😀':words[i%10]+' user '+i,password:i===999?'p'.repeat(498)+'😀':'synthetic-'+words[i%10]+'-'+i,updated:1700000000000+i}));
  return {favorites,logins};
};
const canonical=(favorites)=>model.tree(favorites);
const loginOrder=xs=>[...xs].sort((a,b)=>a.origin.localeCompare(b.origin));
const content=c=>({favorites:canonical(c.favorites),logins:loginOrder(c.logins)});
function count(result,counts){
  assert.equal(result.ok,true,JSON.stringify(result));assert.deepEqual(result.summary,counts);assert.equal(result.skippedCount,0);
}
test('5000 favorites + 1000 logins: encrypted export, empty and populated double-restore',async t=>{
  const f=storage(t),c=f.ctx,source=make();
  c.favorites=structuredClone(source.favorites);c.logins=structuredClone(source.logins);
  const wanted=content(c),exported=await f.export();
  assert.equal(exported.ok,true,JSON.stringify(exported));assert.deepEqual(exported.counts,{favorites:5000,logins:1000,watchLater:0});
  const encrypted=fs.readFileSync(f.file);assert.ok(!encrypted.includes(Buffer.from('synthetic-')));assert.ok(!encrypted.includes(Buffer.from('fixture-')));
  const payload=passwords.openBackup(f.pw,encrypted);
  assert.deepEqual(payload.favorites,source.favorites);assert.deepEqual(payload.logins,source.logins);
  c.vaultKey=crypto.randomBytes(32);c.favorites=[];c.logins=[];
  let r=await f.restore();count(r,{new:6020,same:0,different:0,full:0,invalid:0});
  assert.equal(r.added.favorites,5000);assert.equal(r.added.logins,1000);assert.deepEqual(content(c),wanted);
  r=await f.restore();count(r,{new:0,same:6020,different:0,full:0,invalid:0});assert.deepEqual(content(c),wanted);
  // A populated destination already has half the entries and all folder paths,
  // plus extras and two locally changed entries that must not be overwritten.
  c.vaultKey=crypto.randomBytes(32);
  c.favorites=structuredClone(source.favorites.slice(0,20+2500));
  c.logins=structuredClone(source.logins.slice(0,500));
  c.favorites[20].title='Local favorite';c.logins[0].password='local-synthetic';
  c.favorites.push({title:'own extra',url:'https://local-extra.invalid/'});
  c.logins.push({origin:'https://local-extra.invalid',username:'local',password:'mine',updated:1700000000001});
  r=await f.restore();count(r,{new:3000,same:3018,different:2,full:0,invalid:0});
  assert.equal(r.added.favorites,2500);assert.equal(r.added.logins,500);
  assert.equal(c.favorites.filter(f=>f.url).length,5001);assert.equal(c.logins.length,1001);
  assert.equal(new Set(c.favorites.filter(f=>f.url).map(f=>f.url)).size,5001);
  assert.equal(new Set(c.logins.map(l=>JSON.stringify([l.origin,l.username]))).size,1001);
  assert.equal(c.favorites.find(x=>x.url===source.favorites[20].url).title,'Local favorite');
  assert.equal(c.logins.find(x=>x.origin===source.logins[0].origin).password,'local-synthetic');
  const byUrl=new Map(c.favorites.filter(f=>f.url).map(f=>[f.url,f]));
  const sourceNames=new Map(source.favorites.filter(f=>f.type==='folder').map(f=>[f.id,f.title]));
  const destinationNames=new Map(c.favorites.filter(f=>f.type==='folder').map(f=>[f.id,f.title]));
  for(const [i,b] of source.favorites.slice(20).entries()){
    const item=byUrl.get(b.url);assert.ok(item,b.url);assert.equal(item.title,i===0?'Local favorite':b.title);
    assert.equal(destinationNames.get(item.folderId),sourceNames.get(b.folderId));
  }
  const byLogin=new Map(c.logins.map(l=>[JSON.stringify([l.origin,l.username]),l]));
  for(const [i,l] of source.logins.entries()){
    const item=byLogin.get(JSON.stringify([l.origin,l.username]));assert.ok(item);
    assert.equal(item.password,i===0?'local-synthetic':l.password);assert.equal(item.updated,l.updated);
  }
  const snapshot=content(c);r=await f.restore();count(r,{new:0,same:6018,different:2,full:0,invalid:0});
  assert.deepEqual(content(c),snapshot);
  // Reopen the persisted synthetic vault fixture with its distinct profile key.
  const raw=fs.readFileSync(path.join(f.dir,'fixture-state.bin')),d=crypto.createDecipheriv('aes-256-gcm',c.vaultKey,raw.subarray(0,12));
  d.setAuthTag(raw.subarray(12,28));const persisted=JSON.parse(Buffer.concat([d.update(raw.subarray(28)),d.final()]));
  assert.deepEqual(content(persisted),snapshot);
});
