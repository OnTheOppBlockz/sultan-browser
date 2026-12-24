// Run: node test/tab-entrance-motion.js <Chrome-or-Chromium executable>
// --static checks the entrance-specific CSS contract without launching Chrome.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cssPath = path.join(__dirname, '..', 'styles.css');
const source = fs.readFileSync(cssPath, 'utf8');
assert.match(source, /@keyframes tab-in\s*\{\s*from\s*\{\s*opacity:\s*\.65;\s*\}\s*\}/,
  'opening tabs should fade in place, starting visibly');
assert.match(source, /\.tab\.arriving\s*\{[^}]*animation: tab-in \.16s ease-out;/);
assert.match(source, /@keyframes tab-out\s*\{\s*to\s*\{\s*transform: translateY\(-7px\) scale\(\.93\); opacity: 0;/);
assert.match(source, /html:is\(\[data-motion=reduced\], \[data-motion=off\]\)[\s\S]*?transition: none !important; animation: none !important;/);
console.log('PASS: stationary entrance, unchanged duration/exit and motion override contract');
if (process.argv[2] === '--static') process.exit(0);
if (!process.argv[2]) throw Error('Provide Chrome/Chromium executable path, or --static');

const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try {
    const page = await browser.newPage();
    const client = await page.target().createCDPSession();
    const media = (motion='no-preference',forced='none')=>client.send('Emulation.setEmulatedMedia',{
      features:[{name:'prefers-reduced-motion',value:motion},{name:'forced-colors',value:forced}]
    });
    await media();
    for(const theme of ['dark','light']) for(const density of ['compact','roomy']){
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'" data-density="'+density+'"><body>' +
        '<main class="main"><div class="top"><div class="tabs"><div class="tab"><span class="title">Existing</span></div>' +
        '<div class="tab active" id="new"><button class="tab-select" aria-label="New tab" aria-pressed="true"></button><span class="title">New tab</span></div></div></div></main></body></html>');
      await page.addStyleTag({path:cssPath});
      const result=await page.$eval('#new', async tab=>{
        const target=tab.querySelector('.tab-select');
        const rect=el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};
        const before={tab:rect(tab),target:rect(target)};
        tab.classList.add('arriving');
        const anim=tab.getAnimations().find(a=>a.animationName==='tab-in');
        if(!anim) throw Error('missing entrance animation');
        anim.pause();
        await anim.ready;
        const frames=[];
        for(const ms of [0,80,159]){
          anim.currentTime=ms;
          const style=getComputedStyle(tab), r=target.getBoundingClientRect();
          // Check the center of the tab's clickable surface. The sibling
          // keyboard selector deliberately has pointer-events:none.
          const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          frames.push({tab:rect(tab),target:rect(target),transform:style.transform,opacity:Number(style.opacity),hit:hit===tab||tab.contains(hit)});
        }
        target.focus();
        const focusKept=document.activeElement===target;
        anim.finish();
        tab.classList.remove('arriving');
        return {before,frames,after:{tab:rect(tab),target:rect(target)},focusKept,duration:anim.effect.getTiming().duration};
      });
      assert.equal(result.duration,160);
      assert(result.focusKept);
      for(const frame of result.frames){
        assert.deepEqual(frame.tab,result.before.tab);
        assert.deepEqual(frame.target,result.before.target);
        assert.equal(frame.transform,'none');
        assert(frame.hit,'new tab target should be clickable throughout entrance');
      }
      assert(result.frames[0].opacity>=.64 && result.frames[0].opacity<=.66);
      assert(result.frames[2].opacity>result.frames[0].opacity);
      assert.deepEqual(result.after,result.before);
      const animationName=()=>page.$eval('#new',tab=>{
        tab.classList.add('arriving'); const name=getComputedStyle(tab).animationName; tab.classList.remove('arriving'); return name;
      });
      await page.evaluate(()=>document.documentElement.dataset.motion='reduced');
      assert.equal(await animationName(),'fade-in');
      await page.evaluate(()=>document.documentElement.dataset.motion='off');
      assert.equal(await animationName(),'none');
      await page.evaluate(()=>document.documentElement.dataset.motion='full');
      await media('reduce');
      assert.equal(await animationName(),'none');
      await media();
      console.log('PASS:',theme,density,'entry bounds, hit target, opacity, focus and motion settings');
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
