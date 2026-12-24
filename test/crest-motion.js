// Run: node test/crest-motion.js <Chrome-or-Chromium executable>
// --static checks the narrow CSS contract without launching Chromium.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cssPath=path.join(__dirname,'..','styles.css');
const source=fs.readFileSync(cssPath,'utf8');
assert(source.includes('.crest .logo:hover, .crest.open .logo { filter: drop-shadow(0 0 10px var(--accent)); }'));
assert(source.includes('@media (prefers-reduced-motion: no-preference) {\n  html[data-motion=full] :is(.crest .logo:hover, .crest.open .logo) { transform: scale(1.08); }\n}'));
assert(!source.includes('.crest .logo:hover, .crest.open .logo { transform:'),'no unconditional scale');
console.log('PASS: crest glow preserved; hover/menu size change is full-motion only');
if(process.argv[2]==='--static') process.exit(0);
if(!process.argv[2]) throw Error('Provide Chrome/Chromium executable path, or --static');

const puppeteer=require('puppeteer-core');
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try{
    const page=await browser.newPage();
    await page.setContent('<!doctype html><html data-motion="full"><body><aside class="sidebar"><div class="crest">'+
      '<button class="logo" aria-label="Menu" aria-expanded="false"></button></div></aside><main class="main"></main></body></html>');
    await page.addStyleTag({path:cssPath});
    const client=await page.target().createCDPSession();
    const media=motion=>client.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});
    const setMode=mode=>page.evaluate(m=>document.documentElement.dataset.motion=m,mode);
    const state=()=>page.$eval('.crest .logo',async el=>{
      getComputedStyle(el).transform;
      await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));
      const s=getComputedStyle(el),r=el.getBoundingClientRect();
      return {transform:s.transform,filter:s.filter,bounds:[r.x,r.y,r.width,r.height]};
    });
    const setOpen=open=>page.$eval('.crest',(crest,v)=>{crest.classList.toggle('open',v);crest.querySelector('.logo').setAttribute('aria-expanded',String(v));},open);
    for(const theme of ['dark','light']){
      await page.evaluate(t=>document.documentElement.dataset.shellTheme=t,theme);
      for(const [mode,os] of [['full','no-preference'],['reduced','no-preference'],['off','no-preference'],['full','reduce']]){
        await page.mouse.move(400,400);
        await setOpen(false);
        await media(os);
        await setMode(mode);
        const initial=await state();
        assert.equal(initial.transform,'none');
        await page.hover('.crest .logo');
        const hover=await state();
        assert.notEqual(hover.filter,initial.filter,'hover glow remains');
        const enabled=mode==='full'&&os==='no-preference';
        if(enabled) assert(hover.bounds[2]>initial.bounds[2]);
        else assert.deepEqual(hover.bounds,initial.bounds,'reduced/off/system preference must not resize logo');
        await setOpen(true);
        await page.mouse.move(400,400);
        const open=await state();
        assert.equal(open.filter,hover.filter,'open glow remains after pointer leaves');
        if(enabled) assert(open.bounds[2]>initial.bounds[2]);
        else{
          assert.equal(open.transform,'none');
          assert.deepEqual(open.bounds,initial.bounds);
        }
        await setOpen(false);
        assert.equal((await state()).transform,'none');
      }
      console.log('PASS:',theme,'full mode preserves hover/open scale; every reduced/off variant keeps position and glow');
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
