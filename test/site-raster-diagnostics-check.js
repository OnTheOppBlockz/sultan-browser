// Orchestration and difference-classification unit tests only; fake bytes, no Chromium.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {diagnose,withinButton,parseArgs,printState}=require('./site-raster-diagnostics');
async function fixture(t,{change,changeState,missing,chromiumArgs=[],target='he-site-dark'}={}){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sultan-site-diagnostic-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const output=path.join(root,'evidence');
  let context=0,closed=0;
  const browser={version:async()=> 'synthetic browser fixture only',
    createBrowserContext:async()=>({id:++context,close:async()=>{closed++;}})};
  const captureViews=async(ctx,lang,viewport,inspect)=>{
    assert.equal(lang,target.startsWith('de-')?'de':'he');assert.deepEqual(viewport,{width:1100,height:760,deviceScaleFactor:1});
    if(missing===ctx.id)return;
    let frame=0;
    const page={screenshot:async({path:file})=>{
      const bytes=Buffer.from(change===`${ctx.id}:${++frame}`?'changed mock bytes':'mock bytes');
      fs.writeFileSync(file,bytes);return bytes;
    }};
    page.state=()=>({dpr:1,button:{rect:{x:10,y:20,width:30,height:30},focused:changeState!==`${ctx.id}:${frame+1}`}});
    await inspect(page,'unrelated',[]);
    await inspect(page,target.endsWith('site-dark')?'site-dark':'print-web-dark',[]);
  };
  const settle=async()=>['mock font'];
  const difference=async(_,a,b)=>a.equals(b)?{pixels:0,maxDelta:0}:{pixels:2,maxDelta:1,bounds:{minX:11,minY:21,maxX:12,maxY:22}};
  const params={browser,captureViews,settle,difference,output,chromiumArgs,target,observe:async page=>page.state()};
  const result=await diagnose(params);
  assert.equal(closed,3);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(output,'diagnostics.json'),'utf8')),result);
  return {result,params,output};
}
test('records 12 captures, 17 strict comparisons, hashes, and refuses overwrite',async t=>{
  const {result,params,output}=await fixture(t);
  assert.equal(result.ok,true);
  assert.equal(result.captures.length,12);assert.equal(result.comparisons.length,17);
  assert.equal(result.comparisons.filter(r=>r.kind==='same document').length,9);
  assert.equal(result.comparisons.filter(r=>r.kind==='fresh context').length,2);
  assert.equal(result.comparisons.filter(r=>r.kind==='global baseline').length,6);
  assert.ok(result.captures.every(r=>/^[a-f0-9]{64}$/.test(r.sha256)&&fs.existsSync(path.join(output,r.file))));
  await assert.rejects(diagnose(params),/refusing to overwrite/);
});
test('a two-pixel one-channel delta fails, with same-document and global comparison',async t=>{
  const {result}=await fixture(t,{change:'2:2'});
  assert.equal(result.ok,false);const rows=result.comparisons.filter(r=>r.status==='unstable');
  assert.equal(rows.length,2);assert.ok(rows.every(r=>r.pixels===2&&r.maxDelta===1&&r.insideButton===true&&r.stateEqual));
  assert.deepEqual(rows.map(r=>r.kind),['same document','global baseline']);
});
test('identical images with different DOM focus state are not reported as match',async t=>{
  const {result}=await fixture(t,{changeState:'3:2'});
  assert.equal(result.ok,false);
  assert.equal(result.comparisons.filter(r=>r.status==='state or fonts changed').length,2);
});
test('missing view makes the run fail even after other contexts execute',async t=>{
  const {result}=await fixture(t,{missing:2});
  assert.equal(result.ok,false);assert.equal(result.captures.length,8);
  assert.match(result.errors[0],/Target view absent in context 2/);
});
test('pixel extent is classified against the actual device-scaled button rectangle',()=>{
  const state={dpr:1.25,button:{rect:{x:10,y:20,width:30,height:30}}};
  assert.equal(withinButton({minX:12,minY:25,maxX:49,maxY:62},state),true);
  assert.equal(withinButton({minX:11,minY:25,maxX:49,maxY:62},state),false);
  assert.equal(withinButton(null,state),null);
});

test('raster-path experiment must be explicit, separately recorded, and never accepts arbitrary flags',async t=>{
  assert.deepEqual(parseArgs(['/chrome','fresh']).chromiumArgs,[]);
  const diagnostic=parseArgs(['/chrome','other','--disable-partial-raster']);
  assert.deepEqual(diagnostic.chromiumArgs,['--disable-partial-raster']);
  for(const args of [[],['/chrome'],['/chrome','out','--no-sandbox'],['/chrome','out','--disable-partial-raster','--disable-partial-raster']])assert.throws(()=>parseArgs(args),/Usage:/);
  const {result}=await fixture(t,{chromiumArgs:diagnostic.chromiumArgs});
  assert.deepEqual(result.chromiumArgs,['--disable-partial-raster']);
  assert.equal(result.ok,true);
});

test('print targets are explicit and preserve strict counts and differences independently',async t=>{
  for(const [target,lang] of [['de-print-web-dark','de'],['he-print-web-dark','he']]){
    const parsed=parseArgs(['/chrome','fresh','--target='+target,'--disable-partial-raster']);
    assert.equal(parsed.target,target);
    assert.deepEqual(parsed.chromiumArgs,['--disable-partial-raster']);
    const {result}=await fixture(t,{target,change:'2:2'});
    assert.equal(result.language,lang);
    assert.equal(result.view,'print-web-dark');
    assert.equal(result.target,target);
    assert.equal(result.captures.length,12);
    assert.equal(result.comparisons.length,17);
    assert.equal(result.ok,false);
    assert.equal(result.comparisons.filter(r=>r.status==='unstable').length,2);
  }
  assert.equal(parseArgs(['/chrome','fresh']).target,'he-site-dark');
  for (const flags of [['--target=ar-print-web-dark'],['--target='],['--target=he-site-dark','--target=de-print-web-dark']]) {
    assert.throws(()=>parseArgs(['/chrome','fresh',...flags]),/Usage:/);
  }
});

test('print observation records clipped Cancel geometry and focused margin without changing DOM',async()=>{
  const node=(id,rect={x:10,y:20,width:30,height:40})=>({
    id,getBoundingClientRect:()=>rect,matches:selector=>id==='print-margin'&&selector===':focus-visible'
  });
  const cancel=node('print-cancel',{x:274,y:486,width:179,height:35});
  const margin=node('print-margin');
  const panel=node('card');
  const form={...node('print-form'),querySelectorAll:()=>[cancel]};
  const modal={hidden:false,querySelector:selector=>selector==='.card'?panel:null};
  const nodes={'#modal':modal,'#print-form':form,'#print-cancel':cancel,'#print-margin':margin,'#save-pdf':node('save-pdf'),'#save-html':node('save-html')};
  const previous={document:global.document,getComputedStyle:global.getComputedStyle,devicePixelRatio:global.devicePixelRatio};
  try {
    global.document={querySelector:s=>nodes[s],documentElement:{dir:'rtl'},activeElement:margin};
    global.getComputedStyle=()=>({clipPath:'polygon(6px 0, 100% 0, 100% 100%, 0 100%, 0 6px)',getPropertyValue:()=> '1'});
    global.devicePixelRatio=1;
    const state=await printState({evaluate:async fn=>fn()});
    assert.equal(state.activeId,'print-margin');
    assert.equal(state.margin.focusVisible,true);
    assert.equal(state.button.focused,false);
    assert.equal(state.button.style.clipPath.startsWith('polygon('),true);
    assert.deepEqual(state.actions.map(action=>action.id),['print-cancel']);
    assert.equal(withinButton({minX:276,minY:486,maxX:279,maxY:489},state),true);
    modal.hidden=true;
    await assert.rejects(printState({evaluate:async fn=>fn()}),/Expected the open web print fixture/);
  }finally{
    for (const [key,value] of Object.entries(previous)) {
      if(value===undefined)delete global[key];else global[key]=value;
    }
  }
});
