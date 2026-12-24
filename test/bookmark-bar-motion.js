// Run: node test/bookmark-bar-motion.js <Chrome-or-Chromium executable>
// --static checks the narrow CSS contract without launching Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cssPath = path.join(__dirname, '..', 'styles.css');
const source = fs.readFileSync(cssPath, 'utf8');
assert(source.includes('@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {\n  html[data-motion=full] #bookmark-bar button[data-bookmark-key]:enabled {\n    transition: transform .11s ease-out, background-color .12s ease-out;\n  }\n}'));
assert(source.includes('#bookmark-bar button:focus-visible { outline-offset: -2px; }'));
assert.match(source,/html:is\(\[data-motion=reduced\], \[data-motion=off\]\)[\s\S]*?transition: none !important; animation: none !important;/);
console.log('PASS: narrow bookmark bar transition and focus/motion contract');
if (process.argv[2] === '--static') process.exit(0);
if (!process.argv[2]) throw Error('Provide Chrome/Chromium executable path, or --static');

const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({executablePath:process.argv[2],pipe:true});
  try {
    const page = await browser.newPage();
    await page.setViewport({width:480,height:480});
    const client = await page.target().createCDPSession();
    const media = (motion='no-preference',forced='none')=>client.send('Emulation.setEmulatedMedia',{
      features:[{name:'prefers-reduced-motion',value:motion},{name:'forced-colors',value:forced}]
    });
    const property=id=>page.$eval('#'+id,el=>getComputedStyle(el).transitionProperty);
    const geometry=()=>page.$eval('.bm-strip',el=>{
      const r=el.getBoundingClientRect();
      return {bounds:[r.x,r.y,r.width,r.height],scrollWidth:el.scrollWidth,scrollLeft:el.scrollLeft,
        buttons:[...el.querySelectorAll('button')].map(b=>{const bRect=b.getBoundingClientRect();return [bRect.x,bRect.y,bRect.width,bRect.height];})};
    });
    await media();
    for (const theme of ['dark','light']) {
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'"><body><main class="main"><nav id="bookmark-bar">' +
        '<button class="bm-home" id="home" data-bookmark-key="home">Bookmarks</button><div class="bm-strip">' +
        Array.from({length:8},(_,i)=>'<button data-bookmark-key="folder:'+i+'" id="b'+i+'"><span>Folder '+i+' with a long title</span></button>').join('') +
        '<button disabled data-bookmark-key="folder:disabled" id="disabled">Disabled</button></div></nav>' +
        '<div class="bm-manager"><div class="bm-items"><div class="fav" draggable="true"><button class="open" id="manager">Manager row</button></div></div></div></main></body></html>');
      await page.addStyleTag({path:cssPath});
      await page.mouse.move(2,450);
      for(const id of ['home','b0','b3']) assert.equal(await property(id),'transform, background-color');
      assert.equal(await property('disabled'),'transform'); // rows in the manager have their own effect: bookmark-row-motion.js
      const before=await geometry();
      assert(before.scrollWidth>before.bounds[2],'fixture must overflow');
      const initial=await page.$eval('#b0',el=>getComputedStyle(el).backgroundColor);
      await page.hover('#b0');
      const hovered=await page.$eval('#b0',async el=>{
        getComputedStyle(el).backgroundColor;
        await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));
        return getComputedStyle(el).backgroundColor;
      });
      assert.notEqual(hovered,initial);
      assert.deepEqual(await geometry(),before);
      await page.mouse.move(2,450);
      const focus=await page.$eval('#b0',el=>{
        el.focus({preventScroll:true});
        return document.activeElement===el;
      });
      assert(focus);
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'b1');
      assert((await page.$eval('#b1',el=>parseFloat(getComputedStyle(el).outlineOffset)))<0,'the focus ring stays inside the bar');
      for(const mode of ['reduced','off']){
        await page.evaluate(m=>document.documentElement.dataset.motion=m,mode);
        assert.equal(await property('home'),'none');
      }
      await page.evaluate(()=>document.documentElement.dataset.motion='full');
      await media('reduce');
      assert.equal(await property('home'),'none');
      await media('no-preference','active');
      assert.equal(await property('home'),'transform');
      await media();
      console.log('PASS:',theme,'bar fill, overflow geometry, focus, motion modes and forced colors');
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
