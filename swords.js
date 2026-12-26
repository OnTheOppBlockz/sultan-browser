// When Sultan starts, two of the logo's swords clash and one of them flies into the logo on the lock screen.
// main.js asks for it once per start, with the sound volume in the address. Any key or click ends it at once.
(() => {
  const level = new URLSearchParams(location.search).get('swords');
  const crest = document.querySelector('.crest');
  if (level === null || document.hidden || document.documentElement.dataset.motion !== 'full' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Milliseconds: the swords are drawn back, swing, hit, spring apart and come to rest, then one flies home
  const DRAWN = 230, HIT = 600, HOME = 1330, END = 1850;

  /* ---------- the sword, straight from the logo ---------- */
  // Its parts in the logo's own coordinates (256 x 256): blade, guard, two knobs, collar, grip, pommel
  const [blade, ...hilt] = crest.querySelector('path').getAttribute('d').match(/M[^Z]*Z/g).map((d) => new Path2D(d));
  const HAND = [104, 178], EDGE = [147, 118]; // where it is held, and where the blades meet
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent').trim(), light = css.getPropertyValue('--accent-2').trim();

  const canvas = document.createElement('canvas');
  canvas.id = 'swords';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  document.body.append(canvas);
  const g = canvas.getContext('2d');
  const cx = innerWidth / 2, cy = innerHeight / 2, size = Math.min(innerWidth, innerHeight) / 285;

  const steel = g.createLinearGradient(118, 92, 172, 128);
  steel.addColorStop(0, '#ffffff'); steel.addColorStop(.5, '#e4e1ee'); steel.addColorStop(.62, '#aaa5bd'); steel.addColorStop(.85, light); steel.addColorStop(1, accent);
  const grip = g.createLinearGradient(90, 150, 130, 215);
  grip.addColorStop(0, light); grip.addColorStop(1, accent);

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const smooth = (v) => { v = clamp(v); return v * v * v * (v * (v * 6 - 15) + 10); };

  // How far a sword is turned back (degrees) and away from its place at time t
  function pose(t) {
    if (t < DRAWN) return { turn: -44 - 38 * smooth(t / DRAWN), away: 26 + 16 * smooth(t / DRAWN) };
    if (t < HIT) { const v = (t - DRAWN) / (HIT - DRAWN), p = v * v * (2.2 - 1.2 * v); return { turn: -82 * (1 - p), away: 42 * (1 - p) }; }
    const u = Math.max(0, t - HIT - 35) / 1000; // a moment of standstill gives the hit its weight
    const spring = Math.exp(-6.5 * u) * Math.sin(10.5 * u);
    return { turn: -34 * spring, away: 26 * spring };
  }

  function sword(t, side, alpha) {
    const { turn, away } = pose(t);
    const home = side < 0 ? smooth((t - HOME) / (END - 130 - HOME)) : 0;
    g.save();
    g.globalAlpha = alpha;
    if (home) {
      const r = crest.getBoundingClientRect(), k = size + (r.width / 256 - size) * home;
      g.translate(cx + (r.left - cx) * home, cy + (r.top - cy) * home);
      g.scale(k, k);
      g.translate(-EDGE[0] * (1 - home), -EDGE[1] * (1 - home));
    } else {
      g.translate(cx, cy);
      g.scale(-side * size, size); // the right one is the logo's sword in a mirror
      g.translate(-EDGE[0] - away, -EDGE[1] + away * .25);
      g.translate(...HAND); g.rotate(turn * Math.PI / 180); g.translate(-HAND[0], -HAND[1]);
    }
    g.fillStyle = steel; g.fill(blade);
    g.fillStyle = grip; for (const part of hilt) g.fill(part);
    // a gleam runs up the steel after the hit
    const run = (t - HIT - 90) / 420;
    if (run > 0 && run < 1) {
      g.clip(blade);
      const y = 190 - 170 * run, gleam = g.createLinearGradient(0, y - 24, 0, y + 24);
      gleam.addColorStop(0, 'rgba(255,255,255,0)'); gleam.addColorStop(.5, '#fff'); gleam.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gleam; g.fillRect(60, y - 24, 140, 48);
    }
    g.restore();
  }

  /* ---------- the hit ---------- */
  const sparks = Array.from({ length: 80 }, () => {
    const angle = Math.random() * Math.PI * 2, speed = 160 + 620 * Math.random() ** 2;
    return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed - 130, life: .28 + .5 * Math.random(), width: .8 + 1.6 * Math.random(), color: ['#fff', light, light, accent][Math.floor(Math.random() * 4)] };
  });
  const DRAG = 3.2, FALL = 620;
  const along = (s, u) => [s.x * (1 - Math.exp(-DRAG * u)) / DRAG, s.y * (1 - Math.exp(-DRAG * u)) / DRAG + FALL * u * u / 2];
  function clash(u) {
    g.save();
    g.translate(cx, cy);
    g.globalCompositeOperation = 'lighter';
    const flash = Math.exp(-9 * u);
    if (flash > .01) {
      const glow = g.createRadialGradient(0, 0, 0, 0, 0, 190);
      glow.addColorStop(0, '#fff'); glow.addColorStop(.12, light); glow.addColorStop(.45, accent + '55'); glow.addColorStop(1, accent + '00');
      g.globalAlpha = flash; g.fillStyle = glow; g.fillRect(-cx, -cy, innerWidth, innerHeight);
      g.fillStyle = '#fff'; // a four-pointed glint
      for (const [w, h] of [[150, 2.2], [2.2, 105]]) { g.beginPath(); g.moveTo(-w * flash, 0); g.lineTo(0, -h); g.lineTo(w * flash, 0); g.lineTo(0, h); g.fill(); }
    }
    const ring = 1 - Math.exp(-5 * u);
    g.globalAlpha = .55 * Math.exp(-6 * u); g.strokeStyle = light; g.lineWidth = 5 * (1 - ring) + .5;
    g.beginPath(); g.arc(0, 0, 12 + 200 * ring, 0, Math.PI * 2); g.stroke();
    g.lineCap = 'round';
    for (const s of sparks) {
      if (u > s.life) continue;
      g.globalAlpha = 1 - (u / s.life) ** 2; g.strokeStyle = s.color; g.lineWidth = s.width;
      g.beginPath(); g.moveTo(...along(s, Math.max(0, u - .022))); g.lineTo(...along(s, u)); g.stroke();
    }
    g.restore();
  }

  function draw(t) {
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    g.globalAlpha = 1 - smooth((t - HOME - 40) / 380);
    g.fillStyle = '#000'; g.fillRect(0, 0, innerWidth, innerHeight);
    const u = (t - HIT) / 1000;
    if (u > 0) { const shake = 7 * Math.exp(-11 * u); g.translate(shake * Math.sin(75 * u), shake * Math.cos(61 * u) * .6); }
    for (const side of [1, -1]) {
      const alpha = 1 - (side > 0 ? smooth((t - HOME + 60) / 260) : smooth((t - END + 130) / 130));
      // motion blur: where the sword was during the last moments of the swing
      if (t > DRAWN && t < HIT + 30) for (let i = 24; i; i--) sword(Math.min(t, HIT) - i * 1.7, side, alpha * .075 * (1 - i / 25));
      if (alpha > 0) sword(t, side, alpha);
    }
    if (t < 170) { g.globalAlpha = 1 - smooth(t / 170); g.fillStyle = '#000'; g.fillRect(0, 0, innerWidth, innerHeight); }
    if (u > 0 && u < .9) clash(u);
  }

  /* ---------- the sound: air, steel on steel, and two blades ringing ---------- */
  let audio = null;
  function sound(volume, at) {
    const out = audio.createGain(), press = audio.createDynamicsCompressor(), room = audio.createConvolver(), wet = audio.createGain();
    const noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate), hall = audio.createBuffer(2, audio.sampleRate, audio.sampleRate);
    noise.getChannelData(0).forEach((_, i, d) => { d[i] = Math.random() * 2 - 1; });
    for (const c of [0, 1]) hall.getChannelData(c).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 4; });
    out.gain.value = volume; wet.gain.value = .3; room.buffer = hall;
    press.connect(out).connect(audio.destination);
    press.connect(room).connect(wet).connect(out);
    // peak loudness reached after `rise` seconds, then dying away over `fall`
    const shape = (start, rise, peak, fall) => {
      const gain = audio.createGain();
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + rise);
      gain.gain.exponentialRampToValueAtTime(.0001, start + rise + fall);
      return gain;
    };
    const rush = (start, rise, peak, fall, type, from, to, q) => {
      const source = audio.createBufferSource(), filter = audio.createBiquadFilter();
      source.buffer = noise; filter.type = type; filter.Q.value = q;
      filter.frequency.setValueAtTime(from, start);
      filter.frequency.exponentialRampToValueAtTime(to, start + rise + fall);
      source.connect(filter).connect(shape(start, rise, peak, fall)).connect(press);
      source.start(start, Math.random() * .2); source.stop(start + rise + fall);
    };
    rush(at - .3, .27, .30, .06, 'bandpass', 380, 2100, 1.1);    // the swing
    rush(at, .001, .95, .05, 'highpass', 2400, 3800, .7);        // steel hits steel
    rush(at + .004, .02, .16, .34, 'bandpass', 4200, 7600, 5);   // one edge slides along the other
    // Each blade rings like a metal bar: overtones that don't fit a chord, the high ones gone first
    for (const [base, loud] of [[1046, .17], [1187, .13]]) {
      for (const [ratio, part, fall] of [[1, .55, 1.15], [2.756, 1, .95], [2.781, .7, .85], [5.404, .6, .55], [5.46, .35, .5], [8.933, .3, .26]]) {
        const tone = audio.createOscillator();
        tone.frequency.setValueAtTime(base * ratio * 1.012, at);
        tone.frequency.exponentialRampToValueAtTime(base * ratio, at + .05);
        tone.connect(shape(at, .002, loud * part, fall)).connect(press);
        tone.start(at); tone.stop(at + fall + .01);
      }
    }
  }

  let ended = false, begun = 0, pendingFrame = null, resumeTimer = null, audioTimer = null;
  function closeAudio() {
    clearTimeout(audioTimer); audioTimer = null;
    if (audio) { try { audio.close().catch(() => {}); } catch { /* already closed */ } audio = null; }
    document.removeEventListener('visibilitychange', onVisibility);
    removeEventListener('pagehide', stop);
  }
  function stop() { end(true); }
  function onVisibility() { if (document.hidden) stop(); }
  function end(force = false) {
    if (ended) { if (force === true) closeAudio(); return; }
    ended = true;
    if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
    pendingFrame = null;
    clearTimeout(resumeTimer); resumeTimer = null;
    for (const type of ['keydown', 'pointerdown']) removeEventListener(type, end, true);
    canvas.remove();
    // A visible, completed clash may ring out. Hidden/closed pages stop immediately.
    if (force === true || !audio || !begun || performance.now() - begun < HIT) closeAudio();
    else audioTimer = setTimeout(closeAudio, 1500);
  }
  for (const type of ['keydown', 'pointerdown']) addEventListener(type, end, true);
  document.addEventListener('visibilitychange', onVisibility);
  addEventListener('pagehide', stop); // (not on blur: a window may lose the focus for a moment while it opens)
  function frame() {
    pendingFrame = null;
    if (ended) return;
    if (document.hidden) return stop();
    const t = performance.now() - begun;
    if (t >= END) return end();
    draw(t);
    pendingFrame = requestAnimationFrame(frame);
  }
  draw(0);
  (async () => {
    // Picture and sound start together. Without a working sound device the picture doesn't wait.
    try {
      if (Number(level) > 0) {
        audio = new AudioContext();
        await Promise.race([audio.resume(), new Promise((r) => { resumeTimer = setTimeout(r, 200); })]);
        clearTimeout(resumeTimer); resumeTimer = null;
      }
      if (ended) return;
      if (audio) sound(Math.min(1, Number(level) / 100), audio.currentTime + HIT / 1000 - Math.min(.1, audio.outputLatency || 0));
    } catch { /* sound is optional */ }
    if (!ended && !document.hidden) pendingFrame = requestAnimationFrame(() => { begun = performance.now(); frame(); });
    else stop();
  })();
})();
