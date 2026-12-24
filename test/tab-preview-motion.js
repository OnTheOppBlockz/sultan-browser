// Run: node test/tab-preview-motion.js <Chrome-or-Chromium executable>
// --static checks the narrow CSS contract without launching Chromium.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cssPath=path.join(__dirname,'..','styles.css');
const source=fs.readFileSync(cssPath,'utf8');
assert(source.includes('@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {\n  @keyframes tab-preview-in { from { opacity: .85; } }\n  html[data-motion=full] #tabpreview:not([hidden]) { animation: tab-preview-in .12s ease-out; }\n}'));
assert(source.includes('[hidden] { display: none !important; }'));
assert(source.includes('body.boss #tabpreview, body.covered #tabpreview, body.modal #tabpreview { display: none !important; }'));
console.log('PASS: stationary preview entrance; immediate existing hidden rules retained');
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
    const name=()=>page.$eval('#tabpreview',el=>getComputedStyle(el).animationName);
    await media();
    for(const theme of ['dark','light']) for(const scale of ['1','1.5']){
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'" style="--shell-scale:'+scale+'"><body><main class="main"></main>'+
        '<section id="tabpreview" hidden tabindex="-1" style="left:80px;top:50px"><div class="tp-img"></div><div class="tp-title">Example tab</div>'+
        '<div class="tp-host">example.test</div><div class="tp-row"><span class="tp-memory">Memory</span><button class="btn small tp-sleep">Sleep</button></div></section></body></html>');
      await page.addStyleTag({path:cssPath});
      const result=await page.$eval('#tabpreview',async el=>{
        const target=el.querySelector('button');
        const rect=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
        el.hidden=false;target.focus({preventScroll:true});
        const animation=el.getAnimations().find(a=>a.animationName==='tab-preview-in');
        if(!animation)throw Error('missing preview entrance');
        animation.pause();await animation.ready;
        const frames=[];
        for(const ms of [0,60,119]){
          animation.currentTime=ms;
          const style=getComputedStyle(el);const r=target.getBoundingClientRect();
          frames.push({bounds:rect(el),target:rect(target),transform:style.transform,opacity:Number(style.opacity),
            hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===target});
        }
        animation.finish();
        const final=rect(el);
        const focus=document.activeElement===target;
        // A live preview can refine memory text/snapshot without another entrance.
        el.querySelector('.tp-memory').textContent='Updated memory';
        const replay=el.getAnimations().some(a=>a.animationName==='tab-preview-in'&&a.playState==='running');
        const hiddenStates={};
        for(const cls of ['boss','covered','modal']){
          document.body.classList.add(cls);hiddenStates[cls]=getComputedStyle(el).display==='none';document.body.classList.remove(cls);
        }
        el.hidden=true;const closed=getComputedStyle(el).display==='none';
        el.hidden=false;
        return {frames,final,focus,replay,hiddenStates,closed,reopened:el.getAnimations().some(a=>a.animationName==='tab-preview-in')};
      });
      for(const frame of result.frames){
        assert.deepEqual(frame.bounds,result.final);
        assert.deepEqual(frame.target,result.frames[0].target);
        assert.equal(frame.transform,'none');assert(frame.hit);
      }
      assert(Math.abs(result.frames[0].opacity-.85)<.01);
      assert(result.frames[2].opacity>result.frames[0].opacity);
      assert(result.focus&&!result.replay&&result.closed&&result.reopened);
      assert(Object.values(result.hiddenStates).every(Boolean));
      for(const mode of ['reduced','off']){
        await page.evaluate(m=>document.documentElement.dataset.motion=m,mode);
        assert.equal(await name(),'none');
      }
      await page.evaluate(()=>document.documentElement.dataset.motion='full');
      await media('reduce');assert.equal(await name(),'none');
      await media('no-preference','active');assert.equal(await name(),'none');
      await media();
      console.log('PASS:',theme,scale,'fixed preview bounds, immediate hidden states, focus, live refresh and motion modes');
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
