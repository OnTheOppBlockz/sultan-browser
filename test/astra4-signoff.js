// Run all Astra 4 synthetic sign-off checks without stopping after a failed suite.
// See ASTRA4-SIGNOFF.md. This runner never merges or launches native Electron.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const usage='Usage: node test/astra4-signoff.js <new evidence directory> --static-only | --chrome=<path> [--axe=<path>] [--repeat=2..10]';
function parse(args){
  const [out,...flags]=args, values={};
  if(!out||out.startsWith('--')) throw Error(usage);
  for(const flag of flags){
    const m=flag.match(/^--(chrome|axe|repeat)=(.+)$/);
    const key=flag==='--static-only'?'static':m?.[1];
    if(!key||key in values)throw Error(usage);
    values[key]=m?.[2]||true;
  }
  if(values.static&&(values.chrome||values.axe||values.repeat)||!values.static&&!values.chrome)throw Error(usage);
  const repeat=Number(values.repeat||2);
  if(!Number.isInteger(repeat)||repeat<2||repeat>10)throw Error(usage);
  return {out:path.resolve(out),staticOnly:!!values.static,chrome:values.chrome&&path.resolve(values.chrome),axe:values.axe&&path.resolve(values.axe),repeat};
}
const staticSuites=['settings-validation','settings-locale-search','sidebar-contrast','group-contrast','alert-contrast','tab-preview-scale','print-accessibility','page-export','visual-matrix-node','sounds','i18n-completeness','astra4-signoff-runner'];
const nodeTestSuites=['capture-geometry-contract','strip-drop-contract','print-visual-evidence-check'];
const browserSuites=['forced-colors','panel-keys','shell-scale','tab-preview-scale','large-type','rtl-layout','appearance','appearance-locales','strip-integration','tab-overflow','compact-tabs','tab-groups','tab-cards','reopen-group','settings-layout','settings-recovery','saved-layout','media-layout','capture-search','sidebar-contrast','group-contrast','alert-contrast','visual-matrix-check','print-accessibility'];
function gitInfo(){
  const get=args=>{const r=spawnSync('git',args,{cwd:root,encoding:'utf8'});return r.status===0?r.stdout.trim():null;};
  const status=get(['status','--porcelain']);
  return {head:get(['rev-parse','HEAD']),dirty:status===null?null:status!==''};
}
function run(config){
  if(fs.existsSync(config.out))throw Error('Choose a new evidence directory; refusing to overwrite '+config.out);
  fs.mkdirSync(path.dirname(config.out),{recursive:true});
  fs.mkdirSync(config.out);
  const report={version:1,startedAt:new Date().toISOString(),mode:config.staticOnly?'static':'static-and-browser',root,git:gitInfo(),node:process.version,platform:process.platform,arch:process.arch,rows:[]};
  const save=()=>fs.writeFileSync(path.join(config.out,'report.json'),JSON.stringify(report,null,2));
  function record(row){report.rows.push(row);save();console.log(row.status.toUpperCase(),row.name,row.reason||'');}
  function execute(name,command,args,required){
    if(required&&!fs.existsSync(path.join(root,required))){record({name,status:'missing',reason:'Missing required test '+required});return;}
    const log=name+'.log',fd=fs.openSync(path.join(config.out,log),'wx');
    const start=Date.now();let result;
    try{result=spawnSync(command,args,{cwd:root,stdio:['ignore',fd,fd],timeout:20*60*1000});}
    finally{fs.closeSync(fd);}
    record({name,status:result.status===0&&!result.error?'pass':'fail',command:[command,...args],exit:result.status,signal:result.signal,reason:result.error?.message,elapsedMs:Date.now()-start,log});
  }
  const scripts=['.','test','tools'].flatMap(dir=>fs.existsSync(path.join(root,dir))?fs.readdirSync(path.join(root,dir)).filter(file=>file.endsWith('.js')).map(file=>path.join(dir,file)):[]);
  for(const script of scripts)execute('syntax-'+script.replace(/[\\/]/g,'-'),process.execPath,['--check',script],script);
  for(const name of staticSuites)execute('static-'+name,process.execPath,['test/'+name+'.js'],'test/'+name+'.js');
  for(const name of nodeTestSuites)execute('static-'+name,process.execPath,['--test','test/'+name+'.js'],'test/'+name+'.js');
  if(!config.staticOnly){
    let blocker;
    try{require.resolve('puppeteer-core',{paths:[root]});}
    catch{blocker='puppeteer-core is not installed';}
    const version=spawnSync(config.chrome,['--version'],{cwd:root,encoding:'utf8',timeout:15000});
    if(version.status!==0)blocker=[blocker,'Chromium executable did not respond to --version'].filter(Boolean).join('; ');
    report.chromium=version.stdout?.trim()||null;
    const axe=config.axe||(()=>{try{return require.resolve('axe-core/axe.min.js',{paths:[root]});}catch{return null;}})();
    const suite=(name,args)=>{
      if(blocker){record({name:'browser-'+name,status:'blocked',reason:blocker});return;}
      if(name==='accessibility'&&(!axe||!fs.existsSync(axe))){record({name:'browser-accessibility',status:'blocked',reason:'Provide --axe=<axe-core/axe.min.js path>'});return;}
      execute('browser-'+name,process.execPath,['test/'+name+'.js',config.chrome,...args],'test/'+name+'.js');
    };
    for(const name of browserSuites)suite(name,[]);
    suite('accessibility',axe?[axe]:[]);
    const visual=path.join(config.out,'visual'),repeatFlag='--repeat='+config.repeat;
    suite('visual-matrix',[visual,repeatFlag]);
    // The full-matrix comparator can pass if the same required views are absent
    // from both runs. Independently validate the print inventory, even if the
    // matrix failed, so incomplete evidence cannot look like successful sign-off.
    if(blocker)record({name:'browser-print-visual-evidence',status:'blocked',reason:blocker});
    else execute('browser-print-visual-evidence',process.execPath,['test/print-visual-evidence.js',visual,repeatFlag],'test/print-visual-evidence.js');
  }
  report.finishedAt=new Date().toISOString();
  report.counts=Object.fromEntries(['pass','fail','missing','blocked'].map(status=>[status,report.rows.filter(row=>row.status===status).length]));
  report.ok=report.rows.every(row=>row.status==='pass');save();
  console.log(JSON.stringify(report.counts),path.join(config.out,'report.json'));
  return report;
}
if(require.main===module){try{if(!run(parse(process.argv.slice(2))).ok)process.exitCode=1;}
catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={parse,run};
