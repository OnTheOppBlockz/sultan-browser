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
  fs.writeFileSync(path.join(tests,'capture-geometry-contract.js'),"require('node:test')('synthetic runner fixture',()=>{});\n");
  fs.writeFileSync(path.join(tests,'strip-drop-contract.js'),"require('node:test')('synthetic failing runner fixture',()=>{throw Error('intentional contract failure')});\n");
  fs.writeFileSync(path.join(tests,'print-visual-evidence-check.js'),"require('node:test')('synthetic later runner fixture',()=>{});\n");
  const call=()=>spawnSync(process.execPath,[path.join(tests,'astra4-signoff.js'),out,'--static-only'],{encoding:'utf8'});
  const first=call();assert.equal(first.status,1,first.stderr);
  const reportPath=path.join(out,'report.json'),original=fs.readFileSync(reportPath,'utf8'),report=JSON.parse(original);
  const results=Object.fromEntries(report.rows.map(row=>[row.name,row.status]));
  assert.equal(results['static-settings-validation'],'fail');
  assert.equal(results['static-settings-locale-search'],'pass');
  assert.equal(results['static-sidebar-contrast'],'missing');
  assert.equal(results['static-capture-geometry-contract'],'pass');
  assert.equal(results['static-strip-drop-contract'],'fail');
  assert.equal(results['static-print-visual-evidence-check'],'pass');
  assert.ok(!('browser-print-visual-evidence' in results),'static-only mode must not pretend to run the evidence guard');
  assert.equal(report.ok,false);
  assert.match(fs.readFileSync(path.join(out,'static-settings-validation.log'),'utf8'),/intentional failure/);
  assert.match(fs.readFileSync(path.join(out,'static-settings-locale-search.log'),'utf8'),/later test passed/);
  const second=call();assert.equal(second.status,1);assert.match(second.stderr,/refusing to overwrite/);
  assert.equal(fs.readFileSync(reportPath,'utf8'),original);
  // Full-mode orchestration test, deliberately no real Chromium or screenshot.
  // A local stub package allows the preflight; the matrix/guard scripts below
  // are sentinels, NOT visual evidence.
  const puppeteer=path.join(temp,'node_modules','puppeteer-core');
  fs.mkdirSync(puppeteer,{recursive:true});
  fs.writeFileSync(path.join(puppeteer,'index.js'),'module.exports = {};\n');
  const matrix=path.join(tests,'visual-matrix.js'),guard=path.join(tests,'print-visual-evidence.js');
  fs.writeFileSync(matrix,"const fs=require('node:fs');const assert=require('node:assert/strict');const [chrome,out,repeat]=process.argv.slice(2);assert.equal(repeat,'--repeat=3');fs.mkdirSync(out);fs.writeFileSync(require('node:path').join(out,'matrix-sentinel'),'synthetic');process.exitCode=1;\n");
  fs.writeFileSync(guard,"const fs=require('node:fs');const assert=require('node:assert/strict');const [out,repeat]=process.argv.slice(2);assert.equal(repeat,'--repeat=3');assert.equal(fs.readFileSync(require('node:path').join(out,'matrix-sentinel'),'utf8'),'synthetic');console.log('guard executed after matrix failure');process.exitCode=1;\n");
  const fullOut=path.join(temp,'full'),full=spawnSync(process.execPath,[path.join(tests,'astra4-signoff.js'),fullOut,'--chrome='+process.execPath,'--repeat=3'],{encoding:'utf8'});
  assert.equal(full.status,1,full.stderr);
  const fullReport=JSON.parse(fs.readFileSync(path.join(fullOut,'report.json'),'utf8'));
  const matrixRow=fullReport.rows.find(r=>r.name==='browser-visual-matrix'),guardRow=fullReport.rows.find(r=>r.name==='browser-print-visual-evidence');
  assert.equal(matrixRow.status,'fail');
  assert.equal(guardRow.status,'fail');
  assert.ok(fullReport.rows.indexOf(guardRow)>fullReport.rows.indexOf(matrixRow));
  assert.deepEqual(guardRow.command.slice(1),['test/print-visual-evidence.js',path.join(fullOut,'visual'),'--repeat=3']);
  assert.match(fs.readFileSync(path.join(fullOut,guardRow.log),'utf8'),/guard executed after matrix failure/);
  const blockedOut=path.join(temp,'blocked'),blocked=spawnSync(process.execPath,[path.join(tests,'astra4-signoff.js'),blockedOut,'--chrome='+path.join(temp,'nonexistent-chrome')],{encoding:'utf8'});
  assert.equal(blocked.status,1,blocked.stderr);
  const blockedReport=JSON.parse(fs.readFileSync(path.join(blockedOut,'report.json'),'utf8'));
  assert.equal(blockedReport.rows.find(r=>r.name==='browser-print-visual-evidence').status,'blocked');
  assert.equal(blockedReport.ok,false);
  console.log('PASS sign-off runner continues after failed contracts and matrix, invokes required print guard with exact repeat, records blocked runtime, protects evidence');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
