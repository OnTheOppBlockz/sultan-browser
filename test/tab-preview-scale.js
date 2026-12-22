// Static CSS contract, plus actual shell test: node test/tab-preview-scale.js <Chromium>
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(root,'styles.css'),'utf8');
const sizes={'#tabpreview':13,'#tabpreview .tp-host':12,'#tabpreview .tp-memory':12,'#tabpreview .tp-sleep':11};
function rule(selector){
  const escaped=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const m=css.match(new RegExp('^'+escaped+'\\s*\\{([^}]*)\\}','m'));
  return m?Object.fromEntries([...m[1].matchAll(/([\w-]+):\s*([^;]+);/g)].map(([,k,v])=>[k,v.trim()])):{};
}
function staticChecks(){
  for(const [selector,px] of Object.entries(sizes)) assert.equal(rule(selector)['font-size'],`calc(${px}px * var(--shell-scale))`,selector+' must follow shell scale');
  const card=rule('#tabpreview');
  assert.equal(card.width,'min(304px, calc(100vw - 16px))','Keep viewport-positioned card width stable');
  assert.equal(card.zoom,undefined,'Do not zoom coordinates already calculated from the viewport');
  assert.match(card['max-height'],/100dvh.*--top.*--shell-scale/);
  assert.equal(card['overflow-y'],'auto');
  console.log('PASS tab-preview scalable text, fixed anchor and bounded vertical overflow');
}
async function browserChecks(browser){
  const {session,sample}=require('./performance');
  await sample(browser,root,session(3),async page=>{
    // Use real shell preview code, with only simulated guests. Narrow and wide.
    for(const viewport of [{width:573,height:347},{width:1100,height:760}]){
      await page.setViewport(viewport);
      for(const scale of [90,100,110,125,150]){
        const result=await page.evaluate(async scale=>{
          hidePreview();
          visual.shellScale=String(scale);applyShellScale();
          const tab=tabs.find(t=>t.id!==activeId && t.tab.offsetWidth);
          if(!tab)throw Error('Missing visible background tab');
          await showPreview(tab,true);
          const card=document.querySelector('#tabpreview'),box=card.getBoundingClientRect();
          const anchor=tab.tab.getBoundingClientRect();
          const guest=document.querySelector('#views webview.active');
          const sizes=['#tabpreview','#tabpreview .tp-host','#tabpreview .tp-memory','#tabpreview .tp-sleep'].map(s=>parseFloat(getComputedStyle(document.querySelector(s)).fontSize));
          return {shown:!card.hidden,sizes,guest:guest?.currentCSSZoom,inside:box.left>=0 && box.right<=innerWidth+1 && box.top>=anchor.bottom && box.bottom<=innerHeight+1,anchor:Math.abs(box.top-Math.round(anchor.bottom+3))<=1};
        },scale);
        assert(result.shown && result.inside && result.anchor,JSON.stringify({viewport,scale,result}));
        assert.equal(result.guest,1,'Guest must stay unscaled');
        Object.values(sizes).forEach((px,i)=>assert(Math.abs(result.sizes[i]-px*scale/100)<.1,JSON.stringify({scale,result})));
        await page.keyboard.press('Escape');
        assert(await page.evaluate(()=>tabPreview.hidden && document.activeElement.matches('.tab-select')),'Escape returns focus to opener');
      }
    }
  });
  console.log('PASS actual preview 90–150% text, anchor, bounds, Escape and guest zoom');
}
if(require.main===module)(async()=>{
  staticChecks();
  if(process.argv[2]){const browser=await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});try{await browserChecks(browser);}finally{await browser.close();}}
  else console.log('Chromium checks pending');
})().catch(err=>{console.error(err);process.exitCode=1;});
module.exports={staticChecks,browserChecks};
