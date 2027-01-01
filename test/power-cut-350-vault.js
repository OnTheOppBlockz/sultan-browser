'use strict';
// Run the actual main.js vault functions with synthetic state in a new Node
// process: real encryption and file operations, no Electron/UI/physical disk cut.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict'),test=require('node:test');
const {spawnSync}=require('node:child_process'),replaceFile=require('../replace-file'),filterLists=require('../filter-lists');
const source=fs.readFileSync(require.resolve('../main.js'),'utf8');
const from=source.indexOf('let vaultBroken = false, vaultFrom'),to=source.indexOf('/* ====================== blocking',from);
assert.ok(from>=0&&to>from);
const state=(n)=>({favorites:[{url:'https://fixture.invalid/'+n,title:n}],logins:[{origin:'https://fixture.invalid',username:n,password:'synthetic-'+n}],savedTabs:[{name:n,tabs:[{url:'https://fixture.invalid/'+n}]}],
watchLater:[],videoPrefs:{},lastTabs:[],pinnedTabs:[],sidePanels:[],siteCookies:[],keptHistory:[],siteStorage:{},spaceData:[],myWallpaper:'',workspaceList:[],privateVideos:[],autofillData:{addresses:[],cards:[]},ownRules:[],syncData:null});
const selected=c=>JSON.parse(JSON.stringify({favorites:c.favorites,logins:c.logins,savedTabs:c.savedTabs}));
function open(dir){
  const c=vm.createContext({...state('empty'),fs,Buffer,crypto,replaceFile,filterLists,spaces:{read:x=>x},vaultKey:Buffer.alloc(32,7),userFile:n=>path.join(dir,n),syncSoon(){},console:{error(){}},notify(){},T:s=>s});
  vm.runInContext(source.slice(from,to),c);
  c.loadVault();return c;
}
function child(dir,cut){
  const c=open(dir);Object.assign(c,state('new'));
  const stage=path.join(dir,'vault.bin.tmp'),final=path.join(dir,'vault.bin'),prev=path.join(dir,'vault.prev.bin');
  const op=fs.openSync,w=fs.writeFileSync,fl=fs.fsyncSync,r=fs.renameSync;
  let fd;
  fs.openSync=function(p,...a){if(p===stage&&a[0]==='w'){if(cut==='open')process.exit(77);fd=op.call(this,p,...a);return fd}return op.call(this,p,...a)};
  fs.writeFileSync=function(file,data,...args){if(file===fd&&cut==='write'){w.call(this,file,data.subarray(0,19),...args);process.exit(77)}return w.call(this,file,data,...args)};
  fs.fsyncSync=function(file){const out=fl.call(this,file);if(file===fd&&cut==='flush')process.exit(77);return out};
  fs.renameSync=function(a,b){const out=r.call(this,a,b);if((cut==='rotate'&&b===prev)||(cut==='publish'&&b===final))process.exit(77);return out};
  c.saveVault();process.exit(0);
}
if(process.argv[2]==='--child')child(...process.argv.slice(3));
else for(const cut of ['open','write','flush','rotate','publish'])test('vault process stop '+cut,t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-vault-350-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const c=open(dir);Object.assign(c,state('old'));c.saveVault();
  const old=selected(c);
  const p=spawnSync(process.execPath,[__filename,'--child',dir,cut],{encoding:'utf8',timeout:10000});
  assert.equal(p.status,77,p.stderr);
  const restarted=open(dir),got=selected(restarted);
  assert.deepEqual(got,selected(cut==='rotate'||cut==='publish'?state('new'):state('old')));
  // Next normal save must remain readable after using a staged or previous copy.
  Object.assign(restarted,state('retry'));restarted.saveVault();
  assert.deepEqual(selected(open(dir)),selected(state('retry')));
});
