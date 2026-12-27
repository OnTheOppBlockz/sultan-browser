'use strict';
// Faults in disposable backup files, using real encryption and backup IPC handlers.
// Electron dialog and the local vault owner are simulated; no physical USB hardware is needed.
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path'), crypto=require('node:crypto'), Module=require('node:module');
const {makeRecord,sealBackup,openBackup}=require('../password');
const PW='synthetic-backup-test-password', auth=makeRecord(PW);
const login=(suffix)=>({origin:'https://'+suffix+'.example.test',username:'invented',password:'synthetic-'+suffix,updated:1});
const earlier={app:'Sultan',version:1,logins:[login('old')]}, OLD=sealBackup(PW,earlier);
function fixture(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-backup-media-')), file=path.join(root,'backup.sultanbackup');
 fs.writeFileSync(file,OLD);
 const env=process.env.SULTAN_DIALOG_PATH;process.env.SULTAN_DIALOG_PATH=file;
 t.after(()=>{if(env===undefined)delete process.env.SULTAN_DIALOG_PATH;else process.env.SULTAN_DIALOG_PATH=env;fs.rmSync(root,{recursive:true,force:true});});
 const handlers={}, ctx={fromUI:()=>true,mode:'real',vaultKey:crypto.randomBytes(32),unlocked:{},vaultBroken:false,
   readAuth:()=>auth,favorites:[],logins:[login('new')],watchLater:[],ownRules:[],settings:{filterLists:[]},videoPrefs:{},
   autofillData:{addresses:[],cards:[]},sidePanels:[],pinnedTabs:[],workspaceList:[],savedTabs:[],syncData:null,
   isWebUrl:s=>/^https?:\/\//.test(s),T:s=>s,writeFileSafe(){throw Error('unexpected settings write');},userFile:n=>path.join(root,n),
   saveVault(){this.saves=(this.saves||0)+1;this.saved=structuredClone(this.logins);},takeFilters(){},cleanAutofill(){return null;}};
 const loader=Module._load;
 try { Module._load=function(n,...a){if(n==='electron')return {app:{},ipcMain:{handle:(k,v)=>handlers[k]=v},dialog:{}};if(n==='./extension-host')return()=>({startExtensions(){}});return loader.call(this,n,...a);};
   for(const f of ['../backup-sync','../folder-sync'])delete require.cache[require.resolve(f)];require('../backup-sync')(ctx);
 } finally {Module._load=loader;}
 return {root,file,ctx,export:()=>handlers['backup:export']({},PW),import:()=>handlers['backup:import']({},PW)};
}
function inject(file,step) {
 const names=['openSync','writeFileSync','fsyncSync','closeSync','fstatSync','readSync','renameSync'], orig=Object.fromEntries(names.map(n=>[n,fs[n]])), fds=new Map();
 let hit=0, stats=0, reads=0;
 const fail=()=>{hit++;throw Object.assign(Error('simulated unavailable drive'),{code:'EIO'});};
 function nameOf(fileName,flags){return fileName===file?(flags==='r'?'final':'other'):typeof fileName==='string'&&fileName.startsWith(file+'.')?(flags==='wx'?'write':'stage'):'other';}
 fs.openSync=(p,flags,...a)=>{const kind=nameOf(p,flags);if(step===kind+'-open')fail();const fd=orig.openSync(p,flags,...a);if(kind!=='other')fds.set(fd,kind);return fd;};
 fs.writeFileSync=(fd,bytes,...a)=>{
   if(fds.get(fd)==='write'&&step==='write-partial'){orig.writeFileSync(fd,bytes.subarray(0,bytes.length>>1),...a);fail();}
   if(fds.get(fd)==='write'&&step==='write-zeros'){hit++;return orig.writeFileSync(fd,Buffer.alloc(bytes.length),...a);}
   return orig.writeFileSync(fd,bytes,...a);
 };
 fs.fsyncSync=fd=>{if(fds.get(fd)==='write'&&step==='write-flush')fail();return orig.fsyncSync(fd);};
 fs.fstatSync=fd=>{const k=fds.get(fd);if(k&&step===k+'-stat')fail();if(k&&step===k+'-after-stat'&&++stats===2)fail();return orig.fstatSync(fd);};
 fs.readSync=(fd,...a)=>{const k=fds.get(fd);if(k&&step===k+'-read')fail();if(k&&step===k+'-short-read'){if(++reads===1){const [buf,off,len,pos]=a;return orig.readSync(fd,buf,off,Math.max(1,len>>1),pos);}hit++;return 0;}return orig.readSync(fd,...a);};
 fs.closeSync=fd=>{const k=fds.get(fd);fds.delete(fd);orig.closeSync(fd);if(k&&step===k+'-close')fail();};
 fs.renameSync=(from,to)=>{if(to===file&&step==='publish')fail();orig.renameSync(from,to);
   if(to===file&&step==='publish-zeros'){hit++;const len=fs.statSync(to).size;orig.writeFileSync(to,Buffer.alloc(len));}
 };
 return {hits:()=>hit,restore(){for(const n of names)fs[n]=orig[n];}};
}
const previous=['write-open','write-partial','write-flush','write-close','publish','write-zeros','stage-open','stage-stat','stage-short-read','stage-read','stage-after-stat','stage-close'];
const after=['final-open','final-read','final-close','publish-zeros'];
for(const step of [...previous,...after])test('export / '+step,{timeout:10000},async t=>{
 const f=fixture(t), before=structuredClone(f.ctx.logins), g=inject(f.file,step);
 let r;
 try{r=await f.export();}finally{g.restore();}
 assert(g.hits()>0,'fault reached');assert.equal(r.ok,false,'must not acknowledge a failed check');
 assert.deepEqual(f.ctx.logins,before);assert.equal(f.ctx.saves,undefined);
 if(previous.includes(step))assert(fs.readFileSync(f.file).equals(OLD),'previous verified backup retained before publication');
 assert(fs.readdirSync(f.root).every(n=>!n.endsWith('.tmp')),'temporary copy cleaned up');
});
for(const step of ['final-open','final-stat','final-read','final-short-read','final-after-stat','final-close','truncate','zeros'])test('restore / '+step,{timeout:10000},async t=>{
 const f=fixture(t), before=structuredClone(f.ctx.logins);
 if(step==='truncate')fs.writeFileSync(f.file,OLD.subarray(0,OLD.length>>1));
 if(step==='zeros')fs.writeFileSync(f.file,Buffer.alloc(OLD.length));
 const g=inject(f.file,step);let r;
 try{r=await f.import();}finally{g.restore();}
 if(!['truncate','zeros'].includes(step))assert(g.hits()>0);
 assert.equal(r.ok,false);assert.deepEqual(f.ctx.logins,before);assert.equal(f.ctx.saves,undefined);
 fs.writeFileSync(f.file,OLD);assert.equal((await f.import()).ok,true);assert.equal(f.ctx.logins.length,2);
});
test('healthy export is byte-authentic and healthy restore merges without overwriting',{timeout:10000},async t=>{
 const f=fixture(t);
 assert.equal((await f.export()).ok,true);assert.deepEqual(openBackup(PW,fs.readFileSync(f.file)).logins,[login('new')]);
 fs.writeFileSync(f.file,OLD);assert.equal((await f.import()).ok,true);assert.deepEqual(f.ctx.logins,[login('new'),login('old')]);
 assert.equal((await f.import()).ok,true);assert.equal(f.ctx.logins.length,2);
});
