// Root-cause diagnostic only: never substitute this for the full visual gate.
// node test/hebrew-site-raster-diagnostic.js <Chromium> <new directory> [2..10 repeats]
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { difference } = require('./visual-matrix');
const viewport = {width:1100,height:760,deviceScaleFactor:1};
const lang = 'he', target = 'site-dark';

function summarize(rows) {
  function count(mode) {
    return rows.filter(r => r.mode === mode && (r.pixels !== 0 || !r.metadataMatch || r.sizes)).length;
  }
  return {defaultDifferences:count('default'), diagnosticDifferences:count('disable-partial-raster')};
}
async function inspect(page) {
  return page.evaluate(() => {
    const selectors = ['.toolbar','.url-wrap','.url-frame','#url','#url-lock','#site-info'];
    const elements = Object.fromEntries(selectors.map(selector => {
      const e = document.querySelector(selector);
      if (!e) throw Error('Missing ' + selector);
      const r = e.getBoundingClientRect(), c = getComputedStyle(e);
      return [selector,{rect:[r.x,r.y,r.width,r.height],background:c.background,
        clipPath:c.clipPath,borderRadius:c.borderRadius,filter:c.filter,
        direction:c.direction,transform:c.transform,opacity:c.opacity,boxShadow:c.boxShadow}];
    }));
    return {elements,active:document.activeElement?.id,devicePixelRatio,
      scale:getComputedStyle(document.documentElement).getPropertyValue('--shell-scale'),
      font:getComputedStyle(document.body).fontFamily,
      points:[[262,66],[297,71]].map(([x,y])=>document.elementsFromPoint(x,y)
        .map(e=>[e.tagName,e.id,e.getAttribute('class')]))};
  });
}
async function run(chrome, output, repeatArgument='6') {
  const repeats = Number(repeatArgument);
  assert(chrome && output && Number.isInteger(repeats) && repeats >= 2 && repeats <= 10,
    'Usage: node test/hebrew-site-raster-diagnostic.js <Chromium> <new directory> [2..10 repeats]');
  fs.mkdirSync(output); // refuse to overwrite; preserve all original/diagnostic evidence
  const { captureViews } = require('./visual-regression');
  const puppeteer = require('puppeteer-core');
  const rows = [];
  for (const [mode,args] of [['default',[]],['disable-partial-raster',['--disable-partial-raster']]]) {
    const dir = path.join(output,mode);
    fs.mkdirSync(dir);
    const browser = await puppeteer.launch({executablePath:chrome,pipe:true,args});
    try {
      fs.writeFileSync(path.join(dir,'environment.json'),JSON.stringify({
        mode,args,version:await browser.version(),platform:process.platform,arch:process.arch,
        lang,viewport,repeat:repeats},null,2));
      const comparePage = await browser.newPage();
      await comparePage.setOfflineMode(true);
      let baseline;
      for (let n=1;n<=repeats;n++) {
        const context = await browser.createBrowserContext();
        let seen = false;
        try {
          await captureViews(context,lang,viewport,async (page,view,fonts)=>{
            if(view!==target) return;
            assert(!seen,'Duplicate capture');
            seen=true;
            const file=path.join(dir,'pass-'+n+'.png');
            await page.screenshot({path:file}); // preserve pixels before instrumentation
            const metadata={fonts,...await inspect(page)};
            const bytes=fs.readFileSync(file);
            fs.writeFileSync(path.join(dir,'pass-'+n+'.json'),JSON.stringify(metadata,null,2));
            if(!baseline) baseline={bytes,metadata};
            else {
              const result=await difference(comparePage,baseline.bytes,bytes);
              rows.push({mode,pass:n,...result,metadataMatch:
                JSON.stringify(baseline.metadata)===JSON.stringify(metadata)});
              fs.writeFileSync(path.join(output,'comparisons.json'),JSON.stringify(rows,null,2));
            }
          });
          assert(seen,'Missing site-dark capture');
        } finally { await context.close(); }
      }
    } finally { await browser.close(); }
  }
  assert.equal(rows.length,2*(repeats-1));
  const result=summarize(rows);
  fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({...result,gate:'diagnostic only'},null,2));
  console.log(result,'This focused diagnostic is NOT the full visual gate.');
  if(result.defaultDifferences || result.diagnosticDifferences) process.exitCode=1;
}
module.exports={summarize};
if(require.main===module) run(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
