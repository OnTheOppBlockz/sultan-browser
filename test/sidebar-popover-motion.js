// Run: node test/sidebar-popover-motion.js <Chrome-or-Chromium executable>
// --static checks the narrow CSS contract without launching Chrome.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=require('./source')('styles.css');
assert(source.includes('@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {\n  @keyframes sidebar-setup-in { from { opacity: .8; } }\n  html[data-motion=full] #sidesetup:not([hidden]) { animation: sidebar-setup-in .12s ease-out; }\n}'));
assert(source.includes('[hidden] { display: none !important; }'));
assert.match(source,/html:is\(\[data-motion=reduced\], \[data-motion=off\]\)[\s\S]*?transition: none !important; animation: none !important;/);
console.log('PASS: stationary, full-motion-only popover entrance and immediate hidden state');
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
    const name=()=>page.$eval('#sidesetup',el=>getComputedStyle(el).animationName);
    await media();
    for(const theme of ['dark','light']) for(const side of ['left','right']){
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'" data-sidebar="'+side+'"><body>' +
        '<aside class="sidebar"><button class="side-btn side-more" aria-expanded="false" id="toggle">Setup</button></aside><main class="main"></main>' +
        '<div id="sidesetup" class="sidesetup" hidden><label class="row"><input type="checkbox" id="option">Bookmarks</label></div></body></html>');
      await page.addStyleTag({ content: require('./source')('styles.css') });
      const result=await page.$eval('#sidesetup',async panel=>{
        const option=panel.querySelector('#option');
        const rect=el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
        const initiallyHidden=getComputedStyle(panel).display==='none';
        panel.hidden=false;
        panel.style.top='80px'; // fixture mirrors renderer's immediate anchor assignment
        option.focus({preventScroll:true});
        const animation=panel.getAnimations().find(a=>a.animationName==='sidebar-setup-in');
        if(!animation) throw Error('missing setup entrance');
        animation.pause();
        await animation.ready;
        const frames=[];
        for(const ms of [0,60,119]){
          animation.currentTime=ms;
          const style=getComputedStyle(panel);
          const r=option.getBoundingClientRect();
          frames.push({panel:rect(panel),option:rect(option),opacity:Number(style.opacity),transform:style.transform,
            hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===option});
        }
        const focused=document.activeElement===option;
        animation.finish();
        const finalBounds=rect(panel);
        // Rebuilding content while open must not replay the entrance.
        panel.append(document.createElement('span'));
        const replay=panel.getAnimations().some(a=>a.animationName==='sidebar-setup-in'&&a.playState==='running');
        panel.hidden=true;
        const immediatelyHidden=['none'].includes(getComputedStyle(panel).pointerEvents)||getComputedStyle(panel).display==='none';
        await new Promise(r=>setTimeout(r,250));
        const goneSoon=getComputedStyle(panel).display==='none';
        panel.hidden=false;
        const reopened=panel.getAnimations().some(a=>a.animationName==='sidebar-setup-in');
        return {initiallyHidden,immediatelyHidden:immediatelyHidden&&goneSoon,frames,focused,finalBounds,replay,reopened};
      });
      assert(result.initiallyHidden && result.immediatelyHidden && result.focused && result.reopened && !result.replay);
      for(const frame of result.frames){
        assert.deepEqual(frame.panel,result.finalBounds);
        assert.deepEqual(frame.option,result.frames[0].option);
        assert.equal(frame.transform,'none');
        assert(frame.hit);
      }
      assert(Math.abs(result.frames[0].opacity-.8)<.01);
      assert(result.frames[2].opacity>result.frames[0].opacity);
      for(const mode of ['reduced','off']){
        await page.evaluate(m=>document.documentElement.dataset.motion=m,mode);
        assert.equal(await name(),'none');
      }
      await page.evaluate(()=>document.documentElement.dataset.motion='full');
      await media('reduce');
      assert.equal(await name(),'none');
      await media('no-preference','active');
      assert.equal(await name(),'none');
      await media();
      console.log('PASS:',theme,side,'stationary entrance, focus, hit target, immediate closure, reopen and motion settings');
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
