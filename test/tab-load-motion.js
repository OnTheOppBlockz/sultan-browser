// Run: node test/tab-load-motion.js <Chrome-or-Chromium executable>
// --static checks the narrow CSS contract without launching Chromium.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cssPath=path.join(__dirname,'..','styles.css');
const source=fs.readFileSync(cssPath,'utf8');
assert(!source.includes('.tab.loading .title { animation:'),'loading must not dim tab text');
assert(source.includes('@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {\n  @keyframes tab-load-cue { 50% { opacity: .75; } }\n  html[data-motion=full] .tab.loading:not(.departing) :is(.fav:not([hidden]), .ph) {\n    animation: tab-load-cue .22s ease-out;\n  }\n}'));
assert(source.includes('@keyframes pulse { 50% { opacity: .45; } }'),'shared pulse unaffected');
console.log('PASS: icon-only loading cue, full motion and existing shared pulse');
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
    const name=selector=>page.$eval(selector,el=>getComputedStyle(el).animationName);
    await media();
    for(const theme of ['dark','light']){
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'"><body><main class="main"><div class="top"><div class="tabs">'+
        '<div class="tab" id="a"><img class="fav" alt=""><span class="ph">A</span><span class="title">Favicon title</span></div>'+
        '<div class="tab" id="b"><img class="fav" hidden><span class="ph">B</span><span class="title">Placeholder title</span></div>'+
        '<div class="tab pinned" id="p"><img class="fav" hidden><span class="ph">P</span><span class="title">Pinned</span></div>'+
        '<div class="tab" id="idle"><img class="fav" alt=""><span class="title">Idle</span></div></div></div></main></body></html>');
      await page.addStyleTag({path:cssPath});
      for(const id of ['a','b','p']){
        const result=await page.$eval('#'+id,async tab=>{
          const title=tab.querySelector('.title');
          const icon=tab.querySelector('img').hidden?tab.querySelector('.ph'):tab.querySelector('img');
          const rect=el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
          const before=rect(tab);
          tab.classList.add('loading');
          const animation=icon.getAnimations().find(a=>a.animationName==='tab-load-cue');
          if(!animation)throw Error('missing icon cue');
          animation.pause();await animation.ready;animation.currentTime=110;
          const frame={titleOpacity:getComputedStyle(title).opacity,titleAnimation:getComputedStyle(title).animationName,
            iconOpacity:Number(getComputedStyle(icon).opacity),bounds:rect(tab),before};
          tab.classList.remove('loading');
          frame.stopped=getComputedStyle(icon).animationName;
          return frame;
        });
        assert.equal(result.titleOpacity,'1');
        assert.equal(result.titleAnimation,'none');
        assert(result.iconOpacity>=.74 && result.iconOpacity<1);
        assert.deepEqual(result.bounds,result.before);
        assert.equal(result.stopped,'none');
      }
      assert.equal(await name('#idle .fav'),'none');
      await page.$eval('#a',tab=>tab.classList.add('loading','departing'));
      assert.equal(await name('#a .fav'),'none');
      await page.$eval('#a',tab=>tab.classList.remove('departing'));
      for(const mode of ['reduced','off']){
        await page.evaluate(m=>document.documentElement.dataset.motion=m,mode);
        assert.equal(await name('#a .fav'),'none');
      }
      await page.evaluate(()=>document.documentElement.dataset.motion='full');
      await media('reduce');assert.equal(await name('#a .fav'),'none');
      await media('no-preference','active');assert.equal(await name('#a .fav'),'none');
      await media();
      console.log('PASS:',theme,'visible icon cue, fully legible title, fixed geometry, pinned and motion modes');
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
