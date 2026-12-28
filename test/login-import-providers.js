'use strict';
// Synthetic fixture rows only. Actual parser/file reader + main import handler under mock Electron.
// Format evidence (checked 2026-12-27):
// Chrome writer https://chromium.googlesource.com/chromium/src/+/refs/heads/main/components/password_manager/core/browser/export/password_csv_writer.cc
// Edge https://support.microsoft.com/en-us/edge/export-passwords-in-microsoft-edge (CSV export; headers also exercised by existing test/login-import.js)
// Firefox https://support.mozilla.org/en-US/kb/export-login-data-firefox (CSV; current fixture uses existing Firefox columns)
// Bitwarden https://bitwarden.com/help/condition-bitwarden-import/
// 1Password https://support.1password.com/export/
// KeePass 1.x https://keepass.info/help/base/importexport.html ; KeePassXC variant from existing repo fixture
// Proton https://proton.me/support/pass-export and https://proton.me/support/pass-import-dropbox-passwords (CSV and email mapping).
// Proton extended headers corroborated by https://pwbuddy.com/export-formats/proton-pass (not a vendor specification).
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs/promises'), os=require('node:os'), path=require('node:path'), Module=require('node:module');
const {performance}=require('node:perf_hooks'), {parseCsv,readLoginCsvFile}=require('../login-import');
const top=['url','username','password'];
const fields={
 Chrome:'name,url,username,password,note',
 Edge:'name,url,username,password',
 Firefox:'url,username,password,httpRealm,formActionOrigin,guid,timeCreated,timeLastUsed,timePasswordChanged',
 Bitwarden:'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp',
 '1Password':'Title,Website,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes',
 'KeePass 1.x':'Account,Login Name,Password,Web Site,Comments',
 KeePassXC:'Group,Title,Username,Password,URL,Notes,TOTP,Icon,Last Modified,Created',
 'Proton Pass':'type,name,url,autofillUrls,email,username,password,note,totp,createTime,modifyTime,vault',
};
const csv=(rows,sep=',',eol='\r\n')=>rows.map(r=>r.map(s=>'"'+String(s??'').replaceAll('"','""')+'"').join(sep)).join(eol)+eol;
const fixture=(i,provider)=>{
  const user=i%7===0?'üser," '+i+' "':'test-'+i;
  const password=i%11===0?'pw,"quoted"\r\n\n'+i+' ':'synthetic-only-'+i;
  const url='https://fixture-'+i+'.example.test/login?q=1';
  const email=i%9===0?'mail-'+i+'@example.test':'';
  return {expected:[url,provider==='Proton Pass'&&i%9===0?email:user,password],
    data:{url,website:url,'web site':url,login_uri:url,username:provider==='Proton Pass'&&i%9===0?'':user,login_username:user,'login name':user,email,password,login_password:password,
      title:i%2?'':'Fictional, title "'+i+'"',name:i%2?'':'Fictional, title "'+i+'"',account:i%2?'':'Fictional, title "'+i+'"',
      type:'login',note:'line 1\r\nline 2, "note"\nline 3',notes:'line 1\r\nline 2, "note"\nline 3',comments:'line 1\r\nline 2, "note"\nline 3',
      group:'Synthetic',vault:'Synthetic',createtime:'1735689600',modifytime:'1735689601',autofillurls:JSON.stringify([{url,mode:0}])}};
};
function formatted(provider,size,reverse=false){
 const headers=fields[provider].split(','); if(reverse) headers.reverse();
 const rows=[headers], expected=[top];
 for(let i=0;i<size;i++){const f=fixture(i,provider);rows.push(headers.map(h=>f.data[h.toLowerCase()]??''));expected.push(f.expected);}
 return {text:csv(rows,reverse?';':',',reverse?'\n':'\r\n'),expected};
}
for(const provider of Object.keys(fields))test(provider+' quotes, multiline notes, blank titles, ordering, 5000 records',async t=>{
 const small=formatted(provider,31,true); assert.deepEqual(parseCsv(small.text),small.expected);
 const large=formatted(provider,5000), dir=await fs.mkdtemp(path.join(os.tmpdir(),'sultan-vendor-'));
 t.after(()=>fs.rm(dir,{recursive:true,force:true})); const file=path.join(dir,'invented.csv');
 await fs.writeFile(file,large.text); const start=performance.now(), rows=await readLoginCsvFile(file);
 assert.deepEqual(rows,large.expected); console.log(provider+': 5000 parsed in '+Math.round(performance.now()-start)+'ms');
});
test('Proton email only, explicit username preferred, legacy header, non-login rows excluded',()=>{
 const header='type,name,url,email,username,password,note,totp,createTime,modifyTime,vault'.split(',');
 const a='https://local-fixture.example.test/';
 const lines=[header,['login','',a,'test@example.test','','p1','note','','1','1','v'],['login','',a,'other@example.test','username','p2','','','1','1','v'],
   ['note','',a,'not-login@example.test','','ignore','','','1','1','v'],['alias','',a,'not-login@example.test','','ignore','','','1','1','v'],['login','',a,'','','p3','','','1','1','v']];
 assert.deepEqual(parseCsv(csv(lines)),[top,[a,'test@example.test','p1'],[a,'username','p2'],[a,'','p3']]);
 const old=header.filter(h=>h!=='email');const oldRow=lines[2].filter((_,i)=>i!==3);
 assert.deepEqual(parseCsv(csv([old,oldRow])),[top,[a,'username','p2']]);
});
test('reject still-ambiguous generic headers and duplicate Proton candidate columns',()=>{
 assert.deepEqual(parseCsv('url,username,email,password\na,b,c,d'),[]);
 for(const duplicate of ['username','email','type']){
   const head=fields['Proton Pass'].split(',').concat(duplicate);
   assert.deepEqual(parseCsv(csv([head,head.map(()=> 'x')])),[]);
 }
 const legacy=fields['Proton Pass'].split(',').filter(h=>h!=='email').concat('type');
 assert.deepEqual(parseCsv(csv([legacy,legacy.map(()=> 'x')])),[]);
});
test('named and empty usernames retain exact text in parser; no password truncation',()=>{
 assert.deepEqual(parseCsv(csv([['Account','Login Name','Password','Web Site','Comments'],['','',' long "pass"\n ','https://fixture.example.test/','ignored']])),[top,['https://fixture.example.test/','',' long "pass"\n ']]);
});
test('actual main import handler maps 5000 invented Proton rows, preserves existing, skips repeat, returns no passwords', async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sultan-vendor-handler-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'invented.csv'), data=formatted('Proton Pass',5000);await fs.writeFile(file,data.text);
 const ctx={loginsAllowed:()=>true,unlocked:{},logins:[],saveVault(){this.saves=(this.saves||0)+1;},T:s=>s}, handlers={};
 const orig=Module._load, old=process.env.SULTAN_DIALOG_PATH;process.env.SULTAN_DIALOG_PATH=file;
 t.after(()=>{if(old===undefined)delete process.env.SULTAN_DIALOG_PATH;else process.env.SULTAN_DIALOG_PATH=old});
 try{Module._load=function(n,...args){if(n==='electron')return{ipcMain:{handle:(name,fn)=>handlers[name]=fn},dialog:{}};return orig.call(this,n,...args);};delete require.cache[require.resolve('../saved-logins')];require('../saved-logins')(ctx);}
 finally{Module._load=orig}
 const first=data.expected[1];ctx.logins.push({origin:new URL(first[0]).origin,username:first[1],password:'local-existing',updated:1});
 const started=performance.now(), result=await handlers['logins:import']({});
 assert(result.ok);assert.equal(result.added,4999);assert.equal(ctx.logins.length,5000);assert.equal(ctx.saves,1);
 for(let i=0;i<5000;i++){const [url,username,password]=data.expected[i+1], l=ctx.logins[i]; assert.equal(l.origin,new URL(url).origin);assert.equal(l.username,username);assert.equal(l.password,i===0?'local-existing':password);}
 assert(result.list.every(l=>!Object.hasOwn(l,'password')));
 const again=await handlers['logins:import']({});assert.equal(again.added,0);assert.equal(ctx.saves,1);
 // A full disk: nothing counts as imported, and the next try really saves
 const kept=ctx.logins, save=ctx.saveVault; ctx.logins=[]; ctx.saveVault=()=>{throw new Error('ENOSPC')};
 const full=await handlers['logins:import']({});assert.equal(full.error,'Could not save');assert.ok(!full.ok);assert.equal(ctx.logins.length,0);
 ctx.saveVault=save;const later=await handlers['logins:import']({});assert.equal(later.added,result.added);assert.equal(ctx.saves,2);ctx.logins=kept;
 console.log('5000 main import + repeat in '+Math.round(performance.now()-started)+'ms; local persistence mocked');
});

test('password-only CSV has the same canonical username field, with or without a source column',()=>{
 const url='https://password-only.example.test/';
 assert.deepEqual(parseCsv(csv([['url','password'],[url,'  a secret  ']])),[top,[url,'','  a secret  ']]);
 assert.deepEqual(parseCsv(csv([['password','website','note'],['a secret',url,'other']],';')),[top,[url,'','a secret']]);
 assert.deepEqual(parseCsv(csv([['url','username','password'],[url,'','a secret'],[url,' ','other']])),[top,[url,'','a secret'],[url,' ','other']]);
 assert.deepEqual(parseCsv('url,username,user,password\na,b,c,d'),[]);
 assert.deepEqual(parseCsv('username,password\na,b'),[]);
 assert.deepEqual(parseCsv('url,username\na,b'),[]);
});
test('typed exports without an identifier still skip non-login rows',()=>{
 const url='https://password-only.example.test/';
 const h=fields['Proton Pass'].split(',').filter(x=>x!=='username');
 const row=Object.fromEntries(h.map(x=>[x,'']));
 Object.assign(row,{type:'login',url,email:'',password:'first'});
 const line=patch=>h.map(x=>({...row,...patch})[x]);
 assert.deepEqual(parseCsv(csv([h,line({}),line({email:'mail@example.test',password:'second'}),line({type:'note',password:'ignored'})])),
   [top,[url,'','first'],[url,'mail@example.test','second']]);
 const h2=h.filter(x=>x!=='email');
 assert.deepEqual(parseCsv(csv([h2,h2.map(x=>row[x])])),[top,[url,'','first']]);
 assert.deepEqual(parseCsv('type,login_uri,login_password\nnote,'+url+',ignore\nlogin,'+url+',actual'),[top,[url,'','actual']]);
});
