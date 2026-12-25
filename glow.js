// The violet light behind the sidebar, the top bar and the lock screen (Trace look only).
// It breathes on its own, follows the mouse, and stops moving when nothing happens so it costs no power.
(function () {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const aura = document.createElement('div');
  aura.id = 'aura';
  aura.setAttribute('aria-hidden', 'true');
  aura.innerHTML = '<i class="wash"></i><i class="drift"></i><i class="spot"></i>';
  document.body.prepend(aura);
  const spot = aura.querySelector('.spot');
  const CALM_AFTER = 20000;
  let x = 0, y = 0, toX = 0, toY = 0, frame = 0, timer = 0;

  const lively = () => root.dataset.motion === 'full' && !reduced.matches && !document.body.classList.contains('plain') &&
    (root.dataset.shellTheme === 'trace' || root.dataset.look === 'trace');
  function calm() { clearTimeout(timer); timer = 0; root.classList.add('calm'); }
  function wake() {
    clearTimeout(timer);
    timer = setTimeout(calm, CALM_AFTER);
    root.classList.remove('calm');
  }
  function step() {
    frame = 0;
    x += (toX - x) * .2; y += (toY - y) * .2;
    spot.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    if (Math.abs(toX - x) + Math.abs(toY - y) > .6) frame = requestAnimationFrame(step);
  }
  // null: the mouse has left the window
  function aim(point) {
    if (!lively()) return;
    if (!point) { spot.classList.remove('on'); return; }
    if (root.dataset.sidebar === 'right') point = { x: innerWidth - point.x, y: point.y }; // the whole layer is mirrored then
    wake();
    if (!spot.classList.contains('on')) { x = point.x; y = point.y; spot.classList.add('on'); }
    toX = point.x; toY = point.y;
    if (!frame) frame = requestAnimationFrame(step);
  }
  // A short ring of light where you press a control
  function press(e) {
    if (e.button || !lively() || !e.target.closest?.('button, .tab, select, input, a')) return;
    const ring = document.createElement('i');
    ring.className = 'spark';
    ring.style.left = e.clientX + 'px';
    ring.style.top = e.clientY + 'px';
    document.body.append(ring);
    setTimeout(() => ring.remove(), 450);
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
