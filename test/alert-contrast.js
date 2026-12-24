// Static: node test/alert-contrast.js. Browser: append a Chromium executable.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const cssPath=path.resolve(__dirname,'../styles.css');
const css=fs.readFileSync(cssPath,'utf8');
function rule(selector) {
  const escaped=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const m=css.match(new RegExp('(?:^|[}\\n])\\s*'+escaped+'\\s*\\{([^}]*)\\}','m'));
  return m?Object.fromEntries([...m[1].matchAll(/([\w-]+):\s*([^;]+);/g)].map(([,k,v])=>[k,v.trim()])):{};
}
function rgb(value) {
  if(/^#[\da-f]{6}$/i.test(value)) return value.slice(1).match(/../g).map(s=>parseInt(s,16)/255);
  const m=value.match(/^rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)$/);
  assert(m,'Invalid color: '+value);
  return m.slice(1,4).map(n=>Number(n)/255);
}
const mix=(fg,bg,alpha)=>fg.map((v,i)=>v*alpha+bg[i]*(1-alpha));
function ratio(a,b){
  const L=c=>c.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  const [lo,hi]=[L(a),L(b)].sort((a,b)=>a-b);return (hi+.05)/(lo+.05);
}
function resolve(value,tokens){const name=value.match(/^var\((--[\w-]+)\)$/)?.[1];return name?resolve(tokens[name],tokens):rgb(value);}
function staticChecks(){
  const root=rule(':root');const failures=[];
  for(const [theme,tokens] of Object.entries({dark:root,light:{...root,...rule('html[data-shell-theme=light]')}})){
    const panel=resolve(tokens['--panel'],tokens);
    // These are actual authored panel color / hover alpha. Use the default and
    // both extreme custom accents so arbitrarily chosen accents remain safe.
    const alpha=Number(rule('.gm-item:hover').background.match(/,\s*(\.[\d]+)\)/)[1]);
    const value=(selector,prop)=>resolve((theme==='light'&&rule('html[data-shell-theme=light] '+selector)[prop])||rule(selector)[prop],tokens);
    const alert=value('#nagbar.alert .savebar-icon','color');
    const border=value('#nagbar.alert','border-left-color');
    const armed=value('.nav-btn.armed','color');
    const hover=value('.gm-item.danger:hover','color');
    const accents=[resolve(tokens['--accent'],tokens),[0,0,0],[1,1,1]];
    const cases=[['warning icon',ratio(alert,panel),3],['warning border',ratio(border,panel),3],['armed control',ratio(armed,panel),3],
      ['menu danger hover',Math.min(...accents.map(a=>ratio(hover,mix(a,panel,alpha)))),4.5]];
    for(const [label,result,min] of cases){console.log(theme,label,result.toFixed(2)+':1');if(result<min)failures.push(`${theme} ${label} ${result.toFixed(2)} < ${min}`);}
  }
  assert.deepEqual(failures,[]);
}
async function browserChecks(browser){
  const page=await browser.newPage();
  try{
    await page.setContent('<!doctype html><main><div id="nagbar" class="alert"><span class="savebar-icon">!</span>Warning</div><div class="drawer"><button class="nav-btn armed">!</button></div><div class="gxmenu"><button class="gm-item danger">Close Sultan</button></div></main>');
    assert.equal(await page.evaluate(() => document.compatMode), 'CSS1Compat', 'Match the Sultan shell document mode');
    await page.addStyleTag({path:cssPath});
    await page.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important}'});
    for(const theme of ['dark','light']){
      await page.evaluate(theme=>document.documentElement.dataset.shellTheme=theme,theme);
      await page.hover('.gm-item.danger');
      assert(await page.$eval('.gm-item.danger',button=>button.matches(':hover')),'Menu hover not reached');
      const c=await page.evaluate(()=>{const style=s=>getComputedStyle(document.querySelector(s));return {warning:style('#nagbar .savebar-icon').color,border:style('#nagbar').borderLeftColor,bar:style('#nagbar').backgroundColor,armed:style('.nav-btn.armed').color,menu:style('.gxmenu').backgroundColor,hover:style('.gm-item.danger').color,overlay:style('.gm-item.danger').backgroundColor};});
      assert(ratio(rgb(c.warning),rgb(c.bar))>=3,theme+' warning icon');
      assert(ratio(rgb(c.border),rgb(c.bar))>=3,theme+' warning border');
      // Set an opaque drawer base for this fixture before scoring the icon.
      const solid=await page.evaluate(()=>{const d=document.querySelector('.drawer');d.style.background='var(--panel)';return getComputedStyle(d).backgroundColor;});
      assert(ratio(rgb(c.armed),rgb(solid))>=3,theme+' armed icon');
      const opacity=Number(c.overlay.match(/,\s*([\d.]+)\)$/)?.[1]||1);
      assert(opacity>0,'Expected visible menu hover overlay');
      assert(ratio(rgb(c.hover),mix(rgb(c.overlay),rgb(c.menu),opacity))>=4.5,theme+' menu text');
    }
    console.log('PASS computed warning/action contrasts');
  }finally{await page.close();}
}
if(require.main===module)(async()=>{
  staticChecks();
  if(process.argv[2]){const browser=await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});try{await browserChecks(browser);}finally{await browser.close();}}
  else console.log('PASS static alert contrast (Chromium pending)');
})().catch(err=>{console.error(err);process.exitCode=1;});
module.exports={staticChecks,browserChecks};
