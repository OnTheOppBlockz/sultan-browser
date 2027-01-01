'use strict';
// Offline recovery component test. Native window/startup behavior is not mocked
// as a pass: this exercises the actual source readers/writers with synthetic files.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(process.env.SULTAN_CURRENT_SOURCE||path.join(__dirname,'..'));
const get=f=>fs.readFileSync(path.join(root,f),'utf8'), req=f=>require(path.join(root,f));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-345-damage-'));
const main=get('main.js'), segment=(source,a,b)=>{const s=source.indexOf(a),e=source.indexOf(b,s);assert(s>=0&&e>s);return source.slice(s,e)};
const makeDir=n=>fs.mkdtempSync(path.join(tmp,n+'-'));
const corruptions={empty:()=>Buffer.alloc(0),half:b=>b.subarray(0,Math.floor(b.length/2)),random:b=>crypto.randomBytes(Math.max(32,b.length)),missing:()=>null};
function damage(file,fn,good){const bad=fn(good);if(bad===null)fs.rmSync(file,{force:true});else fs.writeFileSync(file,bad);return bad;}
function unchanged(file,bad){if(bad===null)assert(!fs.existsSync(file));else assert.deepEqual(fs.readFileSync(file),bad);}
const replace=req('replace-file.js'), keyFile=req('key-file.js'), password=req('password.js');
function vault(dir){
  const c={fs,crypto,Buffer,console:{error(){}},userFile:n=>path.join(dir,n),vaultKey:crypto.randomBytes(32),vaultBroken:false,vaultFrom:'',
    filterLists:req('filter-lists.js'),spaces:{read:x=>x||{}},replaceFile:replace,syncSoon(){},notify(){},T:x=>x};
  Object.assign(c,{favorites:[],logins:[],watchLater:[],videoPrefs:{},ownRules:[],privateVideos:[],autofillData:{addresses:[],cards:[]},lastTabs:[],pinnedTabs:[],sidePanels:[],workspaceList:[],savedTabs:[],myWallpaper:'',siteCookies:[],keptHistory:[],spaceData:{},siteStorage:{},syncData:null});
  vm.createContext(c);vm.runInContext(segment(main,'function readVaultFile(name)','/* ====================== blocking'),c);
  return c;
}
async function run(){
  // 1. Vault primary damage recovers a known complete prior snapshot. Never
  // confuse successful decryption of a prior file with recovery of latest edits.
  for(const [name,fn] of Object.entries(corruptions)){
    const dir=makeDir('vault'),c=vault(dir),f=c.userFile('vault.bin');
    c.favorites=[{url:'https://previous.invalid/',title:'Previous'}];c.saveVault();
    c.favorites.push({url:'https://new.invalid/',title:'Latest'});c.saveVault();const good=fs.readFileSync(f);
    const bad=damage(f,fn,good);c.loadVault();assert.equal(c.vaultFrom,'vault.prev.bin',name);assert.equal(c.favorites.length,1);assert.equal(c.favorites[0].title,'Previous');unchanged(f,bad);
    console.log('PASS vault prior snapshot',name);
  }
  // 2. Both nonempty unreadable copies are kept, including across attempted save.
  {const dir=makeDir('vault-double'),c=vault(dir);const a=c.userFile('vault.bin'),b=c.userFile('vault.prev.bin');
   fs.writeFileSync(a,crypto.randomBytes(64));fs.writeFileSync(b,crypto.randomBytes(64));const before=fs.readFileSync(a),prev=fs.readFileSync(b);
   c.loadVault();assert.equal(c.vaultBroken,true);c.saveVault();unchanged(a,before);unchanged(b,prev);console.log('PASS unreadable vault retained');}
  // 3. Authentication metadata copy is recovered when primary is unreadable.
  {const dir=makeDir('auth'),f=path.join(dir,'auth.json'),k=crypto.randomBytes(32),p='invented fixture password',auth=password.passwordRecord(p,k);
   const write=(file,data)=>fs.writeFileSync(file,data);keyFile.write(f,auth,write);const good=fs.readFileSync(f);
   for(const [name,fn] of Object.entries(corruptions)){damage(f,fn,good);assert.deepEqual(keyFile.read(f),auth);keyFile.repair(f,write);assert.deepEqual(fs.readFileSync(f),fs.readFileSync(path.join(dir,'auth.copy.json')));console.log('PASS auth copy',name);}}
  // 4. An unreadable unfinished-transfer journal is retained, and the cleanup
  // must not guess ownership of any partial file.
  {const dir=makeDir('unfinished'),note=path.join(dir,'unfinished.json'),stage=path.join(dir,'.sultan-part-'+crypto.randomBytes(16).toString('hex'));
   fs.writeFileSync(stage,'fictional');const api=req('unfinished.js')(()=>note);api.begin(stage);const good=fs.readFileSync(note);
   for(const [name,fn] of Object.entries(corruptions)){const bad=damage(note,fn,good);req('unfinished.js')(()=>note).clean();unchanged(note,bad);assert.equal(fs.readFileSync(stage,'utf8'),'fictional');console.log('PASS unfinished journal',name);}
   fs.writeFileSync(note,good);req('unfinished.js')(()=>note).clean();assert(!fs.existsSync(stage));}
  // 5. Real encrypted private-video writer and range reader must reject
  // incomplete/unreadable contents without editing the stored bytes.
  {const dir=makeDir('video'),ctx={userFile:n=>path.join(dir,n),vaultKey:crypto.randomBytes(32),unlocked:{},mode:'real'};
   ctx.unfinished=req('unfinished.js')(()=>ctx.userFile('unfinished.json'));const api=req('private-video-files.js')(ctx);
   const id=crypto.randomBytes(12).toString('hex'),plain=Buffer.from('synthetic bytes, not a real video');
   const sink=new api.VaultSink(id);sink.append(plain);await sink.close();await api.commitStages([{sink,before:null}],ctx.unlocked);
   const file=api.videoFile(id),good=fs.readFileSync(file),entry={id,size:plain.length};
   const c={...api,Buffer,crypto};vm.createContext(c);vm.runInContext(segment(get('private-videos.js'),'async function readVideoRange(','// A request without'),c);
   const read=async()=>{let fd;try{fd=await fs.promises.open(file,'r');return await c.readVideoRange(entry,0,plain.length-1,fd,api.videoKey(id));}finally{await fd?.close();}};
   assert.deepEqual(await read(),plain);for(const [name,fn] of Object.entries(corruptions)){const bad=damage(file,fn,good);await assert.rejects(read);unchanged(file,bad);console.log('PASS private video rejects',name);}
   fs.writeFileSync(file,good);assert.deepEqual(await read(),plain);}
  // Settings parser and extension metadata reader: ordinary malformed input
  // is rejected without editing the input during the read.
  {const dir=makeDir('settings'),file=path.join(dir,'settings.json');
   const c={fs,path,userFile:n=>path.join(dir,n),settings:{},DEFAULT_SETTINGS:{langV:1,language:'en-US',fixtureChoice:'default',dnsProvider:'system'},toolbar:{valid:()=>true,ids:[]},dnsLookup:{valid:()=>true},writeFileSafe:(p,b)=>fs.writeFileSync(p,b)};
   vm.createContext(c);vm.runInContext(segment(main,'function loadSettings()','const SultanSearch'),c);
   const good=Buffer.from(JSON.stringify({langV:1,fixtureChoice:'selected'}));
   for(const [name,fn] of Object.entries(corruptions)){const bad=damage(file,fn,good);c.loadSettings();assert.equal(c.settings.fixtureChoice,'default');unchanged(file,bad);console.log('PASS settings read',name);}
   fs.writeFileSync(file,good);c.loadSettings();assert.equal(c.settings.fixtureChoice,'selected');}
  {const dir=makeDir('extensions'),file=path.join(dir,'list.json');
   const c={fs,path,listFile:file,home:dir,list:{},readable:true,entryName:x=>/^[a-f0-9]{12}$/.test(x),replaceFile:replace};
   vm.createContext(c);vm.runInContext(segment(get('extensions.js'),'function readList()','// An install stages'),c);
   const good=Buffer.from(JSON.stringify({'123456abcdef':{on:true}}));
   for(const [name,fn] of Object.entries(corruptions)){const bad=damage(file,fn,good);c.readList();assert.equal(c.readable,bad===null);if(bad!==null)assert.throws(()=>c.saveList());unchanged(file,bad);console.log('PASS extension metadata read',name);}
   fs.writeFileSync(file,good);c.readList();assert(c.readable);assert(c.list['123456abcdef'].on);}
  // OS-specific rename contention injected at the exact rename boundary:
  // root and non-root behave alike; no claim about Windows file sharing.
  {const dir=makeDir('rename'),a=path.join(dir,'stage'),b=path.join(dir,'target');fs.writeFileSync(a,'new');fs.writeFileSync(b,'old');
   let tries=0;replace(a,b,{rename:(from,to)=>{if(++tries<3)throw Object.assign(Error('busy'),{code:'EBUSY'});fs.renameSync(from,to);}});
   assert.equal(tries,3);assert.equal(fs.readFileSync(b,'utf8'),'new');console.log('PASS staged replacement retries busy file');}
  console.log('All recovery component checks passed; no native boot asserted.');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
