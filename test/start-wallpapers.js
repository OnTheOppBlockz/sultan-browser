// node test/start-wallpapers.js [old-start.js]
// Optional native submission/raster comparison: node test/start-wallpapers.js --chrome <path> [old-start.js]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const current = fs.readFileSync(path.join(__dirname, '../start.js'), 'utf8');
const wallpaperNames = ['grid', 'particles', 'aurora', 'rain', 'none'];
const resolutions = [[1920, 1080], [3840, 2160]];
const section = source => source.slice(source.indexOf('/* ---------------- living wallpapers ---------------- */'),
  source.indexOf('/* GX search effect:'));
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

function setup(source, name, width, height, initiallyFocused = true) {
  const events = () => {
    const listeners = {};
    return {
      addEventListener(type, cb) { (listeners[type] ||= []).push(cb); },
      emit(type, detail) { for (const cb of listeners[type] || []) cb({ detail }); },
    };
  };
  let counts = {};
  const add = (name, value = 1) => { counts[name] = (counts[name] || 0) + value; };
  const makeCanvas = () => {
    let sx = 1, sy = 1;
    const gradient = () => { add('gradient'); return { addColorStop() {} }; };
    const ctx = {
      setTransform(x, _, __, y) { sx = x; sy = y; add('transform'); },
      createLinearGradient: gradient, createRadialGradient: gradient,
      fillRect(_, __, w, h) { add('rectPixels', w * h * sx * sy); add('fillRect'); },
      drawImage(...args) {
        add('drawImage');
        add('rectPixels', args.at(-2) * args.at(-1) * sx * sy);
      },
      beginPath() {}, moveTo() {}, lineTo() {}, arc() {},
      stroke() { add('stroke'); }, fill() { add('fill'); },
    };
    return { width: 0, height: 0, getContext: () => ctx };
  };
  const canvas = makeCanvas();
  const classList = { toggle() {} };
  const pattern = ['orbit','weave','dunes'].includes(name) ? name : '';
  const root = { toggleAttribute() {}, dataset: { look: 'dark', pattern }, classList };
  let focused = initiallyFocused;
  const document = { ...events(), hidden: false, hasFocus: () => focused,
    documentElement: root, body: { classList }, getElementById: () => canvas,
    querySelector: events, createElement: makeCanvas };
  const preference = { ...events(), matches: false };
  const window = { ...events(), matchMedia: () => preference, innerWidth: width,
    innerHeight: height, devicePixelRatio: 1 };
  let now = 100, nextId = 0, seed = 42;
  const queue = new Map(), math = Object.create(Math);
  math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  math.hypot = (...args) => { add('hypot'); return Math.hypot(...args); };
  const context = vm.createContext({ dialMotion: new Set(), syncClock() {}, window, document, Math: math,
    getComputedStyle: () => ({ getPropertyValue: () => '#793cfa' }),
    performance: { now: () => now },
    requestAnimationFrame: cb => { const id = ++nextId; queue.set(id, cb); return id; },
    cancelAnimationFrame: id => { queue.delete(id); },
    data: { w: name, motion: 'full' }, wallpaper: pattern || name === 'mine' ? 'none' : name, lastWallpaper: name, cssCache: {},
    isRecord: v => v && typeof v === 'object', applyAccent: () => true,
    applyLook: look => {
      root.dataset.look = look.look || 'dark';
      root.dataset.pattern = ['orbit','weave','dunes'].includes(look.w) ? look.w : '';
      return root.dataset.pattern || look.w === 'mine' ? 'none' : look.w;
    },
  });
  const run = script => vm.runInContext(script, context);
  run(section(source));
  return { run, window, document, preference, queue, canvas,
    focus(value) { focused = value; window.emit(value ? 'focus' : 'blur'); },
    advance(ms) { now += ms; const jobs = [...queue.values()]; queue.clear(); for (const cb of jobs) cb(now); },
    counts: () => ({ ...counts }), clear() { counts = {}; },
  };
}

function lifecycle() {
  const p = setup(current, 'particles', 1920, 1080);
  assert.equal(p.queue.size, 1);
  p.advance(34);
  assert.equal(p.queue.size, 1);
  assert.equal(p.run('elapsed'), 34);
  function idle(action, resume, seen = false) {
    action();
    assert.equal(p.queue.size, 0, 'cancel queued RAF immediately');
    p.clear();
    p.window.innerWidth += 1;
    p.window.emit('resize');
    p.window.emit('sultan-appearance', { w: 'particles', motion: 'full', look: 'dark' });
    if (seen) { assert.equal(p.canvas.width, p.window.innerWidth, 'a window beside the one you use still fits its picture to a new size'); p.clear(); }
    p.advance(10000);
    assert.deepEqual(p.counts(), {}, 'no paint, resize or allocation while inactive');
    resume();
    assert.equal(p.queue.size, 1);
    assert.equal(p.run('elapsed'), 34, 'no phase jump while inactive');
  }
  idle(() => p.window.emit('sultan-window-focus', false), () => p.window.emit('sultan-window-focus', true), true);
  idle(() => { p.document.hidden = true; p.document.emit('visibilitychange'); },
       () => { p.document.hidden = false; p.document.emit('visibilitychange'); });
  idle(() => p.window.emit('sultan-start-visibility', false), () => p.window.emit('sultan-start-visibility', true));
  p.focus(false); assert.equal(p.queue.size, 1, 'it keeps moving while you type in the address bar'); p.focus(true);
  p.preference.matches = true; p.preference.emit('change');
  assert.equal(p.queue.size, 0);
  p.clear(); p.advance(1000); assert.deepEqual(p.counts(), {});
  p.window.emit('sultan-appearance', { w: 'particles', motion: 'off', look: 'dark' });
  assert.equal(p.counts().gradient, 1, 'repaint the cached glow after accent change, even with motion off');
  p.window.emit('sultan-appearance', { w: 'orbit', motion: 'full' });
  assert.equal(p.queue.size, 0);
  assert.equal(p.canvas.width, 0, 'no pixel allocation behind CSS patterns');
  p.window.emit('sultan-appearance', { w: 'none', motion: 'full' });
  assert.equal(p.queue.size, 0);
  assert.equal(p.canvas.width, p.window.innerWidth, 'returning to plain wallpaper restores the canvas');
  const initial = setup(current, 'rain', 3840, 2160, false);
  assert(initial.counts().drawImage > 0, 'a new tab has its picture at once');
  assert.equal(initial.queue.size, 1, '... and it moves although the address bar has the cursor');
  initial.window.emit('pagehide'); assert.equal(initial.queue.size, 0);
  initial.window.emit('resize'); assert.equal(initial.queue.size, 0);
  initial.window.emit('pageshow'); assert.equal(initial.queue.size, 1);
  for (const name of ['orbit', 'weave', 'dunes', 'mine', 'none']) {
    const staticPage = setup(current, name, 3840, 2160);
    assert.equal(staticPage.queue.size, 0);
    staticPage.clear();
    staticPage.advance(1000);
    assert.deepEqual(staticPage.counts(), {});
  }
  console.log('PASS cancellation, visibility, cover signal, typing in the address bar, deferred resize/recolor, phase, reduced motion, patterns and first paint');
}

function measure(source, name, width, height) {
  const p = setup(source, name, width, height);
  if (name === 'none') return { ms: 0, hypot: 0, gradients: 0, rectMP: 0, note: 'no recurring frames' };
  const n = 240;
  p.run('for (let i=0;i<60;i++) PAINT[wallpaper](i*1000/30)');
  const times = [];
  let totals;
  for (let repeat = 0; repeat < 5; repeat++) {
    p.clear();
    const start = performance.now();
    p.run('for (let i=0;i<240;i++) PAINT[wallpaper](i*1000/30)');
    times.push((performance.now() - start) / n);
    totals = p.counts();
  }
  return { ms: +median(times).toFixed(4), hypot: +((totals.hypot || 0)/n).toFixed(2),
    gradients: +((totals.gradient || 0)/n).toFixed(2), rectMP: +((totals.rectPixels || 0)/n/1e6).toFixed(3) };
}

async function native(chrome, oldPath) {
  const browser = await require('puppeteer-core').launch({ executablePath: chrome, pipe: true });
  const old = oldPath && fs.readFileSync(oldPath, 'utf8');
  try {
    for (const [width, height] of resolutions) {
      const page = await browser.newPage();
      await page.setViewport({ width, height, deviceScaleFactor: 1 });
      for (const name of wallpaperNames) {
        let previousHash;
        for (const [version, source] of old ? [['before', old], ['after', current]] : [['after', current]]) {
          await page.setContent('<canvas id="bg"></canvas><main></main>');
          const result = await page.evaluate(({ code, name }) => {
            // Run the real paint code in a simple document, independent of Electron.
            const test = new Function('wallpaper', 'lastWallpaper', 'data', 'cssCache', 'requestAnimationFrame',
              'cancelAnimationFrame', 'Math', code + `
                const count = 60;
                resize(); PAINT[wallpaper](0);
                if (wallpaper === 'none') return { note: 'no recurring frames' };
                for (let i = 0; i < 10; i++) PAINT[wallpaper](i * 1000 / 30);
                const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                let pixelHash = 2166136261;
                for (const value of pixels) pixelHash = Math.imul(pixelHash ^ value, 16777619) >>> 0;
                const start = performance.now();
                for (let i = 0; i < count; i++) {
                  PAINT[wallpaper](i * 1000 / 30);
                  // Read back a pixel to force Canvas2D submission; cost includes readback.
                  ctx.getImageData(0, 0, 1, 1);
                }
                return { msPerFrame: (performance.now() - start)/count,
                  backing: [canvas.width, canvas.height], pixelHash };
              `);
            document.documentElement.dataset.look = 'dark';
            let seed = 42;
            const math = Object.create(Math);
            math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
            return test(name, name, { motion: 'full' }, {}, () => 1, () => {}, math);
          }, { code: section(source), name });
          console.log(width + 'x' + height, name, version, result);
          if (version === 'before') previousHash = result.pixelHash;
          if (version === 'after' && old && name !== 'none') {
            console.log('Fixed-phase pixel hash:', previousHash === result.pixelHash ? 'identical' : 'different (inspect visually)');
          }
          // New document removes listeners installed by the extracted code.
          await page.goto('about:blank');
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
}

if (process.argv[2] === '--chrome') {
  native(process.argv[3], process.argv[4]).catch(error => { console.error(error); process.exitCode = 1; });
} else {
  lifecycle();
  const old = process.argv[2] && fs.readFileSync(process.argv[2], 'utf8');
  console.log('Node VM + instrumented mock canvas: median JS submission ms/frame, hypot and gradient calls/frame, submitted rectangle megapixels/frame. Not raster/GPU time.');
  for (const [width, height] of resolutions) for (const name of wallpaperNames) {
    const after = measure(current, name, width, height);
    const before = old && measure(old, name, width, height);
    console.log(JSON.stringify({ resolution: width + 'x' + height, name, before, after }));
    if (before && name === 'particles') {
      assert(after.hypot < before.hypot / 10);
      assert.equal(after.gradients, 0);
    }
    if (before && name === 'aurora') assert(after.rectMP < before.rectMP);
  }
  console.log('Static orbit/weave/dunes and personal photo: CSS only, 0 recurring canvas frames.');
}
