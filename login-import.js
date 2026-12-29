'use strict';
// Read only password CSV fields needed by Sultan. No vault or Electron access.
// Limits prevent importing an accidentally selected giant file into memory.
const fs = require('node:fs/promises');
const MAX_BYTES = 32 * 1024 * 1024, MAX_ROWS = 100000, MAX_COLUMNS = 128, MAX_FIELD = 1024 * 1024;
const invalid = () => { throw new Error('Invalid password CSV'); };
const aliases = [
  new Set(['url','website','origin','login_uri','web_site','login_url']),
  new Set(['username','user_name','login_username','login_name','user','email']),
  new Set(['password','login_password'])
];
const normal = value => value.trim().toLowerCase().replace(/[\s-]+/g,'_');

function decode(input) {
  if(typeof input === 'string') {
    if(Buffer.byteLength(input)>MAX_BYTES) invalid();
    return input.replace(/^\ufeff/,'');
  }
  if(!Buffer.isBuffer(input) || input.length>MAX_BYTES) invalid();
  let encoding='utf-8';
  if(input[0]===0xff && input[1]===0xfe) encoding='utf-16le';
  else if(input[0]===0xfe && input[1]===0xff) encoding='utf-16be';
  else if(input.length>=8) {
    // Headers are ASCII even when credentials are not. Detect only a strong
    // alternating NUL pattern in the first few bytes of a BOM-less UTF-16 file.
    const n=Math.min(16,input.length-(input.length%2));
    let odds=0,evens=0;
    for(let i=0;i<n;i+=2){if(input[i]===0)evens++;if(input[i+1]===0)odds++;}
    if(odds===n/2 && evens===0) encoding='utf-16le';
    else if(evens===n/2 && odds===0) encoding='utf-16be';
  }
  try {return new TextDecoder(encoding,{fatal:true}).decode(input).replace(/^\ufeff/,'');}
  catch {invalid();}
}

// Parse CSV with CRLF/LF/CR, escaped quotes, and embedded delimiters and
// newlines. afterQuote rejects trailing nonseparators rather than silently
// changing a credential. Never include a field value in an error.
function parse(text, delimiter, firstOnly=false) {
  const rows=[];let row=[],cell='',quoted=false,afterQuote=false;
  const pushCell=()=>{if(row.length>=MAX_COLUMNS)invalid();row.push(cell);cell='';afterQuote=false;};
  const pushRow=()=>{pushCell();if(row.some(x=>x!=='')){if(rows.length>=MAX_ROWS+1)invalid();rows.push(row);}row=[];};
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){
      if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;afterQuote=true;}}
      else cell+=c;
    }else if(c===delimiter){pushCell();}
    else if(c==='\r'||c==='\n'){
      if(c==='\r'&&text[i+1]==='\n')i++;
      pushRow();if(firstOnly&&rows.length)return rows;
    }else if(c==='"'){
      if(cell||afterQuote)invalid();
      quoted=true;
    }else{
      if(afterQuote)invalid();
      cell+=c;
    }
    if(cell.length>MAX_FIELD)invalid();
  }
  if(quoted)invalid();
  if(cell||afterQuote||row.length)pushRow();
  return rows;
}
function columns(head) {
  const names=head.map(normal);
  const indexes=aliases.map(set=>names.map((n,i)=>set.has(n)?i:-1).filter(i=>i!==-1));
  // Proton Pass CSV has two distinct identifier columns, not two aliases
  // for the same column. Recognize its typed export signature before allowing
  // the pair; generic CSVs with conflicting column names remain ambiguous.
  const protonFields=['type','name','url','password','note','createtime','modifytime','vault'];
  const proton=protonFields.every(n=>names.includes(n));
  let email=-1;
  if(proton){
    if(protonFields.some(n=>names.filter(v=>v===n).length!==1) || names.filter(n=>n==='username').length>1)return null;
    const user=names.indexOf('username');
    email=names.indexOf('email');
    if(names.filter(n=>n==='email').length>1 || indexes[1].some(i=>i!==user&&i!==email))return null;
    indexes[1]=[user];
  }
  // A password-only login needs a site and a password, not an identifier.
  // Keep the canonical username column even if the source omitted it entirely.
  if(indexes[0].length!==1 || indexes[2].length!==1 || indexes[1].length>1)return null;
  const type=proton||names.includes('login_uri')?names.indexOf('type'):-1;
  // Keep unsupported user data on disk. Labels and timestamps are metadata;
  // notes, OTP secrets, custom fields, other identifiers and unknown fields
  // are not representable in Sultan's three-field login.
  const metadata = new Set(['name','title','folder','group','grouping','vault','favorite','fav','icon','guid','timecreated','timelastused','timepasswordchanged','createtime','modifytime','created','last_modified','formactionorigin','reprompt']);
  const chosen = indexes.flat().concat(type,email);
  const extra = names.flatMap((name,i)=>!chosen.includes(i) && !metadata.has(name) ? [{ i, flag: /^archived(?:_status)?$/.test(name) }] : []);
  return {indexes:indexes.map(a=>a[0]??-1),type,email,extra};
}
function parseCsv(input) {
  let text=decode(input);
  const sep=/^sep=([,;])(?:\r\n|\r|\n)/i.exec(text);
  if(sep)text=text.slice(sep[0].length);
  let delimiter, selected;
  for(const d of sep?[sep[1]]:[',',';']){
    let head;try{head=parse(text,d,true)[0];}catch{continue;}
    const match=head&&columns(head);
    if(match){if(selected)invalid();delimiter=d;selected=match;}
  }
  if(!selected)return []; // existing caller reports an unrecognized header
  const rows=parse(text,delimiter);
  const width=rows.shift().length, result=[['url','username','password']];
  let skipped=0; // notes, cards and the like: the file still holds the only copy
  for(const row of rows){
    if(row.length!==width)invalid();
    if(selected.type>=0 && normal(row[selected.type])!=='login'){skipped++;continue;}
    const entry=selected.indexes.map(i=>i<0?'':row[i]);
    const hasExtra=selected.extra.some(({i,flag})=>row[i]!=='' && !(flag && ['0','false'].includes(normal(row[i])))) ||
      (selected.email>=0 && entry[1] && row[selected.email] && entry[1]!==row[selected.email]);
    if(selected.email>=0 && entry[1]==='')entry[1]=row[selected.email];
    Object.defineProperty(entry,'hasExtra',{value:!!hasExtra});
    result.push(entry);
  }
  Object.defineProperty(result,'skipped',{value:skipped});
  return result;
}
async function readLoginCsvFile(file) {
  const handle=await fs.open(file,'r');
  let bytes;
  try {
    const stat=await handle.stat();
    if(!stat.isFile()||stat.size>MAX_BYTES)invalid();
    bytes=Buffer.alloc(stat.size+1);
    let at=0;
    while(at<bytes.length){
      const {bytesRead}=await handle.read(bytes,at,bytes.length-at,null);
      if(!bytesRead)break;
      at+=bytesRead;
    }
    if(at!==stat.size)invalid();
    return parseCsv(bytes.subarray(0,at));
  } finally {if(bytes)bytes.fill(0);await handle.close();}
}
module.exports={parseCsv,readLoginCsvFile};

