// The violet light behind the sidebar, the top bar and the lock screen (Trace look only).
// It breathes on its own, follows the mouse, and stops moving when nothing happens so it costs no power.
(function () {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const aura = document.createElement('div');
  aura.id = 'aura';
  aura.setAttribute('aria-hidden', 'true');
  aura.innerHTML = '<i class="wash"></i><i class="drift"></i><i class="dust across"></i><i class="dust down"></i><i class="spot"></i><i class="tail"></i>';
  document.body.prepend(aura);
  const spot = aura.querySelector('.spot'), tail = aura.querySelector('.tail');
  const CALM_AFTER = 20000;
  let x = 0, y = 0, tailX = 0, tailY = 0, toX = 0, toY = 0, frame = 0, timer = 0;

  const lively = () => root.dataset.motion === 'full' && root.dataset.light !== '0' && !reduced.matches && !document.body.classList.contains('plain') &&
    (root.dataset.shellTheme === 'trace' || root.dataset.look === 'trace');
  function calm() { clearTimeout(timer); timer = 0; root.classList.add('calm'); }
  function wake() {
    clearTimeout(timer);
    timer = setTimeout(calm, CALM_AFTER);
    root.classList.remove('calm');
  }
  function step() {
    frame = 0;
    const dx = toX - x, dy = toY - y, fast = Math.min(Math.hypot(dx, dy) / 260, .7); // it stretches the way it flies
    x += dx * .2; y += dy * .2;
    tailX += (x - tailX) * .09; tailY += (y - tailY) * .09;
    spot.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) rotate(' + Math.atan2(dy, dx).toFixed(2) + 'rad) scale(' + (1 + fast).toFixed(2) + ',' + (1 - fast * .3).toFixed(2) + ')';
    tail.style.transform = 'translate3d(' + tailX.toFixed(1) + 'px,' + tailY.toFixed(1) + 'px,0)';
    if (Math.abs(toX - tailX) + Math.abs(toY - tailY) > .6) frame = requestAnimationFrame(step);
  }
  // The web page covers the light, so there is nothing to move while the mouse is well inside it
  const stage = document.querySelector('.stage');
  function covered(point) {
    const r = stage?.getBoundingClientRect(), reach = 230;
    return !!r && point.y > r.top + reach && (root.dataset.sidebar === 'right' ? point.x < r.right - reach : point.x > r.left + reach);
  }
  // null: the mouse has left the window
  function aim(point) {
    if (!point || !lively() || covered(point)) { spot.classList.remove('on'); return; }
    if (root.dataset.sidebar === 'right') point = { x: innerWidth - point.x, y: point.y }; // the whole layer is mirrored then
    wake();
    if (!spot.classList.contains('on')) { x = tailX = point.x; y = tailY = point.y; spot.classList.add('on'); }
    toX = point.x; toY = point.y;
    if (!frame) frame = requestAnimationFrame(step);
  }
  // Where you press a control: a short ring of light, and a wide wave behind everything
  function press(e) {
    if (e.button || !lively() || !e.target.closest?.('button, .tab, select, input, a')) return;
    const ring = document.createElement('i');
    ring.className = 'spark';
    ring.style.left = e.clientX + 'px';
    ring.style.top = e.clientY + 'px';
    document.body.append(ring);
    setTimeout(() => ring.remove(), 450);
    if (aura.querySelectorAll('.wave').length > 2) return; // fast clicking doesn't pile up
    const wave = document.createElement('i');
    wave.className = 'wave';
    wave.style.left = (root.dataset.sidebar === 'right' ? innerWidth - e.clientX : e.clientX) + 'px';
    wave.style.top = e.clientY + 'px';
    aura.append(wave);
    setTimeout(() => wave.remove(), 900);
  }
  // One flash of light along the top bar and down the sidebar: when you unlock, or choose this look
  function sweep() {
    if (!lively()) return;
    wake();
    const light = document.createElement('div');
    light.className = 'sweep';
    light.innerHTML = '<i></i><i></i>';
    aura.append(light);
    setTimeout(() => light.remove(), 1400);
  }
  addEventListener('pointermove', (e) => aim({ x: e.clientX, y: e.clientY }), { passive: true });
  document.addEventListener('mouseleave', () => aim(null));
  addEventListener('pointerdown', press, { passive: true, capture: true });
  addEventListener('keydown', () => { if (lively()) wake(); }, { passive: true });
  window.SultanGlow = { aim, calm, wake, lively, sweep };
  wake();
})();
