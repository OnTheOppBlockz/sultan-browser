'use strict';
// Exact #334/#336 hosted Windows verification only. No product staging or tolerance changes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync,execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const base='40c359b0b9bcec474316f06db4264742da887593';
const pins={
  'test/snapshot.js':'d51c5a63b3b17380a0a9a70b6ee5ca1a99c57f38',
  'test/speed-feedback.js':'e4766a27c812b505fd135a07028aeb4faef445ab',
  'test/appearance.js':'90a7a0417384c76da44fc6337e65c5e864b38db8',
  'test/menu-pointer.js':'64d125411bd5efaf5a77b61065fee69548145b5f',
  'test/alert-contrast.js':'4b21ab1ddeb4069c31ea2b9789121e24f78d60ee',
  'test/astra4-signoff.js':'7482ef2b6cfc1a63625282ffe02beeeccc0bc253'
};
const extra=['bookmarks-ui','download-states','find','history','lazy-panels','media-sources','palette','panel-lifetime','reader','restore','shortcuts','site-info','site-zoom','speed-dial','tab-audio','tab-cleanup','tab-duplicate','tab-search-selection','translation-picker'];
const views=['audio','favs','history','downloads','settings','toolbar','find','palette','snapshot','annotation','settings-light','site-light','site-dark','quick-scaled','print-invalid-light','print-invalid-dark','print-web-light','print-web-dark','print-local-light','print-local-dark'];
const expectedViews=()=>new Set(['en-US','de','ar','he'].flatMap(lang=>['860x520-1.25','1100x760-1'].flatMap(size=>views.map(view=>[lang,size,view].join('-')+'.png'))));
function assertSignoff(report,head){
  assert.equal(report.git.head,head,'signoff uses exact wrapper HEAD');
  assert.equal(report.mode,'static-and-browser');
  assert.equal(report.ok,true);
  assert.ok(report.rows.length>=160,'at least the original complete #245 sign-off rows');
  const names=new Set();
  for(const row of report.rows){assert.equal(row.status,'pass',row.name);assert(!names.has(row.name),'duplicate row '+row.name);names.add(row.name);}
  assert.deepEqual(report.counts,{pass:report.rows.length,fail:0,missing:0,blocked:0});
  for(const name of ['static-print-accessibility','browser-print-accessibility','browser-accessibility','browser-alert-contrast','browser-visual-matrix','browser-print-visual-evidence','browser-appearance','browser-appearance-locales'])assert(names.has(name),'missing required '+name);
}
function assertVisual(first,second,comparison){
  const expected=expectedViews();
  assert.match(first.browser,/Chrome\/159\./);
  assert.match(second.browser,/Chrome\/159\./);
  assert.deepEqual(Object.keys(first.views).sort(),[...expected].sort());
  assert.deepEqual(Object.keys(second.views).sort(),[...expected].sort());
  assert.deepEqual(comparison.problems,[]);
  assert.equal(comparison.rows.length,160);
  for(const row of comparison.rows){
    assert(expected.delete(row.file),'duplicate or unexpected '+row.file);
    assert(row.before===true&&row.after===true&&row.status==='match'&&row.pixels===0&&row.maxDelta===0,row.file);
  }
  assert.equal(expected.size,0);
}
function run(chrome){
  assert.equal(process.platform,'win32');
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.GITHUB_REF,'refs/heads/verify/windows/astra7-print334-full-retry');
  assert(chrome&&fs.existsSync(chrome),'Hosted Chrome required');
  const git=(...args)=>execFileSync('git',args,{cwd:root,timeout:120000,maxBuffer:64000000}).toString().trim();
  assert.equal(git('rev-parse','HEAD^'),base);
  const head=git('rev-parse','HEAD');
  for(const [name,sha] of Object.entries(pins))assert.equal(git('hash-object','--no-filters',name),sha,name);
  const dir=path.join(root,'evidence','critical-expanded');
  fs.mkdirSync(dir);
  const rows=[];
  const failures=[];
  function check(name,args){
    const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',timeout:900000,maxBuffer:16*1024*1024});
    const log=[r.stdout,r.stderr,r.error?.message].filter(Boolean).join('\n');
    fs.writeFileSync(path.join(dir,name+'.log'),log);
    const row={name,status:r.status,pass:r.status===0&&!r.error};
    rows.push(row);
    if(!row.pass)failures.push(name);
    fs.writeFileSync(path.join(dir,'summary.json'),JSON.stringify({head,base,pins,rows},null,2));
    console.log('CRITICAL_EXPANDED',JSON.stringify(row));
    console.log(log.slice(row.pass?-1000:-4000));
    return row.pass;
  }
  // Existing #245 takeover checks, on the exact new product rather than historical staged source.
  check('snapshot',['test/snapshot.js',chrome]);
  check('speed-feedback',['test/speed-feedback.js',chrome]);
  for(const name of ['bookmarks','downloads'])check(name,['test/'+name+'.js']);
  for(const name of ['toolbar',...extra])check(name,['test/'+name+'.js',chrome]);
  check('appearance-all',['test/appearance.js',chrome,'--all-languages']);
  check('legacy-visual',['test/visual-regression.js',chrome,path.join(dir,'screens')]);
  check('performance',['test/performance.js',chrome,root,'11']);
  check('menu-pointer',['test/menu-pointer.js',chrome]);
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'astra7-axe-'));
  try{
    const npm=path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js');
    execFileSync(process.execPath,[npm,'install','--prefix',temp,'--ignore-scripts','--no-save','--no-package-lock','--no-audit','--no-fund','axe-core@4.14.1'],{cwd:temp,timeout:120000});
    const axe=path.join(temp,'node_modules','axe-core','axe.min.js');
    assert(fs.existsSync(axe));
    const suite=path.join(dir,'full');
    check('full',['test/astra4-signoff.js',suite,'--chrome='+chrome,'--axe='+axe,'--repeat=2']);
    const read=(...parts)=>JSON.parse(fs.readFileSync(path.join(suite,...parts),'utf8'));
    const report=read('report.json');
    assertSignoff(report,head);
    assert.match(fs.readFileSync(path.join(suite,'browser-accessibility.log'),'utf8'),/checks: 40, failures: 0/);
    const inventory=fs.readFileSync(path.join(suite,'browser-print-visual-evidence.log'),'utf8');
    assert.match(inventory,/48 expected print images per pass, 2 passes; 0 issue\(s\)/);
    assertVisual(read('visual','metadata.json'),read('visual','repeat-2','metadata.json'),read('visual','repeat-2','report.json'));
    assert.deepEqual(failures,[]);
    console.log('CRITICAL_EXPANDED_PASS '+JSON.stringify({head,signoffRows:report.rows.length,expandedRows:rows.length,axe:40,visual:160,printPerPass:48,passes:2}));
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
}
if(require.main===module){try{run(process.argv[2])}catch(e){console.error(e.stack||e);process.exitCode=1;}}
module.exports={assertSignoff,assertVisual,expectedViews};
