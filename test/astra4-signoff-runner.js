// Exercise the real orchestration in a disposable synthetic checkout.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {parse}=require('./astra4-signoff');
assert.equal(parse(['out','--static-only']).staticOnly,true);
assert.equal(parse(['out','--chrome=/test/chrome','--repeat=3']).repeat,3);
for(const args of [[],['out'],['out','--static-only','--chrome=/test/chrome'],['out','--chrome=/test/chrome','--repeat=1'],['out','--chrome=/test/chrome','--wat']])assert.throws(()=>parse(args),/Usage:/);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-signoff-runner-'));
try{
  const tests=path.join(temp,'test'),out=path.join(temp,'evidence');fs.mkdirSync(tests);
  fs.copyFileSync(path.join(__dirname,'astra4-signoff.js'),path.join(tests,'astra4-signoff.js'));
  fs.writeFileSync(path.join(tests,'settings-validation.js'),"console.log('intentional failure'); process.exitCode=1;\n");
  fs.writeFileSync(path.join(tests,'settings-locale-search.js'),"console.log('later test passed');\n");
  const call=()=>spawnSync(process.execPath,[path.join(tests,'astra4-signoff.js'),out,'--static-only'],{encoding:'utf8'});
  const first=call();assert.equal(first.status,1,first.stderr);
  const reportPath=path.join(out,'report.json'),original=fs.readFileSync(reportPath,'utf8'),report=JSON.parse(original);
  const results=Object.fromEntries(report.rows.map(row=>[row.name,row.status]));
  assert.equal(results['static-settings-validation'],'fail');
  assert.equal(results['static-settings-locale-search'],'pass');
  assert.equal(results['static-sidebar-contrast'],'missing');
  assert.equal(report.ok,false);
  assert.match(fs.readFileSync(path.join(out,'static-settings-validation.log'),'utf8'),/intentional failure/);
  assert.match(fs.readFileSync(path.join(out,'static-settings-locale-search.log'),'utf8'),/later test passed/);
  const second=call();assert.equal(second.status,1);assert.match(second.stderr,/refusing to overwrite/);
  assert.equal(fs.readFileSync(reportPath,'utf8'),original);
  console.log('PASS sign-off runner continues after failure, records absent tests and protects evidence');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
