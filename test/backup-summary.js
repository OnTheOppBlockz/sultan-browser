'use strict';
// Restore-summary tests: real backup IPC handlers, crypto,
// folder controller, file I/O and data normalizers, fake unlocked sessions/UI.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const vm = require('node:vm'), Module = require('node:module'), crypto = require('node:crypto');
const password = require('../password');
const src = fs.readFileSync(path.join(__dirname,'../page-services.js'),'utf8');
const sandbox = {crypto};
vm.runInNewContext(src.slice(src.indexOf('const AF_ADDRESS ='),src.indexOf('const autofillView ='))+'\nthis.h={AF_ADDRESS,cleanAutofill}', sandbox);
const {AF_ADDRESS,cleanAutofill}=sandbox.h;
const pw='invented-backup-only-12';
const auth=password.makeRecord(pw);
const at=Date.now()-10000, url=(name)=>'https://fixture.test/'+name;
const ctxOf=(root,patch={})=>({
  fromUI:()=>true, mode:'real', vaultKey:Buffer.alloc(32,1), unlocked:{}, vaultBroken:false,
  readAuth:()=>auth, userFile:name=>path.join(root,name), T:x=>x, mainWin:null,
  settings:{filterLists:[],darkSites:false}, favorites:[], logins:[], watchLater:[], ownRules:[],
  videoPrefs:{}, autofillData:{addresses:[],cards:[]}, sidePanels:[], pinnedTabs:[], workspaceList:[], savedTabs:[], syncData:null,
  history:[], siteCookies:[], siteStorage:{}, lastTabs:[], wallpaper:'', privateVideos:[], extensions:[],
  AF_ADDRESS,cleanAutofill,isWebUrl:u=>/^https?:\/\//i.test(u),
  saveVault(){this.saved=(this.saved||0)+1},writeFileSafe:(p,b)=>fs.writeFileSync(p,b),takeFilters(){}, ...patch
});
function handlers(ctx){
  const events=new Map(),orig=Module._load;
  try {
    Module._load=function(req,...args){
      if(req==='electron')return {app:{},ipcMain:{handle:(name,fn)=>events.set(name,fn)},dialog:{}};
      if(req==='./extension-host')return ()=>({startExtensions(){}});
      return orig.call(this,req,...args);
    };
    for(const f of ['../backup-sync','../folder-sync'])delete require.cache[require.resolve(f)];
    require('../backup-sync')(ctx);
  }finally{Module._load=orig;}
  return events;
}
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-backup-summary-')),f=path.join(root,'backup.sultanbackup');
  const old=process.env.SULTAN_DIALOG_PATH;process.env.SULTAN_DIALOG_PATH=f;
  t.after(()=>{if(old===undefined)delete process.env.SULTAN_DIALOG_PATH;else process.env.SULTAN_DIALOG_PATH=old;fs.rmSync(root,{recursive:true,force:true});});
  return {root,f};
}
const title = (name) => ({ url: url(name), title: name });
const named = (name, value = name) => ({ name, at, tabs: [title(value)] });
const address = (name) => ({ id: 'address1', name, street: 'Synthetic Street', city: 'Town' });
const card = { id: 'card001', name: 'Test Person', number: '4111111111111111', expMonth: 4, expYear: 2031 };
const counts = (n=0,s=0,d=0,f=0,i=0) => ({ new:n, same:s, different:d, full:f, invalid:i });
const restore = async (fixture, ctx, data) => {
  fs.writeFileSync(fixture.f, password.sealBackup(pw, { app: 'Sultan', version: 1, ...data }));
  const r = await handlers(ctx).get('backup:import')({},pw);
  assert.equal(r.ok,true,r.error);return r;
};
test('all supported data including empty folders and site preferences are counted, repeat is unchanged',async t=>{
  const f=fixture(t), dst=ctxOf(f.root);
  const data={
    favorites:[{type:'folder',id:'f-one',title:'Work',folderId:''},{type:'folder',id:'f-two',title:'Work',folderId:''},{url:url('fav'),title:'Favorite',folderId:'f-two'}],
    logins:[{origin:'https://fixture.test',username:'fixture',password:'fake-password',updated:at}],
    watchLater:[{...title('film'),added:at}],videoPrefs:{'fixture.test':{rate:1.5,perms:{camera:'block'}}},
    ownRules:['||ads.fixture.test^'],ownLists:['https://fixture.test/list.txt'],
    autofill:{addresses:[address('Test Person')],cards:[card]},
    sidePanels:[title('side')],pinnedTabs:[title('pin')],
    workspaces:[{id:12,name:'Work'},{id:13,name:'Work'}],savedTabs:[named('Named')]
  };
  const expected=15;
  const first=await restore(f,dst,data);
  assert.deepEqual(first.summary,counts(expected));
  const before=JSON.stringify({favorites:dst.favorites,logins:dst.logins,savedTabs:dst.savedTabs,videoPrefs:dst.videoPrefs,workspaces:dst.workspaceList});
  const second=await handlers(dst).get('backup:import')({},pw);
  assert.deepEqual(second.summary,counts(0,expected));
  assert.equal(JSON.stringify({favorites:dst.favorites,logins:dst.logins,savedTabs:dst.savedTabs,videoPrefs:dst.videoPrefs,workspaces:dst.workspaceList}),before);
});
test('existing differing visible data stays local; same passwords and reordered preference keys are counted as already present',async t=>{
  const f=fixture(t), dst=ctxOf(f.root,{
    favorites:[{...title('fav'),folderId:''}],
    logins:[{origin:'https://fixture.test',username:'a',password:'local',updated:at},{origin:'https://fixture.test',username:'b',password:'same',updated:at}],
    watchLater:[{...title('film'),added:at}],
    videoPrefs:{'same.fixture.test':{zoom:1.2,perms:{camera:'block'}},'other.fixture.test':{rate:2}},
    autofillData:{addresses:[cleanAutofill('address',address('Test Person'))],cards:[cleanAutofill('card',card)]},
    sidePanels:[title('side')],pinnedTabs:[title('pin')],savedTabs:[named('Named','local')]
  });
  const result=await restore(f,dst,{
    favorites:[{type:'folder',id:'scope',title:'Folder',folderId:''},{...title('fav'),folderId:'scope'}],
    logins:[{origin:'https://fixture.test',username:'a',password:'remote',updated:at+10},{origin:'https://fixture.test',username:'b',password:'same',updated:at+10}],
    watchLater:[{...title('film'),title:'Remote title'}],
    videoPrefs:{'same.fixture.test':{perms:{camera:'block'},zoom:1.2},'other.fixture.test':{rate:1}},
    autofill:{addresses:[{...address('Test Person'),id:'address2'}],cards:[{...card,expYear:2034}]},
    sidePanels:[{...title('side'),title:'Remote'}],pinnedTabs:[{...title('pin'),title:'Remote'}],savedTabs:[named('Named','remote')]
  });
  assert.deepEqual(result.summary,counts(1,3,8));
  assert.equal(dst.favorites.find(x=>x.url).folderId,'');
  assert.equal(dst.logins[0].password,'local');assert.equal(dst.watchLater[0].title,'film');
  assert.equal(dst.videoPrefs['other.fixture.test'].rate,2);assert.equal(dst.autofillData.cards[0].expYear,2031);
  assert.equal(dst.sidePanels[0].title,'side');assert.equal(dst.pinnedTabs[0].title,'pin');assert.equal(dst.savedTabs[0].tabs[0].title,'local');
});
test('full lists do not call a rejected duplicate already present; invalid separately counted',async t=>{
  const f=fixture(t), dst=ctxOf(f.root,{
    watchLater:Array.from({length:500},(_,i)=>title('later'+i)),
    ownRules:Array.from({length:5000},(_,i)=>'||ads'+i+'.fixture.test^'),
    settings:{filterLists:Array.from({length:20},(_,i)=>url('list'+i+'.txt'))},
    autofillData:{addresses:Array.from({length:30},(_,i)=>address('Address '+i)),cards:Array.from({length:30},(_,i)=>({number:'synthetic-'+i}))},
    sidePanels:Array.from({length:8},(_,i)=>title('side'+i)),
    pinnedTabs:Array.from({length:20},(_,i)=>title('pin'+i)),
    workspaceList:Array.from({length:7},(_,i)=>({id:i+1,name:'Space '+i})),
    savedTabs:Array.from({length:100},(_,i)=>named('Set '+i))
  });
  const res=await restore(f,dst,{
    favorites:[{url:'not a URL'}],logins:[null],
    watchLater:[title('later0'),title('extra'),title('extra'),null],
    ownRules:['||new.fixture.test^','||new.fixture.test^',null],ownLists:[url('new-list.txt'),url('new-list.txt')],
    autofill:{addresses:[address('Extra'),address('Extra'),null],cards:[card,card,{number:'invalid'}]},
    sidePanels:[title('extra'),title('extra')],pinnedTabs:[title('extra'),title('extra')],workspaces:[{name:'Extra'}],
    savedTabs:[named('Extra'),{name:'bad',tabs:[]}],videoPrefs:{'bad':null}
  });
  assert.deepEqual(res.summary,counts(0,1,0,16,8));
  assert.deepEqual(res.skipped,{watchLater:1,rules:1,lists:1,addresses:1,cards:1,sidePanels:1,pinnedTabs:1,workspaces:1,savedTabs:2});
  assert.equal(res.skippedCount,10);
  assert.equal(dst.watchLater.length,500);assert.equal(dst.savedTabs.length,100);assert.equal(dst.autofillData.cards.length,30);
});
test('site-preference-only import reports one new item, then one already there; UI renders all counts',async t=>{
  const f=fixture(t),dst=ctxOf(f.root);
  const r=await restore(f,dst,{videoPrefs:{'fixture.test':{rate:1.5,zoom:1.2}}});
  assert.deepEqual(r.summary,counts(1));assert.equal(r.added.more,1);
  const repeated=await handlers(dst).get('backup:import')({},pw);
  assert.deepEqual(repeated.summary,counts(0,1));
  const ui=fs.readFileSync(path.join(__dirname,'../ui-settings.js'),'utf8');
  const start=ui.indexOf('      const summary = res.summary;',ui.indexOf('const runBackup'));
  const end=ui.indexOf('\n    } else {',start);
  assert(start>=0&&end>start);
  const bkNote={};vm.runInNewContext(ui.slice(start,end),{res:{summary:counts(1,2,3,4,5)},T:v=>v,bkNote});
  assert.equal(bkNote.textContent,'Restored: 1. Already there: 2. Kept your version: 3. Did not fit: 4. Invalid items: 5.');
});
