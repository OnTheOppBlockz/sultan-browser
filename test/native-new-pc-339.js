'use strict';
// PART=1 seeds a disposable old PC. PART=2 exports. PART=3 uses ONLY the backup and
// its password in a new profile (wrong password, truncated file, import, lock/unlock).
// PART=4 restarts the new PC and restores again. Never point at a real profile.
// Share the native loopback fixture and deadline with native-upgrade-339.js.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const h=require('./native-upgrade-339');
const {password,newPassword,part}=h;
const transfer=['favorites','logins','watchLater','videoPrefs','ownRules','autofill','sidePanels','pinnedTabs','workspaces','savedTabs'];
// A backup preserves records, not its source PC's internal workspace/favorite IDs.
function normalized(data){
  const w=new Map((data.workspaces||[]).map(x=>[x.id,x.name+'|'+!!x.own]));
  const folders=new Map(data.favorites.filter(f=>f.type==='folder').map(f=>[f.id,f]));
  const parentOf=f=>{const out=[];for(let id=f.folderId;id;){const parent=folders.get(id);assert(parent,'missing bookmark parent');assert(out.length<100,'bookmark cycle');out.unshift(parent.title);id=parent.folderId;}return out;};
  const favorites=data.favorites.map(f=>({type:f.type||'url',title:f.title,url:f.url,parent:parentOf(f)})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return {favorites,logins:data.logins,watchLater:data.watchLater,videoPrefs:data.videoPrefs,ownRules:data.ownRules,autofill:data.autofill,sidePanels:data.sidePanels,
    pinnedTabs:data.pinnedTabs.map(({url,title,ws})=>({url,title,scope:ws?w.get(ws):'Main'})).sort((a,b)=>a.scope.localeCompare(b.scope)),workspaces:data.workspaces.map(({name,own})=>({name,own:!!own})),savedTabs:data.savedTabs};
}
function compare(source,target){const a=normalized(source),b=normalized(target);for(const field of transfer)assert.deepEqual(b[field],a[field],field+' transfer');}
function noSourceHistory(data,base){assert(!data.history.some(h=>h.url===base+'/login/shared'),'history must not transfer');assert.equal(data.privateVideos.length,0,'private media must not transfer');assert.equal(data.wallpaper,'','custom wallpaper excluded');assert.equal(data.sync,null,'sync config excluded');assert(!data.siteCookies.some(c=>c.name==='account'),'source cookie excluded');assert(!Object.values(data.spaces||{}).some(s=>s.cookies.some(c=>c.name==='account')),'isolated source cookie excluded');}
async function settingsPanel(shell){
  await shell.evaluate(async()=>{settings=await window.sultan.setSettings({settingsCategory:'lock'});openPanel('settings','Settings',renderSettings);});
  await h.sleep(950);
}
async function uiBackup(shell,restore,pw){
  await settingsPanel(shell);
  return shell.evaluate(async(restore,pw)=>{
    const btn=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===(restore?'Restore from backup…':'Export backup…'));
    if(!btn)throw Error('backup button missing');const area=btn.closest('.add-login');const input=area.querySelector('input[type=password]');const status=area.nextElementSibling;input.value=pw;btn.click();
    const end=Date.now()+10000;while(btn.disabled&&Date.now()<end)await new Promise(r=>setTimeout(r,50));if(btn.disabled)throw Error('backup dialog did not finish');return status.textContent;
  },restore,pw);
}
async function status(shell){return shell.evaluate(async()=>({init:await window.sultan.init(),saved:await window.sultan.savedTabsList(),logins:await window.sultan.loginsList(),later:await window.sultan.laterList(),filters:await window.sultan.filters(),videos:await window.sultan.videosList(),af:await window.sultan.autofillList(),look:visual.shellTheme}));}
function stable(s){return {favorites:s.init.favorites,logins:s.logins,later:s.later,filters:s.filters,saved:s.saved,videos:s.videos,af:s.af,pins:s.init.pinned,workspaces:s.init.workspaces,wallpaper:s.init.wallpaper};}
async function checkRestored(shell,base,source){
  const s=await status(shell);assert.equal(s.init.mode,'real');assert.equal(s.init.vaultProblem,false);
  assert(s.init.favorites.some(f=>f.url===base+'/favorite'));assert(s.logins.some(l=>l.origin===base&&l.username==='fixture-user'));assert(s.saved.some(t=>t.name==='Test group'));
  assert(s.filters.rules.includes('||synthetic-ad.invalid^'));assert(s.filters.lists.includes(base+'/fixture-list.txt'));assert.equal(s.videos.length,0);assert.equal(s.init.wallpaper,'');
  assert.notEqual(s.init.settings.panicKey,'CommandOrControl+Alt+F9');assert.notEqual(s.init.settings.pageFilter,'mono');assert.notEqual(s.look,'light');
  const own=s.init.workspaces.find(w=>w.name==='Work'&&w.own);assert(own,'restored own space');
  assert(s.init.pinned.some(p=>p.url===base+'/pin'&&!p.ws));assert(s.init.pinned.some(p=>p.url===base+'/pin'&&p.ws===own.id));
  const visible=await shell.evaluate(()=>tabs.filter(t=>t.pinned).map(t=>({url:tabUrl(t),ws:t.space||0})));assert(visible.some(t=>t.url===base+'/pin'&&t.ws===0));assert(visible.some(t=>t.url===base+'/pin'&&t.ws===own.id),'UI scoped pin');
  await h.signed(shell,base,0,'');await h.signed(shell,base,own.id,'');
  return s;
}
function oracleOnly(){
  const sample={favorites:[{url:'https://fixture.invalid',title:'a'}],logins:[{password:'synthetic'}],watchLater:[{url:'https://fixture.invalid/later'}],videoPrefs:{site:{rate:2}},ownRules:['||fixture.invalid^'],autofill:{cards:[{number:'test'}],addresses:[]},sidePanels:[{url:'https://fixture.invalid/panel'}],pinnedTabs:[{ws:7,url:'https://fixture.invalid',title:'pin'}],workspaces:[{id:7,name:'Work',own:true}],savedTabs:[{name:'set',tabs:[{url:'https://fixture.invalid'}]}]};
  const same=structuredClone(sample);same.workspaces[0].id=2;same.pinnedTabs[0].ws=2;compare(sample,same);
  for(const key of transfer){const bad=structuredClone(same);if(Array.isArray(bad[key]))bad[key]=[];else bad[key]={};assert.throws(()=>compare(sample,bad),undefined,'missing '+key+' must fail');}
  console.log('PASS field comparison, workspace ID remapping and ten loss mutations (no Electron)');
}
// Production backup IPC, authenticated bytes, real file I/O and merge; the Electron picker,
// vault save and application state are test doubles. This is separate from native acceptance.
async function modelOnly(){
  const vm=require('node:vm'),crypto=require('node:crypto'),local=require('node:module').createRequire(path.join(h.ROOT,'backup-sync.js'));
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-339-model-')),file=path.join(folder,'fixture.sultanbackup'),oldEnv=process.env.SULTAN_DIALOG_PATH;process.env.SULTAN_DIALOG_PATH=file;
  try{
    const keys=local('./password'),auth=keys.makeRecord(password),sourceText=fs.readFileSync(path.join(h.ROOT,'backup-sync.js'),'utf8'),afText=fs.readFileSync(path.join(h.ROOT,'page-services.js'),'utf8');
    const {AF_ADDRESS,cleanAutofill}=vm.runInThisContext('(function(crypto){'+afText.slice(afText.indexOf('const AF_ADDRESS ='),afText.indexOf('const autofillView ='))+';return {AF_ADDRESS,cleanAutofill}})')(crypto);
    function create(data={}){const handlers={},ctx={mode:'real',vaultKey:true,unlocked:{},fromUI:()=>true,isWebUrl:u=>/^https?:\/\//.test(u),settings:{filterLists:[]},favorites:[],logins:[],watchLater:[],videoPrefs:{},ownRules:[],autofillData:{addresses:[],cards:[]},sidePanels:[],pinnedTabs:[],workspaceList:[],savedTabs:[],syncData:null,readAuth:()=>auth,userFile:n=>path.join(folder,n),writeFileSafe:(p,b)=>fs.writeFileSync(p,b),saveVault:()=>ctx.saves++,saves:0,AF_ADDRESS,cleanAutofill,takeFilters:()=>{},...data};
      const module={exports:{}},req=n=>n==='electron'?{app:{},ipcMain:{handle:(k,v)=>handlers[k]=v},dialog:{}}:['./extension-host','./folder-sync'].includes(n)?()=>({}):local(n);
      vm.runInThisContext('(function(require,module,exports){'+sourceText+'\n})')(req,module,module.exports);module.exports(ctx);return {ctx,handlers};}
    const u='https://synthetic.invalid/',old=create({favorites:[{type:'folder',id:'folder',title:'Folder',folderId:''},{url:u,title:'Bookmark',folderId:'folder'}],logins:[{origin:u,username:'test',password:'synthetic only',updated:123}],watchLater:[{url:u,title:'Watch',added:123}],videoPrefs:{'synthetic.invalid':{rate:1.75,volume:0.25,zoom:1.5}},ownRules:['||ad.invalid^'],settings:{filterLists:['https://synthetic.invalid/list.txt'],privateSetting:true},autofillData:{addresses:[cleanAutofill('address',{id:'fixture1',name:'Test'})],cards:[cleanAutofill('card',{id:'fixture2',name:'Test',number:'4111111111111111',expMonth:4,expYear:2099})]},sidePanels:[{url:u,title:'Panel'}],pinnedTabs:[{url:u,title:'Main'},{url:u,title:'Own',ws:9}],workspaceList:[{id:9,name:'Work',own:true}],savedTabs:[{name:'Saved',at:123,tabs:[{url:u,title:'Tab',active:true}]}],history:[{url:u}],privateVideos:[{id:'synthetic'}],siteCookies:[{name:'secret'}],wallpaper:'excluded'});
    const view=ctx=>({favorites:ctx.favorites,logins:ctx.logins,watchLater:ctx.watchLater,videoPrefs:ctx.videoPrefs,ownRules:ctx.ownRules,autofill:ctx.autofillData,sidePanels:ctx.sidePanels,pinnedTabs:ctx.pinnedTabs,workspaces:ctx.workspaceList,savedTabs:ctx.savedTabs});
    assert((await old.handlers['backup:export']({},password)).ok);const original=fs.readFileSync(file),data=keys.openBackup(password,original);
    for(const k of ['history','siteCookies','privateVideos','wallpaper','settings','sync','lastTabs','spaces'])assert(!Object.hasOwn(data,k),'excluded '+k);
    const fresh=create(),empty=structuredClone(view(fresh.ctx));assert.equal((await fresh.handlers['backup:import']({},'wrong')).ok,false);assert.deepEqual(view(fresh.ctx),empty);assert.equal(fresh.ctx.saves,0);
    fs.writeFileSync(file,original.subarray(0,Math.floor(original.length/2)));assert.equal((await fresh.handlers['backup:import']({},password)).ok,false);assert.deepEqual(view(fresh.ctx),empty);assert.equal(fresh.ctx.saves,0);fs.writeFileSync(file,original);
    assert((await fresh.handlers['backup:import']({},password)).ok);compare(view(old.ctx),view(fresh.ctx));assert.deepEqual(fresh.ctx.settings.filterLists,old.ctx.settings.filterLists);assert(!fresh.ctx.settings.privateSetting);
    const prior=structuredClone(view(fresh.ctx));assert.equal((await fresh.handlers['backup:import']({},password)).summary.new,0);assert.deepEqual(view(fresh.ctx),prior);
    console.log('PASS production encrypted backup export/import, full seeded fields, excluded fields, wrong password, truncation and idempotent second restore (mocked Electron/vault save)');
  }finally{if(oldEnv===undefined)delete process.env.SULTAN_DIALOG_PATH;else process.env.SULTAN_DIALOG_PATH=oldEnv;fs.rmSync(folder,{recursive:true,force:true});}
}
async function run(){
  if(process.argv.includes('--fixtures-only'))return oracleOnly();
  if(process.argv.includes('--model-only'))return modelOnly();
  assert(part<=4,'PART=1..4');h.makeTls();const requested=process.env.SULTAN_NEW_PC_DIR,folder=part===1?(requested?path.resolve(requested):fs.mkdtempSync(path.join(os.tmpdir(),'sultan-new-pc-339-'))):requested&&path.resolve(requested);assert(folder,'use SULTAN_NEW_PC_DIR from part 1');
  const stateFile=path.join(folder,'state.json'),old=path.join(folder,'old-pc'),fresh=path.join(folder,'new-pc'),backup=path.join(folder,'fixture.sultanbackup');let state,base;
  if(part===1){if(requested)fs.mkdirSync(folder);assert.equal(fs.readdirSync(folder).length,0);h.initProfile(old);h.fixtureMedia(folder);base=await h.listen();state={magic:'sultan-new-pc-339',port:Number(new URL(base).port),finished:0};
  }else{state=h.readJSON(stateFile);assert.equal(state.magic,'sultan-new-pc-339');assert.equal(state.finished,part-1);base=await h.listen(state.port);}
  if(part===1){h.writeJSON(stateFile,state);console.log('SULTAN_NEW_PC_DIR='+folder);}
  if(part===3)h.initProfile(fresh);
  await h.launch(h.ROOT,part<=2?old:fresh,{SULTAN_DIALOG_PATH:part===1?path.join(folder,'fixture.mp4'):backup});let shell=await h.unlock(part===1||part===3,part<=2?password:newPassword);
  if(part===1){await h.seed(shell,base,true,true);await h.quit(shell);const source=h.profileData(old);h.checkSeed(source,base,true,true);h.writeJSON(path.join(folder,'source.json'),source);}
  if(part===2){await h.signed(shell,base,0,'shared');await h.signed(shell,base,1,'isolated');await settingsPanel(shell);const notice=await shell.evaluate(async()=>{const end=Date.now()+5000;while(Date.now()<end){const notices=[...document.querySelectorAll('.hint')].filter(e=>e.textContent.includes('Not included in a backup:')).map(e=>e.textContent);if(notices.length>=2&&notices.every(n=>n.includes('Private videos (1)')))return notices;await new Promise(r=>setTimeout(r,75));}return [];});
    assert.equal(notice.length,2,'backup and pre-wipe exclusions with count');for(const n of notice)for(const word of ['History','Extensions','Downloads','General settings'])assert(n.includes(word),word);
    assert.match(await uiBackup(shell,false,password),/Backup saved:/);assert(fs.statSync(backup).size>100);await h.quit(shell);h.writeJSON(path.join(folder,'source.json'),h.profileData(old));
  }
  if(part===3){const source=h.readJSON(path.join(folder,'source.json')),original=fs.readFileSync(backup),before=stable(await status(shell));
    const disk=path.join(fresh,'vault.bin');const hash=()=>fs.existsSync(disk)?require('node:crypto').createHash('sha256').update(fs.readFileSync(disk)).digest('hex'):null;const pre=hash();
    let r=await shell.evaluate(()=>window.sultan.backupImport('wrong-backup-password'));assert.equal(r.ok,false);assert.deepEqual(stable(await status(shell)),before,'wrong password unchanged');assert.equal(hash(),pre,'wrong password no vault save');
    fs.writeFileSync(backup,original.subarray(0,Math.floor(original.length/2)));try{r=await shell.evaluate(p=>window.sultan.backupImport(p),password);assert.equal(r.ok,false);assert.deepEqual(stable(await status(shell)),before,'truncated backup unchanged');assert.equal(hash(),pre,'truncated file no vault save');}finally{fs.writeFileSync(backup,original);}
    assert.match(await uiBackup(shell,true,password),/Restored:/);await checkRestored(shell,base,source);
    await shell.evaluate(()=>window.sultan.lock()).catch(()=>{});shell=await h.unlock(false,newPassword);await checkRestored(shell,base,source);await h.quit(shell);
    const target=h.profileData(fresh,newPassword);compare(source,target);noSourceHistory(target,base);h.writeJSON(path.join(folder,'restored.json'),target);
  }
  if(part===4){const source=h.readJSON(path.join(folder,'source.json'));await checkRestored(shell,base,source);const before=stable(await status(shell));assert.match(await uiBackup(shell,true,password),/Restored: 0/,'second restore must not add copies');assert.deepEqual(stable(await status(shell)),before,'second restore no duplicate records');await h.quit(shell);const target=h.profileData(fresh,newPassword);compare(source,target);noSourceHistory(target,base);}
  state.finished=part;h.writeJSON(stateFile,state);console.log('PASS new-PC part '+part+'; synthetic files retained at '+folder);
}
h.deadline();run().catch(e=>{console.error('FAIL',e.message);process.exitCode=1;}).finally(h.cleanup);
