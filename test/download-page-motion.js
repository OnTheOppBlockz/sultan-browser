// Run: node test/download-page-motion.js <Chrome-or-Chromium executable>
// --static checks the narrow CSS contract without launching Chromium.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=require('./source')('styles.css');
assert(source.includes('@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {\n  @keyframes download-page-in { from { opacity: .85; } }\n  html[data-motion=full] body .stage #drawer.download-page:not([hidden]) {\n    animation: download-page-in .16s ease-out;\n  }\n}'));
assert(source.includes('body .stage #drawer.download-page { left: auto; right: 0; bottom: auto; width: 420px; max-height: 100%;'));
assert.match(source,/@keyframes slide-in \{ from \{ transform: translateX\(-18px\) scale\(\.99\); opacity: 0; \} \}/);
console.log('PASS: stationary Downloads entrance at the top right; narrow drawer animation unchanged');
if(process.argv[2]==='--static') process.exit(0);
if(!process.argv[2]) throw Error('Provide Chrome/Chromium executable path, or --static');

const puppeteer=require('puppeteer-core');
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try{
    const page=await browser.newPage();
    const client=await page.target().createCDPSession();
    const media=(motion='no-preference',forced='none')=>client.send('Emulation.setEmulatedMedia',{
      features:[{name:'prefers-reduced-motion',value:motion},{name:'forced-colors',value:forced}]
    });
    const name=()=>page.$eval('#drawer',el=>getComputedStyle(el).animationName);
    await media();
    for(const theme of ['dark','light']) for(const side of ['left','right']){
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'" data-sidebar="'+side+'"><body>'+
        '<aside class="sidebar"></aside><main class="main"><div class="stage"><section class="drawer" id="drawer" hidden>'+
        '<header class="drawer-head"><h2>Downloads</h2><button class="nav-btn" id="close">Close</button></header>'+
        '<div class="drawer-body"><input type="search" class="field" placeholder="Search downloads"><div class="dl"><div class="name">Sample</div><div class="prog" role="progressbar" aria-valuenow="50"><i style="width:50%"></i></div><div class="acts"><button class="btn ghost small">Pause</button></div></div></div>'+
        '</section></div></main></body></html>');
      await page.addStyleTag({ content: require('./source')('styles.css') });
      const result=await page.$eval('#drawer',async drawer=>{
        const search=drawer.querySelector('input');
        const rect=el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
        drawer.hidden=false;
        drawer.classList.add('download-page');
        search.focus({preventScroll:true});
        const animation=drawer.getAnimations().find(a=>a.animationName==='download-page-in');
        if(!animation)throw Error('missing Downloads entrance');
        animation.pause();await animation.ready;
        const frames=[];
        for(const ms of [0,80,159]){
          animation.currentTime=ms;
          const style=getComputedStyle(drawer);
          const r=search.getBoundingClientRect();
          frames.push({drawer:rect(drawer),search:rect(search),transform:style.transform,opacity:Number(style.opacity),
            hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===search});
        }
        animation.finish();
        return {frames,settled:rect(drawer),focused:document.activeElement===search,progress:drawer.querySelector('.prog').getAttribute('aria-valuenow')};
      });
      assert(result.focused);
      assert.equal(result.progress,'50');
      for(const frame of result.frames){
        assert.deepEqual(frame.drawer,result.settled);
        assert.deepEqual(frame.search,result.frames[0].search);
        assert.equal(frame.transform,'none');
        assert(frame.hit);
      }
      assert(Math.abs(result.frames[0].opacity-.85)<.01);
      assert(result.frames[2].opacity>result.frames[0].opacity);
      const oldName=side==='right'?'slide-in-r':'slide-in';
      await page.$eval('#drawer',el=>el.classList.remove('download-page'));
      assert.equal(await name(),oldName);
      await page.$eval('#drawer',el=>el.classList.add('download-page'));
      for(const [mode,expected] of [['reduced','fade-in'],['off','none']]){
        await page.evaluate(m=>document.documentElement.dataset.motion=m,mode);
        assert.equal(await name(),expected);
      }
      await page.evaluate(()=>document.documentElement.dataset.motion='full');
      await media('reduce');assert.equal(await name(),'none');
      await media('no-preference','active');assert.equal(await name(),oldName);
      await media();
      assert(await page.$eval('#drawer',async el=>{el.hidden=true;const s=getComputedStyle(el),closed=s.pointerEvents==='none'||s.display==='none';await new Promise(r=>setTimeout(r,250));return closed&&getComputedStyle(el).display==='none';}));
      console.log('PASS:',theme,side,'stationary page entrance, focus, progress unchanged, ordinary/reduced motion and closed for clicks at once');
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
