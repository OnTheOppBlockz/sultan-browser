// Run: node test/sidebar-motion.js <Chrome-or-Chromium executable>
// --static validates the scoped rule without opening a browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cssPath = path.join(__dirname, '..', 'styles.css');
const source = fs.readFileSync(cssPath, 'utf8');
const selector = 'html[data-motion=full] .sidebar .side-btn:is([data-panel=favs], [data-panel=later], [data-panel=downloads], [data-panel=history]):enabled';
const rule = '@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {\n  ' + selector + ' {\n    transition: transform .12s, background-color .12s ease-out;\n  }\n}';
assert(source.includes(rule), 'only enabled ordinary browsing drawers should receive the new transition');
assert(source.includes('.side-btn.active::before { transform: scaleY(1); }'));
assert.match(source, /html:is\(\[data-motion=reduced\], \[data-motion=off\]\)[\s\S]*?transition: none !important; animation: none !important;/);
console.log('PASS: narrow sidebar transition and motion override contract');
if (process.argv[2] === '--static') process.exit(0);
if (!process.argv[2]) throw Error('Provide Chrome/Chromium executable path, or --static');

const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try {
    const page = await browser.newPage();
    const client = await page.target().createCDPSession();
    const media = (motion='no-preference', forced='none') => client.send('Emulation.setEmulatedMedia', {
      features: [{name:'prefers-reduced-motion', value:motion}, {name:'forced-colors', value:forced}]
    });
    const panels = ['favs','later','downloads','history','control','videos','logins'];
    const property = id => page.$eval('#'+id, el => getComputedStyle(el).transitionProperty);
    const geometry = () => page.$eval('#favs', el => {
      const r = el.getBoundingClientRect(); return [r.x,r.y,r.width,r.height];
    });
    await media();
    for (const theme of ['dark','light']) for (const side of ['left','right']) {
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="'+theme+'" data-sidebar="'+side+'"><body>' +
        '<aside class="sidebar">' + panels.map(p => '<button class="side-btn" data-panel="'+p+'" id="'+p+'">'+p+'</button>').join('') +
        '<button class="side-btn" data-panel="history" id="disabled" disabled>Disabled</button><button class="side-btn" id="settings">Settings</button>' +
        '<button class="side-btn on" id="shield">Shield</button></aside><main class="main"></main></body></html>');
      await page.addStyleTag({path:cssPath});
      await page.mouse.move(400,400);
      for (const p of panels.slice(0,4)) assert.equal(await property(p),'transform, background-color');
      for (const p of [...panels.slice(4),'disabled','settings','shield']) assert.equal(await property(p),'transform');
      const before = await geometry();
      await page.hover('#favs');
      const hoverFill = await page.$eval('#favs', async el => {
        getComputedStyle(el).backgroundColor; // flush style and start the transition
        const animations = el.getAnimations().filter(a => a.transitionProperty === 'background-color');
        await Promise.all(animations.map(a => a.finished));
        return getComputedStyle(el).backgroundColor;
      });
      // Some transports may return after a 120ms animation ends; selection below captures it synchronously.
      assert.notEqual(hoverFill,'rgba(0, 0, 0, 0)');
      await page.mouse.move(400,400);
      const selection = await page.$eval('#favs', async el => {
        await Promise.all(el.getAnimations().map(a => a.finished.catch(()=>{})));
        const initial = getComputedStyle(el).backgroundColor;
        el.focus();
        el.classList.add('active');
        const style = getComputedStyle(el);
        const icon = style.color;
        const effects = el.getAnimations().filter(a => a.effect?.target===el && !a.effect?.pseudoElement).map(a => a.transitionProperty);
        // Wait for the pre-existing 140ms active marker as well as the new 120ms fill.
        getComputedStyle(el,'::before').transform;
        await Promise.all(document.getAnimations().map(a => a.finished.catch(()=>{})));
        const active = getComputedStyle(el).backgroundColor;
        return {initial,active,icon,endIcon:getComputedStyle(el).color,effects,focused:document.activeElement===el,marker:getComputedStyle(el,'::before').transform};
      });
      assert.notEqual(selection.active,selection.initial);
      assert(selection.effects.includes('background-color'));
      assert(selection.effects.every(p => p==='background-color'));
      assert(selection.focused);
      assert.equal(selection.icon,selection.endIcon,'icon color must update immediately');
      assert.equal(selection.marker,'matrix(1, 0, 0, 1, 0, 0)');
      assert.deepEqual(await geometry(),before);
      for (const mode of ['reduced','off']) {
        await page.evaluate(m => document.documentElement.dataset.motion=m, mode);
        assert.equal(await property('favs'),'none');
      }
      await page.evaluate(() => document.documentElement.dataset.motion='full');
      await media('reduce');
      assert.equal(await property('favs'),'none');
      await media('no-preference','active');
      assert.equal(await property('favs'),'transform');
      await media();
      console.log('PASS:',theme,side,'hover fill, selection transition, geometry, focus, motion settings and forced colors');
    }
  } finally { await browser.close(); }
})().catch(err=>{ console.error(err); process.exitCode=1; });
