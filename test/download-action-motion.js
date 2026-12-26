// Run: node test/download-action-motion.js <Chrome-or-Chromium executable>
// --static checks the narrow CSS contract without launching Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = require('./source')('styles.css');
assert(source.includes('@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {\n  html[data-motion=full] .download-page .dl .acts .btn.ghost:enabled:not([aria-disabled=true], [aria-busy=true]) {\n    transition: transform .11s ease-out, background-color .12s ease-out;\n  }\n}'));
assert.match(source, /html:is\(\[data-motion=reduced\], \[data-motion=off\]\)[\s\S]*?transition: none !important; animation: none !important;/);
assert.match(source, /\.prog i \{[^}]*width: 0;[^}]*\}/);
console.log('PASS: available secondary action transition contract');
if (process.argv[2] === '--static') process.exit(0);
if (!process.argv[2]) throw Error('Provide Chrome/Chromium executable path, or --static');

const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe:true });
  try {
    const page = await browser.newPage();
    const client = await page.target().createCDPSession();
    const media = (motion='no-preference', forced='none') => client.send('Emulation.setEmulatedMedia', {
      features:[{name:'prefers-reduced-motion',value:motion},{name:'forced-colors',value:forced}]
    });
    const property = id => page.$eval('#'+id, el=>getComputedStyle(el).transitionProperty);
    await media();
    for (const theme of ['dark','light']) {
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'"><body><main class="main"><div class="stage">' +
        '<section class="drawer download-page" id="drawer"><div class="drawer-body"><button class="btn ghost" id="listWide">Clear finished</button>' +
        '<div class="download-list"><div class="dl"><div class="name">Sample</div><div class="meta">25%</div><div class="prog" role="progressbar" aria-valuenow="25"><i style="width:25%"></i></div>' +
        '<div class="acts"><button class="btn small ghost" id="pause" aria-disabled="false" aria-busy="false">Pause</button>' +
        '<button class="btn small ghost" id="disabled" disabled>Disabled</button><button class="btn small ghost" id="waiting" aria-disabled="true" aria-busy="true">Loading…</button>' +
        '<button class="btn small ghost" id="busy" aria-busy="true">Busy</button><button class="btn small" id="primary">Open</button></div></div></div></div></section></div></main></body></html>');
      await page.addStyleTag({ content: require('./source')('styles.css') });
      // Let the pre-existing drawer entrance finish before checking geometry.
      await page.evaluate(async () => {
        await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));
      });
      assert.equal(await property('pause'),'transform, background-color');
      for (const id of ['disabled','waiting','busy','primary','listWide']) assert.equal(await property(id),'transform');
      const geometry = () => page.$eval('#pause', el => {const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];});
      const before = await geometry();
      await page.mouse.move(5,5); await new Promise(r => setTimeout(r, 400)); // the last hover has faded
      const initial = await page.$eval('#pause', async el=>{ await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{}))); return getComputedStyle(el).backgroundColor; });
      await page.hover('#pause');
      const hovered = await page.$eval('#pause', async el=>{
        getComputedStyle(el).backgroundColor;
        await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));
        return getComputedStyle(el).backgroundColor;
      });
      // The existing light-theme hover uses the same --panel-3 fill as rest.
      // Keep that palette and its immediate hover outline rather than invent a new color.
      if (theme==='dark') assert.notEqual(hovered,initial);
      else assert.equal(hovered,initial);
      assert.notEqual(await page.$eval('#pause', el=>getComputedStyle(el).boxShadow),'none');
      assert.deepEqual(await geometry(),before);
      const pending = await page.$eval('#pause', el=>{
        el.focus();
        el.setAttribute('aria-busy','true');
        el.setAttribute('aria-disabled','true');
        return {property:getComputedStyle(el).transitionProperty,focused:document.activeElement===el};
      });
      assert.equal(pending.property,'transform');
      assert(pending.focused);
      const recovered = await page.$eval('#pause', el=>{
        el.setAttribute('aria-busy','false');el.setAttribute('aria-disabled','false');
        return getComputedStyle(el).transitionProperty;
      });
      assert.equal(recovered,'transform, background-color');
      const progress = await page.$eval('.prog', el=>{
        el.firstElementChild.style.width='75%';el.setAttribute('aria-valuenow','75');
        return {fraction:el.firstElementChild.getBoundingClientRect().width/el.getBoundingClientRect().width,transitions:el.firstElementChild.getAnimations().length,value:el.getAttribute('aria-valuenow')};
      });
      assert(Math.abs(progress.fraction-.75)<.01);
      assert.equal(progress.transitions,0);
      assert.equal(progress.value,'75');
      for (const mode of ['reduced','off']) {
        await page.evaluate(m=>document.documentElement.dataset.motion=m,mode);
        assert.equal(await property('pause'),'none');
      }
      await page.evaluate(()=>document.documentElement.dataset.motion='full');
      await media('reduce');
      assert.equal(await property('pause'),'none');
      await media('no-preference','active');
      assert.equal(await property('pause'),'transform');
      await media();
      console.log('PASS:',theme,'hover, bounds, busy/disabled exclusion, progress, keyboard focus, motion settings and forced colors');
    }
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
