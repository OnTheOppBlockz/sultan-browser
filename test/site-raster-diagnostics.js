// Focused synthetic diagnosis for recurrent site-dark and print-web-dark variance.
// No tolerance, retry-until-pass, app mutations, masking, or baseline replacement.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const viewport = {width:1100,height:760,deviceScaleFactor:1};
const contexts = 3, frames = 4;
const targets = new Map([
  ['he-site-dark', {language:'he',viewName:'site-dark',observe:siteState}],
  ['he-print-web-dark', {language:'he',viewName:'print-web-dark',observe:printState}],
  ['de-print-web-dark', {language:'de',viewName:'print-web-dark',observe:printState}],
]);
const defaultTarget = 'he-site-dark';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

async function siteState(page) {
  return page.evaluate(() => {
    const button = document.querySelector('#url-lock'), panel = document.querySelector('#site-info');
    if (!button || !panel || !panel.matches(':popover-open')) throw Error('Expected the open Site information fixture');
    const rect = node => {
      const {x,y,width,height} = node.getBoundingClientRect();
      return {x,y,width,height};
    };
    const styles = node => {
      const computed = getComputedStyle(node);
      return Object.assign(Object.fromEntries(['color','backgroundColor','borderColor','borderRadius','clipPath','boxShadow','outlineColor','outlineWidth','outlineOffset','stroke','strokeWidth','fill','opacity','transform','transformOrigin','filter','shapeRendering','zoom'].map(key => [key,computed[key]])),{corner:computed.getPropertyValue('--c')});
    };
    return {
      dpr:devicePixelRatio, dir:document.documentElement.dir,
      scale:getComputedStyle(document.documentElement).getPropertyValue('--shell-scale'),
      button:{rect:rect(button),style:styles(button),hover:button.matches(':hover'),
        focused:document.activeElement===button,focusVisible:button.matches(':focus-visible'),expanded:button.getAttribute('aria-expanded')},
      svg:[...button.querySelectorAll('svg, svg *')].map(node => ({
        tag:node.localName,rect:rect(node),style:styles(node)
      })),
      panel:{rect:rect(panel),style:styles(panel)}
    };
  });
}
async function printState(page) {
  return page.evaluate(() => {
    const modal = document.querySelector('#modal'), panel = modal?.querySelector('.card');
    const form = document.querySelector('#print-form'), button = document.querySelector('#print-cancel');
    const margin = document.querySelector('#print-margin');
    if (!modal || modal.hidden || !panel || !form || !button || !margin ||
        !document.querySelector('#save-pdf') || !document.querySelector('#save-html')) {
      throw Error('Expected the open web print fixture');
    }
    const inspect = node => {
      const {x,y,width,height} = node.getBoundingClientRect();
      const css = getComputedStyle(node);
      return {
        rect:{x,y,width,height},
        style:Object.fromEntries(['color','backgroundColor','borderColor','borderRadius',
          'clipPath','boxShadow','outlineColor','outlineStyle','outlineWidth','outlineOffset',
          'opacity','transform','transformOrigin','filter','zoom'].map(key => [key,css[key]])),
        corner:css.getPropertyValue('--c'),
        hover:node.matches(':hover'),focused:document.activeElement===node,
        focusVisible:node.matches(':focus-visible')
      };
    };
    return {
      dpr:devicePixelRatio,dir:document.documentElement.dir,
      scale:getComputedStyle(document.documentElement).getPropertyValue('--shell-scale'),
      activeId:document.activeElement?.id || '',
      button:inspect(button),panel:inspect(panel),form:inspect(form),margin:inspect(margin),
      actions:[...form.querySelectorAll('.print-actions button')].map(node=>({id:node.id,...inspect(node)}))
    };
  });
}
function withinButton(bounds,state) {
  if (!bounds || !state?.button?.rect || !state.dpr) return null;
  const r = state.button.rect, d = state.dpr;
  return bounds.minX >= Math.floor(r.x*d) && bounds.minY >= Math.floor(r.y*d) &&
    bounds.maxX < Math.ceil((r.x+r.width)*d) && bounds.maxY < Math.ceil((r.y+r.height)*d);
}

async function diagnose({browser,comparePage,captureViews,settle,difference,output,observe,chromiumArgs=[],target=defaultTarget}) {
  const selected=targets.get(target);
  if(!selected)throw Error('Unknown diagnostic target: '+target);
  const {language,viewName}=selected;
  observe=observe||selected.observe;
  if (fs.existsSync(output)) throw Error('Choose a new diagnostic directory; refusing to overwrite '+output);
  fs.mkdirSync(output,{recursive:true});
  const result = {version:1,browser:await browser.version(),platform:process.platform,arch:process.arch,chromiumArgs:[...chromiumArgs],target,language,viewport,view:viewName,expectedContexts:contexts,expectedFramesPerContext:frames,captures:[],comparisons:[],errors:[]};
  const save = () => fs.writeFileSync(path.join(output,'diagnostics.json'),JSON.stringify(result,null,2));
  let baseline;
  async function compare(kind,reference,current) {
    const comparison={kind,before:reference.file,after:current.file,
      stateEqual:JSON.stringify(reference.state)===JSON.stringify(current.state),
      fontsEqual:JSON.stringify(reference.fonts)===JSON.stringify(current.fonts)};
    try {
      Object.assign(comparison,await difference(comparePage,fs.readFileSync(path.join(output,reference.file)),fs.readFileSync(path.join(output,current.file))));
      comparison.insideButton=withinButton(comparison.bounds,current.state);
      comparison.status=comparison.sizes?'resized':comparison.pixels===0?(comparison.stateEqual&&comparison.fontsEqual?'match':'state or fonts changed'):comparison.pixels>0?'unstable':'invalid comparison';
    } catch (error) {
      comparison.status='comparison failed';comparison.error=String(error.message||error);
    }
    result.comparisons.push(comparison);save();
  }
  for(let c=1;c<=contexts;c++){
    let context, seen=0;
    try{
      context=await browser.createBrowserContext();
      await captureViews(context,language,viewport,async(page,view,fonts)=>{
        if(view!==viewName)return;
        if(++seen!==1)throw Error('Duplicate target view in context '+c);
        let first;
        for(let frame=1;frame<=frames;frame++){
          const settledFonts=await settle(page);
          const state=await observe(page);
          const file='context-'+c+'-frame-'+frame+'.png';
          const bytes=Buffer.from(await page.screenshot({path:path.join(output,file)}));
          const current={context:c,frame,file,sha256:sha(bytes),state,fonts:settledFonts||fonts};
          result.captures.push(current);save();
          if(!baseline)baseline=current;
          if(!first){
            first=current;
            if(c>1)await compare('fresh context',baseline,current);
          }else{
            await compare('same document',first,current);
            if(c>1)await compare('global baseline',baseline,current);
          }
        }
      });
      if(seen!==1)throw Error('Target view absent in context '+c);
    }catch(error){result.errors.push('Context '+c+': '+String(error.message||error));}
    finally{if(context)try{await context.close();}catch(error){result.errors.push('Close context '+c+': '+String(error.message||error));}}
  }
  result.ok=result.captures.length===contexts*frames &&
    result.comparisons.length===contexts*(frames-1)+(contexts-1)*frames &&
    result.errors.length===0 && result.comparisons.every(c=>c.status==='match');
  save();
  return result;
}
function parseArgs(args) {
  const [executablePath,output,...flags]=args;
  const targetFlags=flags.filter(flag=>flag.startsWith('--target='));
  const chromiumArgs=flags.filter(flag=>flag==='--disable-partial-raster');
  const target=targetFlags.length?targetFlags[0].slice('--target='.length):defaultTarget;
  if(!executablePath||!output||executablePath.startsWith('--')||output.startsWith('--')||
     targetFlags.length>1||chromiumArgs.length>1||targetFlags.length+chromiumArgs.length!==flags.length||
     !targets.has(target)){
    throw Error('Usage: node test/site-raster-diagnostics.js <Chromium> <new directory> [--target=he-site-dark|he-print-web-dark|de-print-web-dark] [--disable-partial-raster]');
  }
  return {executablePath,output,chromiumArgs,target};
}
async function run(...args) {
  const {executablePath,output,chromiumArgs,target}=parseArgs(args);
  if(fs.existsSync(output))throw Error('Choose a new diagnostic directory; refusing to overwrite '+output);
  const {captureViews,settle}=require('./visual-regression');
  const {difference}=require('./visual-matrix');
  const browser=await require('puppeteer-core').launch({executablePath,pipe:true,args:chromiumArgs});
  try {
    const comparePage=await browser.newPage();
    await comparePage.setOfflineMode(true);
    const result=await diagnose({browser,comparePage,captureViews,settle,difference,output,chromiumArgs,target});
    console.log(JSON.stringify({ok:result.ok,captures:result.captures.length,comparisons:result.comparisons.length,
      differences:result.comparisons.filter(c=>c.status!=='match'),errors:result.errors},null,2));
    if(!result.ok)process.exitCode=1;
  }finally{await browser.close();}
}
module.exports={diagnose,withinButton,parseArgs,printState};
if(require.main===module)run(...process.argv.slice(2)).catch(error=>{console.error(error);process.exitCode=1;});
