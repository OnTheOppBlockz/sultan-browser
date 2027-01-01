'use strict';
// Supply real tagged source directories, e.g.
// SULTAN_LEGACY_DIR=/path/to/legacy node --test test/legacy-storage-350.js
// each subdirectory v3.1.0, v3.2.0, v3.3.0, v3.4.0 contains tagged source.
// Uses exact historical vault serializer, password/key-file and backup export
// handler/writer, real crypto and files; no Electron/native upgrade.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto'),Module=require('node:module');
const currentPasswords=require('../password'),currentKeys=require('../key-file'),replaceFile=require('../replace-file'),filterLists=require('../filter-lists'),bookmarks=require('../bookmarks');
const tags=['v3.1.0','v3.2.0','v3.3.0','v3.4.0'], legacy=process.env.SULTAN_LEGACY_DIR, pw='Sultan-synthetic-legacy-350';
const fixture=()=>({
  favorites:[{type:'folder',id:'f',title:'日本語'}, {title:'مرحبا 😀',url:'https://fixture.invalid/a',folderId:'f'}],
  logins:[{origin:'https://fixture.invalid',username:'üser',password:'synthetic-pass-😀',updated:1700000000000}],
  watchLater:[{title:'Film',url:'https://fixture.invalid/film',added:1700000000000}],
  videoPrefs:{'fixture.invalid':{rate:1.5,volume:0.6}},lastTabs:[{url:'https://fixture.invalid/a',title:'Tab'}],pinnedTabs:[{url:'https://fixture.invalid/pin',title:'Pin'}],
  sidePanels:[{url:'https://fixture.invalid/chat',title:'Chat'}],siteCookies:[],keptHistory:[],siteStorage:{},spaceData:{},myWallpaper:'',workspaceList:[{id:1,name:'Work'}],
  savedTabs:[{name:'Evening',at:1700000000000,tabs:[{url:'https://fixture.invalid/saved',title:'Saved'}]}],privateVideos:[],autofillData:{addresses:[],cards:[]},ownRules:[],syncData:null,
});
const SHA=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function extract(src,start,end){const a=src.indexOf(start),b=src.indexOf(end,a);assert.ok(a>=0&&b>a,start);return src.slice(a,b);}
const currentSource=fs.readFileSync(require.resolve('../main.js'),'utf8');
const mainVault=extract(currentSource,'let vaultBroken = false, vaultFrom','/* ====================== blocking');
const wa=currentSource.indexOf('function writeFileSafe(file, data) {'),wb=currentSource.indexOf('\n}',wa)+2;
assert.ok(wa>=0&&wb>wa);const writeSafe=vm.runInNewContext('('+currentSource.slice(wa,wb)+')',{fs,replaceFile});
function oldFixture(tag,dir){
  const at=path.resolve(legacy,tag);
  const pkg=JSON.parse(fs.readFileSync(path.join(at,'package.json'),'utf8'));assert.equal('v'+pkg.version,tag);
  const source=fs.readFileSync(path.join(at,'main.js'),'utf8'),bs=fs.readFileSync(path.join(at,'backup-sync.js'),'utf8');
  const oldPw=require(path.join(at,'password.js')), oldKeys=require(path.join(at,'key-file.js')), oldReplace=require(path.join(at,'replace-file.js')), oldFilters=require(path.join(at,'filter-lists.js'));
  const v=fixture(), key=crypto.randomBytes(32);
  const auth=oldPw.passwordRecord(pw,key);
  const authPath=path.join(dir,'auth.json');
  oldKeys.write(authPath,auth,(file,data)=>fs.writeFileSync(file,data));
  const encrypt=vm.runInNewContext('('+extract(source,'function encryptVault(key) {','\n\nlet saveWarned')+')',{...v,crypto,Buffer});
  const vaultPath=path.join(dir,'vault.bin');fs.writeFileSync(vaultPath,encrypt(key));
  const file=path.join(dir,'old.sultanbackup'),handlers={},ctx={...v,settings:{filterLists:[]},mode:'real',unlocked:{},vaultKey:key,fromUI:()=>true,readAuth:()=>auth};
  const context=vm.createContext({ctx,fs,crypto,Buffer,replaceFile:oldReplace,filterLists:oldFilters,matches:oldPw.matches,sealBackup:oldPw.sealBackup,
    LIMIT:50*1024*1024,TOO_LARGE:'Too large',failure:m=>Error(m),current:s=>s===ctx.unlocked,pickFile:async()=>file,recordBackupStatus:()=>{},
    ipcMain:{handle:(n,f)=>handlers[n]=f},Date});
  vm.runInContext(extract(bs,'function readBackup(file)','// Tests can set SULTAN_DIALOG_PATH'),context);
  vm.runInContext(extract(bs,"ipcMain.handle('backup:export'","ipcMain.handle('backup:import'"),context);
  return {at,ctx,v,key,file,authPath,vaultPath,export:()=>handlers['backup:export']({},pw),manifest:{main:SHA(source),backup:SHA(bs),password:SHA(fs.readFileSync(path.join(at,'password.js'))),keyFile:SHA(fs.readFileSync(path.join(at,'key-file.js')))}};
}
function normalized(x){return JSON.parse(JSON.stringify(x));}
function openCurrentVault(dir,key){
  const c=vm.createContext({...fixture(),fs,crypto,Buffer,replaceFile,filterLists,spaces:{read:x=>x||{}},vaultKey:key,userFile:n=>path.join(dir,n),syncSoon(){},console:{error(){}},notify(){},T:s=>s});
  vm.runInContext(mainVault,c);c.loadVault();return c;
}
function currentBackup(dir,file){
  const handlers={},c={favorites:[],logins:[],watchLater:[],videoPrefs:{},ownRules:[],savedTabs:[],syncData:null,
    autofillData:{addresses:[],cards:[]},settings:{filterLists:[]},workspaceList:[],sidePanels:[],pinnedTabs:[],mode:'real',unlocked:{},vaultKey:crypto.randomBytes(32),
    userFile:n=>path.join(dir,n),fromUI:()=>true,T:s=>s,isWebUrl:u=>/^https?:/.test(u),writeFileSafe:writeSafe,saveVault(){},takeFilters(){}};
  const electron={ipcMain:{handle:(n,f)=>handlers[n]=f},dialog:{showOpenDialog:async()=>({filePaths:[file]})}};
  const load=Module._load;
  try{
    Module._load=function(n,...a){if(n==='electron')return electron;if(n==='./extension-host')return ()=>({startExtensions(){}});return load.call(this,n,...a)};
    delete require.cache[require.resolve('../backup-sync')];delete require.cache[require.resolve('../folder-sync')];
    require('../backup-sync')(c);
  }finally{Module._load=load}
  return {c,restore:()=>handlers['backup:import']({},pw)};
}
for(const tag of tags)test('historical '+tag+' vault, key and backup -> 3.4.1',{skip:!legacy},async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-legacy-350-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const old=oldFixture(tag,dir),exported=await old.export();assert.equal(exported.ok,true,JSON.stringify(exported));
  assert.deepEqual(normalized(exported.counts),{favorites:1,logins:1,watchLater:1});
  const auth=currentKeys.read(old.authPath);assert.ok(auth);
  const quick=await currentPasswords.stretchAhead(pw,auth);assert.equal(currentPasswords.matches(auth,pw,quick.hash),true);
  const key=currentPasswords.unwrapKey(auth.wrap1||auth.wrap,auth.wrap1?quick.lock:currentPasswords.deriveVaultKey(pw,auth));
  assert.deepEqual(key,old.key);
  const c=openCurrentVault(dir,key);
  const keys=['favorites','logins','watchLater','videoPrefs','lastTabs','pinnedTabs','sidePanels','siteCookies','keptHistory','siteStorage','myWallpaper','workspaceList','privateVideos','autofillData','ownRules','syncData'];
  for(const name of keys)assert.deepEqual(normalized(c[name]),normalized(old.v[name]),name);
  assert.deepEqual(normalized(c.savedTabs),tag==='v3.1.0'?[]:old.v.savedTabs);
  c.saveVault();const again=openCurrentVault(dir,key);for(const name of keys.concat('savedTabs'))assert.deepEqual(normalized(again[name]),normalized(c[name]),name);
  const payload=currentPasswords.openBackup(pw,fs.readFileSync(old.file));
  assert.deepEqual(payload.favorites,old.v.favorites);assert.deepEqual(payload.logins,old.v.logins);assert.deepEqual(payload.watchLater,old.v.watchLater);
  const importer=currentBackup(dir,old.file),result=await importer.restore();assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.skippedCount,0);
  assert.deepEqual(bookmarks.tree(importer.c.favorites),bookmarks.tree(old.v.favorites));assert.deepEqual(importer.c.logins,old.v.logins);
  for(const name of ['watchLater','videoPrefs','sidePanels','pinnedTabs','workspaceList'])assert.deepEqual(importer.c[name],old.v[name],name);
  assert.deepEqual(importer.c.savedTabs,tag==='v3.1.0'?[]:old.v.savedTabs);
  const repeat=await importer.restore();assert.equal(repeat.ok,true);assert.equal(repeat.summary.new,0);assert.equal(repeat.summary.invalid,0);
  t.diagnostic(JSON.stringify({tag,sourceSHA256:old.manifest,authSHA256:SHA(fs.readFileSync(old.authPath)),backupSHA256:SHA(fs.readFileSync(old.file))}));
});
