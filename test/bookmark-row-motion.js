// Run: node test/bookmark-row-motion.js <Chrome-or-Chromium executable>
// --static checks the narrow CSS contract without launching Chromium.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cssPath=path.join(__dirname,'..','styles.css');
const source=fs.readFileSync(cssPath,'utf8');
assert(source.includes('@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {\n  html[data-motion=full] .bm-manager .bm-items:not(:has(.fav.dragging)) .fav .open:enabled {\n    transition: transform .11s ease-out, background-color .12s ease-out;\n  }\n}'));
assert.match(source,/\.bm-items \.fav\.dragging\s*\{[^}]*outline: 2px dashed var\(--accent-text\);/);
console.log('PASS: manager-only hover transition excludes all rows during native drag');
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
    const property=id=>page.$eval('#'+id,el=>getComputedStyle(el).transitionProperty);
    const geometry=()=>page.$$eval('.bm-items .fav',rows=>rows.map(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];}));
    await media();
    for(const theme of ['dark','light']){
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'"><body><main class="main"><div class="bm-manager"><div class="bm-items">'+
        '<div class="fav" id="row-a" draggable="true"><button class="open" id="a">First bookmark</button><button class="nav-btn" id="edit">Edit</button></div>'+
        '<div class="fav" id="row-b" draggable="true"><button class="open" id="b">Second bookmark</button></div>'+
        '<div class="fav"><button class="open" id="disabled" disabled>Disabled</button></div></div></div>'+
        '<div class="hist"><button class="open" id="history">History</button></div><div class="fav"><button class="open" id="outside">Outside manager</button></div></main></body></html>');
      await page.addStyleTag({path:cssPath});
      for(const id of ['a','b']) assert.equal(await property(id),'transform, background-color');
      for(const id of ['disabled','edit','history','outside']) assert.equal(await property(id),'transform');
      await page.mouse.move(2,450);
      const before=await geometry();
      const initial=await page.$eval('#a',el=>getComputedStyle(el).backgroundColor);
      await page.hover('#a');
      const hovered=await page.$eval('#a',async el=>{
        getComputedStyle(el).backgroundColor;
        await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));
        return getComputedStyle(el).backgroundColor;
      });
      assert.notEqual(hovered,initial);
      assert.deepEqual(await geometry(),before);
      await page.$eval('#row-a',row=>row.classList.add('dragging'));
      for(const id of ['a','b']) assert.equal(await property(id),'transform','every row must revert to its original transition during drag');
      assert.equal(await page.$eval('#row-a',row=>getComputedStyle(row).outlineStyle),'dashed');
      assert.deepEqual(await geometry(),before);
      await page.$eval('#row-a',row=>row.classList.remove('dragging'));
      assert.equal(await property('a'),'transform, background-color');
      assert.equal(await property('b'),'transform, background-color');
      await page.$eval('#a',el=>el.focus());
      assert.equal(await page.evaluate(()=>document.activeElement.id),'a');
      for(const mode of ['reduced','off']){
        await page.evaluate(m=>document.documentElement.dataset.motion=m,mode);
        assert.equal(await property('a'),'none');
      }
      await page.evaluate(()=>document.documentElement.dataset.motion='full');
      await media('reduce');assert.equal(await property('a'),'none');
      await media('no-preference','active');assert.equal(await property('a'),'transform');
      await media();
      console.log('PASS:',theme,'hover, geometry, drag exclusion, focus and motion modes');
    }
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
