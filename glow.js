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

  const rowSelector = '#drawer-body :is(.fav,.hist,.dl,.login-row), #modal-body :is(.fav,.hist,.login-row,.dl,.tour-card,.wn-card), .settings-results :is(.row,.wp,.shader,.swatch), .settings-nav button, #quick-body :is(.row,.wp,.shader,.swatch), #command-results [role=option], .gxmenu .gm-item';
  let row, rowFrame = 0, rowPoint;
  const rowActive = () => !document.hidden && !reduced.matches && root.dataset.motion === 'full' &&
    root.dataset.light !== '0' && !document.body.matches('.plain,.boss,.covered') && !!root.dataset.shellTheme;
  function clearRow() {
    if (rowFrame) cancelAnimationFrame(rowFrame);
    rowFrame = 0; rowPoint = null;
    if (row) for (const key of ['--row-light-x','--row-light-y','--row-edge-x','--row-edge-angle']) row.style.removeProperty(key);
    row = null;
  }
  function aimRow(e) {
    if (e.pointerType === 'touch' || !rowActive()) { clearRow(); return; }
    const next = e.target.closest?.(rowSelector);
    if (!next || next.matches(':disabled')) { clearRow(); return; }
    if (row !== next) { clearRow(); row = next; }
    rowPoint = { x: e.clientX, y: e.clientY };
    if (!rowFrame) rowFrame = requestAnimationFrame(() => {
      rowFrame = 0;
      if (!row?.isConnected || !rowActive() || !row.matches(':hover')) { clearRow(); return; }
      const r = row.getBoundingClientRect();
      if (!r.width || !r.height) { clearRow(); return; }
      const x = Math.max(0, Math.min(100, (rowPoint.x-r.left)/r.width*100));
      const y = Math.max(0, Math.min(100, (rowPoint.y-r.top)/r.height*100));
      row.style.setProperty('--row-light-x', x+'%');
      row.style.setProperty('--row-light-y', y+'%');
      row.style.setProperty('--row-edge-x', x+'%');
      row.style.setProperty('--row-edge-angle', x < 50 ? '90deg' : '270deg');
    });
  }

  let pageActive = true;
  const effects = new Map();
  const lively = () => pageActive && !document.hidden && root.dataset.motion === 'full' && root.dataset.light !== '0' && !reduced.matches && !document.body.classList.contains('plain') &&
    /^trace/.test(root.dataset.shellTheme || root.dataset.look || '');
  function stopPointer() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    spot.classList.remove('on');
  }
  function stop() {
    clearRow();
    clearTimeout(timer); timer = 0;
    stopPointer();
    for (const [node, id] of effects) { clearTimeout(id); node.remove(); }
    effects.clear();
    root.classList.add('calm');
  }
  const calm = () => stop(); // rests until something happens: the light also follows the mouse over a window that is not in front
  function activity() {
    if (!lively()) { stop(); return; }
    clearTimeout(timer);
    timer = setTimeout(stop, CALM_AFTER);
    root.classList.remove('calm');
  }
  const wake = () => activity();
  function expire(node, delay) {
    effects.set(node, setTimeout(() => { effects.delete(node); node.remove(); }, delay));
  }
  function step() {
    frame = 0;
    if (!lively()) { stop(); return; }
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
    if (!point || !lively() || covered(point)) { stopPointer(); return; }
    if (root.dataset.sidebar === 'right') point = { x: innerWidth - point.x, y: point.y }; // the whole layer is mirrored then
    activity();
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
    expire(ring, 450);
    if (aura.querySelectorAll('.wave').length > 2) return; // fast clicking doesn't pile up
    const wave = document.createElement('i');
    wave.className = 'wave';
    wave.style.left = (root.dataset.sidebar === 'right' ? innerWidth - e.clientX : e.clientX) + 'px';
    wave.style.top = e.clientY + 'px';
    aura.append(wave);
    expire(wave, 900);
  }
  // One flash of light along the top bar and down the sidebar: when you unlock, or choose this look
  function sweep() {
    if (!lively()) return;
    activity();
    const light = document.createElement('div');
    light.className = 'sweep';
    light.innerHTML = '<i></i><i></i>';
    aura.append(light);
    expire(light, 1400);
  }
  addEventListener('pointermove', (e) => { aim({ x: e.clientX, y: e.clientY }); aimRow(e); }, { passive: true });
  document.addEventListener('mouseleave', () => { aim(null); clearRow(); });
  addEventListener('pointercancel', clearRow);
  addEventListener('pointerdown', press, { passive: true, capture: true });
  addEventListener('keydown', () => { if (lively()) activity(); }, { passive: true });
  document.addEventListener('visibilitychange', activity);
  addEventListener('pagehide', () => { pageActive = false; stop(); });
  addEventListener('pageshow', () => { pageActive = true; activity(); });
  // Lock/local pages do not receive the shell's window focus callbacks.
  if (document.getElementById('pw')) { addEventListener('blur', calm); addEventListener('focus', wake); }
  reduced.addEventListener('change', activity);
  new MutationObserver(activity).observe(root, { attributes: true, attributeFilter: ['data-motion', 'data-light', 'data-look', 'data-shell-theme'] });
  window.SultanGlow = { aim, calm, wake, lively, sweep };
  wake();
})();
