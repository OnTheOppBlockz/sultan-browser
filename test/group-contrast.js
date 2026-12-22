// Node: static contrast against the actual group palette and base/light tokens.
// Chromium: node test/group-contrast.js <Chrome executable>
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cssPath = path.resolve(__dirname, '../styles.css');
const css = fs.readFileSync(cssPath, 'utf8');
const palette = fs.readFileSync(path.resolve(__dirname, '../tab-groups.js'), 'utf8')
  .match(/const GROUP_COLORS = \[([^\]]+)\]/)[1].match(/#[\da-f]{6}/gi);
assert.equal(palette.length, 8);
function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp('^' + escaped + '\\s*\\{([^}]*)\\}', 'm'));
  return match ? Object.fromEntries([...match[1].matchAll(/([\w-]+):\s*([^;]+);/g)].map(([,k,v])=>[k,v.trim()])) : {};
}
function rgb(value) {
  if (/^#[\da-f]{6}$/i.test(value)) return value.slice(1).match(/../g).map(s=>parseInt(s,16)/255);
  let m = value.match(/^rgb\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\s*\)$/);
  if (m) return m.slice(1).map(n=>Number(n)/255);
  m = value.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\)$/);
  assert(m,'Unsupported opaque colour: ' + value);
  return m.slice(1).map(Number);
}
function ratio(a,b) {
  const luminance = c => c.map(v=>v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4)
    .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const [lo,hi]=[luminance(a),luminance(b)].sort((x,y)=>x-y);
  return (hi+.05)/(lo+.05);
}
function resolve(value,tokens) {
  const ref = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  if (ref) return resolve(tokens[ref],tokens);
  const mix = value.match(/^color-mix\(in srgb,\s*(var\(--[\w-]+\)|#[\da-f]{6})\s+(\d+)%\s*,\s*(var\(--[\w-]+\)|#[\da-f]{6})\)$/i);
  if (mix) {
    const w=Number(mix[2])/100,a=resolve(mix[1],tokens),b=resolve(mix[3],tokens);
    return a.map((v,i)=>v*w+b[i]*(1-w));
  }
  return rgb(value);
}
function staticChecks() {
  const base = rule('.group-label');
  const light = rule('html[data-shell-theme=light] .group-label');
  const hover = rule('.group-label:hover, .group-label.selected');
  const root = rule(':root');
  const tokensByTheme = {dark:root,light:{...root,...rule('html[data-shell-theme=light]')}};
  const failures=[];
  for (const [theme,tokens] of Object.entries(tokensByTheme)) {
    const measurements=[];
    for (const color of palette) {
      const vars={...tokens,'--gc':color};
      const foreground=theme==='light' ? (light.color || base.color) : base.color;
      const background=base.background;
      const rest=ratio(resolve(foreground,vars),resolve(background,vars));
      // In light mode the theme selector is more specific than the generic hover/selected rule.
      const selected=ratio(resolve(theme==='light' && light.color ? light.color : hover.color,vars),resolve(hover.background,vars));
      measurements.push([rest,selected]);
      if(rest<4.5||selected<4.5) failures.push(`${theme} ${color}: rest ${rest.toFixed(2)}, selected ${selected.toFixed(2)}`);
      if(theme==='light' && light['border-color']) {
        const edge=resolve(light['border-color'],vars);
        if(ratio(edge,resolve(background,vars))<3 || ratio(edge,resolve(vars['--ink'],vars))<3) failures.push(`${theme} ${color}: faint group border`);
      }
    }
    console.log(theme, 'minimum text contrast rest/selected:', [0,1].map(i=>Math.min(...measurements.map(m=>m[i])).toFixed(2)).join(' / '));
  }
  assert.deepEqual(failures, [], 'Group text and border contrast');
  assert(light['border-color'], 'Missing visible light-theme group border');
  assert.match(rule('.group-label.selected')['text-decoration']||'', /underline/);
  assert.match(css, /@media \(forced-colors: active\)\s*\{[^}]*\.group-editor input\[type=radio\]\s*\{[^}]*appearance:\s*auto/);
}
async function browserChecks(browser) {
  const page=await browser.newPage();
  try {
    await page.setContent('<main><div class="groups">'+palette.map((color,i)=>`<button class="group-label" aria-expanded="true" style="--gc:${color}">Group ${i+1}</button><button class="group-label selected" aria-expanded="false" style="--gc:${color}">Selected ${i+1}</button>`).join('')+'</div><form class="group-editor">'+palette.map((color,i)=>`<input type="radio" name="color" aria-label="Colour ${i+1}" style="--gc:${color}"${i===0?' checked':''}>`).join('')+'</form></main>');
    await page.addStyleTag({path:cssPath});
    for(const theme of ['dark','light']) {
      await page.evaluate(theme=>document.documentElement.dataset.shellTheme=theme,theme);
      const measured=await page.$$eval('.group-label',buttons=>buttons.map(b=>{
        const c=getComputedStyle(b);return {fg:c.color,bg:c.backgroundColor,border:c.borderColor,selected:b.classList.contains('selected'),decoration:c.textDecorationLine,caret:getComputedStyle(b,'::before').content};
      }));
      for(const row of measured) {
        assert(ratio(rgb(row.fg),rgb(row.bg))>=4.5,theme+' '+JSON.stringify(row));
        if(row.selected) assert(row.decoration.includes('underline') && row.caret.includes('▸'));
        else {
          assert(row.caret.includes('▾'));
          if(theme==='light') assert(ratio(rgb(row.border),rgb(row.bg))>=3,'Light group border');
        }
      }
    }
    const session=await page.createCDPSession();
    await session.send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
    assert(await page.evaluate(()=>matchMedia('(forced-colors: active)').matches));
    const state=await page.evaluate(()=>({appearance:getComputedStyle(document.querySelector('.group-editor input')).appearance,checked:document.querySelector('.group-editor input').checked,selected:getComputedStyle(document.querySelector('.group-label.selected')).textDecorationLine}));
    assert.notEqual(state.appearance,'none');
    assert(state.checked && state.selected.includes('underline'));
    await page.keyboard.press('Tab');
    assert(await page.evaluate(()=>document.activeElement.matches('.group-label:focus-visible') && parseFloat(getComputedStyle(document.activeElement).outlineWidth)>=2));
    console.log('PASS group text contrast, non-colour selection, focus and native radio appearance');
  } finally {await page.close();}
}
if(require.main===module) (async()=>{
  staticChecks();
  if(process.argv[2]) {
    const browser=await require('puppeteer-core').launch({executablePath:process.argv[2],pipe:true});
    try {await browserChecks(browser);} finally {await browser.close();}
  } else console.log('PASS static group contrast (Chromium pending)');
})().catch(err=>{console.error(err);process.exitCode=1;});
module.exports={staticChecks,browserChecks};
