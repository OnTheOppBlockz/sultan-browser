'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {parseCsv,readLoginCsvFile}=require('../login-import');
const top=['url','username','password'];
const expected=[top,['https://example.test/a','dummy-user','dummy-pass']];
const providers=[
  ['Chrome','name,url,username,password,note','dummy,https://example.test/a,dummy-user,dummy-pass,'],
  ['Edge','name,url,username,password','dummy,https://example.test/a,dummy-user,dummy-pass'],
  ['Firefox','url,username,password,httpRealm,formActionOrigin,guid,timeCreated,timeLastUsed,timePasswordChanged','https://example.test/a,dummy-user,dummy-pass,,,,,,'],
  ['Safari','Title,URL,Username,Password,Notes,OTPAuth','dummy,https://example.test/a,dummy-user,dummy-pass,,'],
  ['Bitwarden','folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp',',,login,dummy,,,0,https://example.test/a,dummy-user,dummy-pass,'],
  ['1Password','Title,Website,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes','dummy,https://example.test/a,dummy-user,dummy-pass,,,,,'],
  ['KeePassXC','Group,Title,Username,Password,URL,Notes,TOTP,Icon,Last Modified,Created','Root,dummy,dummy-user,dummy-pass,https://example.test/a,,,,,'],
  ['LastPass','url,username,password,extra,name,grouping,fav','https://example.test/a,dummy-user,dummy-pass,,dummy,,0']
];
for(const [name,header,line] of providers)test(name+' synthetic export maps credentials',()=>assert.deepEqual(parseCsv(header+'\r\n'+line+'\r\n'),expected));
test('quoted, semicolon, umlaut, blank title, multiline and spaces preserve values',()=>{
  const text='sep=;\r\n"Title";"URL";"User Name";"Password";Notes\r\n;"https://example.test";" ä;user ";"a""b\r\nc ";x';
  assert.deepEqual(parseCsv(text),[top,['https://example.test',' ä;user ','a"b\r\nc ']]);
  assert.deepEqual(parseCsv('url;username;password\nhttps://example.test;;pass'),[top,['https://example.test','','pass']]);
});
test('UTF-8 BOM and UTF-16 LE/BE with and without BOM',()=>{
  const csv='url,username,password\nhttps://example.test,Ä,ö';
  const checks=[Buffer.from('\ufeff'+csv),Buffer.from('\ufeff'+csv,'utf16le'),Buffer.from(csv,'utf16le'),Buffer.from('\ufeff'+csv,'utf16le').swap16(),Buffer.from(csv,'utf16le').swap16()];
  for(const c of checks)assert.deepEqual(parseCsv(c),[top,['https://example.test','Ä','ö']]);
});
test('only login fields are imported, not notes or ambiguous headers',()=>{
  const header='type,name,login_uri,login_username,login_password\n';
  assert.deepEqual(parseCsv(header+'note,dummy,https://example.test,a,b\nlogin,dummy,https://example.test,u,p'),[top,['https://example.test','u','p']]);
  assert.deepEqual(parseCsv('url,website,username,password\na,b,c,d'),[]);
  assert.deepEqual(parseCsv('name,secret\na,b'),[]);
});
test('broken CSV fails without leaking a credential in the error',()=>{
  for(const body of ['url,username,password\nhttps://example.test,user,"dummy-secret','url,username,password\nhttps://example.test,user,"dummy-secret"x','url,username,password\nhttps://example.test,user,dummy-secret,extra'])assert.throws(()=>parseCsv(body),e=>e.message==='Invalid password CSV');
  assert.throws(()=>parseCsv(Buffer.from([0xff,0xff])),/Invalid password CSV/);
});
test('read actual file bytes and reject oversized file before processing',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sultan-login-fixture-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'dummy.csv');await fs.writeFile(file,Buffer.from('\ufeff'+providers[0][1]+'\n'+providers[0][2],'utf-16le'));
  assert.deepEqual(await readLoginCsvFile(file),expected);
  await fs.truncate(file,32*1024*1024+1);
  await assert.rejects(readLoginCsvFile(file),/Invalid password CSV/);
});
