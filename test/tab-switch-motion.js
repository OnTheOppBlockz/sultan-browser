// Run: node test/tab-switch-motion.js <Chrome-or-Chromium path>
// The fixture uses the real stylesheet and no Electron, sites or profiles.
// --static checks the narrow CSS contract without launching Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cssPath = path.join(__dirname, '..', 'styles.css');
const css = fs.readFileSync(cssPath, 'utf8');

function staticContract(source) {
  const match = source.match(/@media\s*\(prefers-reduced-motion:\s*no-preference\)\s+and\s+\(forced-colors:\s*none\)\s*\{\s*html\[data-motion=full\] \.tab:not\(\.arriving,\s*\.departing,\s*\.dragging\)\s*\{([^}]+)\}/);
  assert(match, 'tab transition must be scoped to full motion, no forced colors and stationary tabs');
  assert.equal(match[1].trim(), 'transition: opacity .12s, background-color .12s ease-out;');
  assert.match(source, /\.tab\.active::after\s*\{[^}]*height:\s*2px/);
  assert.match(source, /html:is\(\[data-motion=reduced\], \[data-motion=off\]\)[\s\S]*?transition: none !important; animation: none !important;/);
}
staticContract(css);
console.log('PASS: narrow tab transition and motion override contract');
if (process.argv[2] === '--static') process.exit(0);
if (!process.argv[2]) throw Error('Provide Chrome/Chromium executable path, or --static');

const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.argv[2], pipe: true });
  try {
    const page = await browser.newPage();
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'no-preference'}]);
    for (const theme of ['dark','light']) {
      await page.setContent('<!doctype html><html data-motion="full" data-shell-theme="' + theme +
        '"><body><div class="top"><div class="tabs"><div class="tab active" id="a" role="tab" aria-selected="true"><button class="tab-select">First</button></div>' +
        '<div class="tab" id="b" role="tab" aria-selected="false"><button class="tab-select">Second</button></div></div></div></body></html>');
      await page.addStyleTag({ path: cssPath });
      const result = await page.evaluate(async () => {
        const root = document.documentElement;
        const [a,b] = [document.querySelector('#a'), document.querySelector('#b')];
        const geometry = () => [a,b].map(el => {
          const r = el.getBoundingClientRect();
          return [r.x,r.y,r.width,r.height];
        });
        const property = el => getComputedStyle(el).transitionProperty;
        const before = geometry();
        const initial = [a,b].map(property);
        const focus = b.querySelector('button');
        focus.focus();
        a.classList.remove('active'); b.classList.add('active');
        a.setAttribute('aria-selected','false'); b.setAttribute('aria-selected','true');
        const after = geometry();
        const effects = [a,b].flatMap(el => el.getAnimations().map(anim => anim.transitionProperty));
        const activeMarker = getComputedStyle(b,'::after').content !== 'none';
        const oldMarker = getComputedStyle(a,'::after').content === 'none';
        const focusKept = document.activeElement === focus;
        await Promise.all([a,b].flatMap(el => el.getAnimations().map(anim => anim.finished.catch(() => {}))));
        const completed = getComputedStyle(b).backgroundColor !== getComputedStyle(a).backgroundColor;
        const excluded = {};
        for (const name of ['arriving','departing','dragging']) {
          a.classList.add(name); excluded[name] = property(a); a.classList.remove(name);
        }
        const modes = {};
        for (const mode of ['reduced','off']) {
          root.dataset.motion = mode;
          modes[mode] = property(a);
        }
        root.dataset.motion = 'full';
        return {before,after,initial,effects,activeMarker,oldMarker,focusKept,completed,excluded,modes};
      });
      assert.deepEqual(result.after,result.before,theme + ': tab geometry must not move');
      assert.deepEqual(result.initial,['opacity, background-color','opacity, background-color']);
      assert(result.effects.includes('background-color'),theme + ': expected a real CSS transition');
      assert(result.effects.every(p => p === 'background-color'),theme + ': no other transition on selection');
      assert(result.activeMarker && result.oldMarker && result.focusKept && result.completed);
      assert(Object.values(result.excluded).every(p => p === 'opacity'));
      assert(Object.values(result.modes).every(p => p === 'none'));
      await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
      assert.equal(await page.$eval('#a', el => getComputedStyle(el).transitionProperty), 'none');
      await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
      console.log('PASS:', theme, 'tab switch, focus, geometry, full/reduced/off and system reduced motion');
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
