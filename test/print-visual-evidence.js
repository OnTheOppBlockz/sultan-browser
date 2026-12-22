// P10 #94: verify the print subset of a full visual-matrix --repeat=2..10.
// node test/print-visual-evidence.js <matrix-output> [--repeat=N]
// Checks evidence completeness/status, not visual inspection or native print.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const languages=['en-US','de','ar','he'];
const viewports=[{width:860,height:520,deviceScaleFactor:1.25},{width:1100,height:760,deviceScaleFactor:1}];
const views=['print-invalid-dark','print-web-dark','print-local-dark','print-invalid-light','print-web-light','print-local-light'];
const expected=viewports.flatMap(v=>languages.flatMap(lang=>views.map(view=>({lang,v,view,file:`${lang}-${v.width}x${v.height}-${v.deviceScaleFactor}-${view}.png`}))));
function validate(root,repeats=2){
  if(!Number.isInteger(repeats)||repeats<2||repeats>10)throw Error('Use 2–10 complete passes');
  const issues=[],read=(dir,file)=>{try{return JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));}catch(e){issues.push(`${dir}: missing or invalid ${file}: ${e.message}`);return null;}};
  let baseline;
  for(let n=1;n<=repeats;n++){
    const dir=n===1?root:path.join(root,`repeat-${n}`);const metadata=read(dir,'metadata.json');
    if(n===1)baseline=metadata;
    if(metadata?.version!==1||!metadata.views||typeof metadata.views!=='object'||Array.isArray(metadata.views)){issues.push(`${dir}: invalid matrix metadata`);continue;}
    for(const key of ['browser','platform','arch','timezone','instant']){
      if(typeof metadata[key]!=='string'||!metadata[key])issues.push(`${dir}: missing ${key}`);
      if(n>1&&metadata[key]!==baseline?.[key])issues.push(`${dir}: environment mismatch ${key}`);
    }
    const hashes=new Map();
    for(const {lang,v,view,file} of expected){
      const m=metadata.views[file],prefix=`${dir}: ${file}`;
      if(!m||m.lang!==lang||m.view!==view||Object.keys(v).some(k=>m.viewport?.[k]!==v[k])||!Array.isArray(m.fonts))issues.push(`${prefix}: missing or invalid view metadata`);
      if(n>1&&JSON.stringify(m)!==JSON.stringify(baseline?.views?.[file]))issues.push(`${prefix}: repeat metadata differs`);
      try{
        const bytes=fs.readFileSync(path.join(dir,file));
        if(bytes.length<45||!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||bytes.toString('ascii',12,16)!=='IHDR'||
          bytes.readUInt32BE(16)!==v.width*v.deviceScaleFactor||bytes.readUInt32BE(20)!==v.height*v.deviceScaleFactor||bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')issues.push(`${prefix}: missing PNG header/end or wrong dimensions`);
        hashes.set(file,crypto.createHash('sha256').update(bytes).digest('hex'));
      }catch(e){issues.push(`${prefix}: missing or unreadable PNG`);}
    }
    for(const {lang,v,view,file} of expected.filter(e=>e.view.startsWith('print-web-'))){
      const local=file.replace('print-web-','print-local-'),invalid=file.replace('print-web-','print-invalid-');
      for(const variant of [local,invalid])if(hashes.has(file)&&hashes.get(file)===hashes.get(variant))issues.push(`${dir}: ${file} and ${variant} are byte-identical; inspect distinct dialog states`);
    }
    if(n===1)continue;
    const report=read(dir,'report.json');if(!report||!Array.isArray(report.rows)||!Array.isArray(report.problems)){issues.push(`${dir}: invalid comparison report`);continue;}
    if(report.problems.length)issues.push(`${dir}: comparison has ${report.problems.length} validation problem(s)`);
    for(const {file} of expected){
      const rows=report.rows.filter(row=>row.file===file);
      if(rows.length!==1||rows[0].status!=='match'||rows[0].before!==true||rows[0].after!==true||rows[0].pixels!==0||rows[0].maxDelta!==0)issues.push(`${dir}: missing, duplicate or nonmatching repeat row ${file}`);
    }
  }
  return {expectedPerPass:expected.length,repeats,issues};
}
module.exports={validate,expected};
if(require.main===module){try{
  const [root,opt,...rest]=process.argv.slice(2);if(!root||rest.length||(opt&&!/^--repeat=\d+$/.test(opt)))throw Error('Usage: node test/print-visual-evidence.js <matrix-output> [--repeat=2..10]');
  const result=validate(root,opt?Number(opt.slice(9)):2);for(const issue of result.issues)console.error(issue);
  console.log(`${result.issues.length?'FAIL':'PASS'} print evidence inventory/compare statuses: ${result.expectedPerPass} expected print images per pass, ${result.repeats} passes; ${result.issues.length} issue(s). Inspect gallery; this does not certify the full matrix or native print.`);
  if(result.issues.length)process.exitCode=1;
}catch(e){console.error(e.message);process.exitCode=1;}}
