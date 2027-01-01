// Sultan start page: living wallpaper, clock, search and speed-dial cards (from your favorites).
// The initial grid is local. Recent tabs arrive only through a live message from the shell.
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
let data = {};
try {
  const parsed = JSON.parse(decodeURIComponent(location.hash.slice(1)) || '{}');
  if (isRecord(parsed)) data = parsed;
} catch { /* use the local defaults */ }

const HEX = /^#[0-9a-f]{6}$/i;
const cssCache = {};
const validHex = value => typeof value === 'string' && HEX.test(value);
function textOnAccent(hex) {
  // Same relative-luminance threshold as the shell theme helper.
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > .179 ? '#000000' : '#ffffff';
}
function applyAccent(colors) {
  if (!Array.isArray(colors) || !validHex(colors[0]) || !validHex(colors[1])) return false;
  const style = document.documentElement.style;
  const changed = cssCache['--accent'] !== colors[0] || cssCache['--accent-2'] !== colors[1];
  cssCache['--accent'] = colors[0];
  cssCache['--accent-2'] = colors[1];
  style.setProperty('--accent', colors[0]);
  style.setProperty('--accent-2', colors[1]);
  style.setProperty('--on-accent', validHex(colors[2]) ? colors[2] : textOnAccent(colors[0]));
  return changed;
}
applyAccent(data.a);
// GX-style by default: no big clock; the search box and speed dial move up
if (!data.c) document.body.classList.add('no-clock');
// 'mine': your own picture, which Sultan hands to this page from your encrypted vault (the canvas stays still)
if (data.w === 'mine') document.body.classList.add('my-wallpaper');
function applyLook(look) {
  const root = document.documentElement;
  root.dataset.corners = ['soft', 'round'].includes(look.corners) ? look.corners : 'sharp';
  root.dataset.density = ['compact', 'roomy'].includes(look.density) ? look.density : 'normal';
  root.dataset.clockLayout = ['inline', 'compact'].includes(look.clockLayout) ? look.clockLayout : 'classic';
  root.dataset.tileSize = ['small', 'medium', 'large'].includes(look.tileSize) ? look.tileSize : 'auto';
  root.dataset.look = ['trace', 'light', 'dark', 'trace light'].includes(look.look) ? look.look : '';
  root.dataset.wall = look.w === 'none' ? 'none' : '';
  root.dataset.pattern = ['orbit', 'weave', 'dunes'].includes(look.w) ? look.w : '';
  if (root.dataset.pattern || look.w === 'mine') return 'none';
  return ['grid', 'particles', 'aurora', 'rain', 'none'].includes(look.w) ? look.w : 'grid';
}
let wallpaper = applyLook(data);
let lastWallpaper = data.w;

/* ---------------- speed dial ---------------- */
const hueOf = (text) => { let h = 0; for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
const dials = document.getElementById('dials');
const sendStart = (sultanStart, value) => window.postMessage({ sultanStart, value }, '*');
function bindBackgroundLink(link, url) {
  const modified = e => e.button === 1 || (e.button === 0 && (e.ctrlKey || e.metaKey));
  link.addEventListener('mousedown', e => { if (modified(e)) e.preventDefault(); });
  const open = e => {
    if (!modified(e)) return;
    e.preventDefault();
    sendStart('background', url);
  };
  link.addEventListener('click', open);
  link.addEventListener('auxclick', open);
}
const add = document.createElement('button');
add.type = 'button';
add.setAttribute('aria-label', T('Add a site'));
add.className = 'tile add';
add.innerHTML = '<div class="card"><b>+</b></div><div class="bar"><span>Add a site</span></div>';
add.addEventListener('click', () => sendStart('add-site'));
const empty = document.createElement('div');
empty.className = 'empty';
empty.textContent = T('Add a favorite here, or press Ctrl+D when visiting a site.');
dials.after(empty);

const menu = document.getElementById('dial-actions');
let menuAnchor = null;
menu.addEventListener('beforetoggle', e => {
  if (e.newState !== 'closed') return;
  const anchor = menuAnchor;
  const restore = menu.contains(document.activeElement);
  menuAnchor = null;
  if (restore) queueMicrotask(() => {
    // Don't steal focus after a click outside or after a replacement menu.
    if (anchor?.isConnected && !menu.matches(':popover-open') &&
        (document.activeElement === document.body || menu.contains(document.activeElement))) anchor.focus();
  });
});
menu.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
  const actions = [...menu.querySelectorAll('button:enabled')];
  const index = actions.indexOf(e.target);
  if (index < 0) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    const anchor = menuAnchor;
    menu.hidePopover();
    if (anchor?.isConnected) anchor.focus();
    return;
  }
  let next;
  switch (e.key) {
    case 'ArrowDown': next = (index + 1) % actions.length; break;
    case 'ArrowUp': next = (index + actions.length - 1) % actions.length; break;
    case 'Home': next = 0; break;
    case 'End': next = actions.length - 1; break;
    default: return; // Leave activation and Tab to the native controls.
  }
  e.preventDefault();
  actions[next].focus();
});
let dragged = null;
function dialInfo(d) {
  let url;
  try { url = new URL(d.url); } catch { return; }
  if (!/^https?:$/.test(url.protocol)) return;
  const host = url.hostname.replace(/^www\./, '');
  const title = String(d.title || host).slice(0, 500);
  return { key: d.url, href: url.href, host, title };
}
function tileFor({ key, href, host, title }) {
  const a = document.createElement('a');
  a.className = 'tile';
  a.translate = false;
  a.href = href;
  bindBackgroundLink(a, key);
  a.dataset.key = key;
  a.style.setProperty('--h', hueOf(host));
  a.innerHTML = '<div class="card"><b aria-hidden="true"></b></div><div class="bar"><span></span><small></small></div>';
  a.querySelector('b').textContent = ([...title.trim()][0] || '?').toUpperCase();
  const label = a.querySelector('span');
  label.textContent = title;
  label.dir = 'auto';
  a.title = title;
  const domain = a.querySelector('small');
  domain.dir = 'ltr';
  domain.textContent = host;
  if (title === host) domain.setAttribute('aria-hidden', 'true');
  a.addEventListener('contextmenu', e => {
    e.preventDefault();
    const box = a.getBoundingClientRect();
    menu.onclick = event => {
      const action = event.target.dataset.action;
      if (!action) return;
      menu.hidePopover();
      a.focus();
      sendStart(action, key);
    };
    menuAnchor = a;
    menu.showPopover();
    menu.style.left = Math.max(4, Math.min(e.clientX || box.left, innerWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(e.clientY || box.top, innerHeight - menu.offsetHeight - 4)) + 'px';
    menu.querySelector('button').focus();
  });
  a.setAttribute('aria-keyshortcuts', 'Control+Shift+ArrowLeft Control+Shift+ArrowRight Shift+F10');
  a.addEventListener('keydown', e => {
    if (!e.ctrlKey || !e.shiftKey || e.altKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const rtl = getComputedStyle(dials).direction === 'rtl';
    const previous = (e.key === 'ArrowLeft') !== rtl;
    const target = previous ? a.previousElementSibling : a.nextElementSibling;
    if (target?.dataset.key) moveDial(a, target);
  });
  a.addEventListener('dragstart', e => {
    dragged = a;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.clearData();
    e.dataTransfer.setData('text/plain', '');
    a.classList.add('dragging');
  });
  a.addEventListener('dragend', () => { dragged = null; a.classList.remove('dragging'); });
  a.addEventListener('dragover', e => {
    if (!dragged || dragged === a) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    a.classList.add('drop-here');
  });
  a.addEventListener('dragleave', () => a.classList.remove('drop-here'));
  a.addEventListener('drop', e => {
    e.preventDefault();
    a.classList.remove('drop-here');
    if (dragged && dragged !== a) moveDial(dragged, a);
  });
  return a;
}
const dialMotion = new Set();
function moveDial(from, to) {
  const tiles = [...dials.querySelectorAll('a')];
  const before = tiles.map(tile => tile.getBoundingClientRect());
  dials.insertBefore(from, tiles.indexOf(from) < tiles.indexOf(to) ? to.nextSibling : to);
  dragged = null;
  from.classList.remove('dragging');
  from.focus({ preventScroll: true });
  if (!still) tiles.forEach((tile, i) => {
    const after = tile.getBoundingClientRect();
    const x = before[i].left - after.left, y = before[i].top - after.top;
    if (x || y) {
      const animation = tile.animate([{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }],
        { duration: 180, easing: 'ease-out' });
      dialMotion.add(animation);
      const clear = () => dialMotion.delete(animation);
      animation.finished.then(clear, clear);
    }
  });
  sendStart('order', [...dials.querySelectorAll('a')].map(a => a.dataset.key));
}
function drawDials(items) {
  const infos = items.slice(0, 12).map(dialInfo).filter(Boolean);
  const old = [...dials.querySelectorAll('a')];
  // Compare data before building DOM. Full titles matter, even past the visible clamp.
  if (dials.children.length && infos.length === old.length &&
      infos.every((info, i) => info.key === old[i].dataset.key && info.title === old[i].title)) return;
  const links = infos.map(tileFor);
  const focused = menu.contains(document.activeElement) && menuAnchor ? menuAnchor : document.activeElement;
  const focusedIndex = old.indexOf(focused);
  menu.hidePopover();
  dragged = null;
  dials.replaceChildren(...links);
  if (links.length < 12) dials.append(add);
  empty.hidden = !!links.length;
  // A live update can replace the focused anchor (or detach the Add button).
  // Restore the same URL when possible, otherwise the nearest remaining tile.
  // Never move focus away from the search field or another part of the page.
  if (focusedIndex >= 0) {
    const next = links.find(link => link.dataset.key === focused.dataset.key) ||
      links[Math.min(focusedIndex, links.length - 1)] || add;
    next.focus();
  } else if (focused === add) {
    (links.length < 12 ? add : links[links.length - 1]).focus();
  }
}
drawDials(Array.isArray(data.d) ? data.d : []);

const recent = document.getElementById('recent');
window.addEventListener('sultan-start-list', ({ detail }) => {
  if (detail.dials) drawDials(detail.dials);
  if (!detail.closed) return;
  const list = recent.querySelector('div');
  const focused = document.activeElement;
  const focusedIndex = [...list.children].indexOf(focused);
  list.replaceChildren();
  for (const entry of detail.closed) {
    const b = document.createElement('button');
    b.type = 'button';
    b.translate = false;
    b.title = entry.title;
    b.dataset.entryId = String(entry.id);
    b.innerHTML = '<span></span><small></small>';
    b.firstChild.textContent = entry.title;
    b.lastChild.textContent = entry.host;
    b.onclick = () => sendStart('reopen', entry.id);
    list.append(b);
  }
  recent.hidden = !list.childElementCount;
  // Background closes/reopens can replace the active button. Keep its stable
  // entry ID when it survives; otherwise keep navigation inside the section.
  if (focusedIndex >= 0) {
    const buttons = [...list.children];
    const next = buttons.find(button => button.dataset.entryId === focused.dataset.entryId) ||
      buttons[Math.min(focusedIndex, buttons.length - 1)] || searchField;
    next.focus();
  }
});

/* ---------------- watch later ---------------- */
const later = (Array.isArray(data.l) ? data.l : []).slice(0, 5);
const laterBox = document.getElementById('later');
for (const w of later) {
  let url;
  try { url = new URL(String(w.url)); } catch { continue; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
  const a = document.createElement('a');
  a.translate = false; // website titles are data, not interface strings
  a.href = url.href;
  bindBackgroundLink(a, w.url);
  const title = String(w.title || url.hostname).slice(0, 500);
  a.title = title;
  const name = document.createElement('span');
  name.textContent = title; // CSS clips visually; assistive technology retains the title
  name.dir = 'auto';
  const small = document.createElement('small');
  small.dir = 'ltr';
  small.textContent = url.hostname.replace(/^www\./, '');
  a.append(name, small);
  laterBox.append(a);
}
if (laterBox.children.length) {
  const head = document.createElement('h2');
  head.id = 'later-title';
  head.textContent = 'Watch later';
  laterBox.prepend(head);
  laterBox.hidden = false;
}

/* ---------------- search engine ---------------- */
// Send only submitted text. The shell selects the configured provider and
// validates its template, so the page fragment cannot redirect searches.
const form = document.querySelector('form');
const searchField = form.querySelector('input');
guardSearchForm(searchField);
function showProvider(name) {
  const provider = String(name || 'Google').slice(0, 100);
  const label = provider === 'Google' ? T('Search Google') : T('Search ') + provider;
  searchField.placeholder = label;
  searchField.setAttribute('aria-label', label);
}
showProvider(data.provider);
window.addEventListener('sultan-start-list', ({ detail }) => {
  if (detail.provider) showProvider(detail.provider);
});
form.addEventListener('submit', e => {
  e.preventDefault();
  const query = searchField.value.trim();
  if (query) sendStart('search', query);
});

/* ---------------- clock ---------------- */
const clock = document.getElementById('clock');
const date = document.getElementById('date');
let locale;
try { [locale] = Intl.DateTimeFormat.supportedLocalesOf([document.documentElement.lang]); } catch { /* OS default */ }
function tick() {
  const now = new Date();
  clock.textContent = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  date.textContent = now.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
}
let clockTimer = null;
function syncClock() {
  const visible = pageVisible() && data.c;
  if (!visible && clockTimer !== null) { clearTimeout(clockTimer); clockTimer = null; }
  if (visible && clockTimer === null) {
    tick();
    // Refresh on the next minute boundary, not six times for the same text.
    clockTimer = setTimeout(() => { clockTimer = null; syncClock(); }, 60000 - Date.now() % 60000);
  }
}

/* ---------------- living wallpapers ---------------- */
const canvas = document.getElementById('bg');
const ctx = canvas.getContext('2d');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
let still = false;
// Coalesce pointer events in one frame; no tail, interval, or idle loop.
let spotTarget = null, spotEvent = null, spotFrame = null;
function clearStartPointer() {
  if (spotFrame !== null) cancelAnimationFrame(spotFrame);
  spotFrame = null;
  spotEvent = null;
  if (spotTarget) {
    spotTarget.classList.remove('pointer-lit');
    spotTarget.style.removeProperty('--spot-x');
    spotTarget.style.removeProperty('--spot-y');
    spotTarget = null;
  }
}
function queueStartPointer(event) {
  if (still || !pageVisible() || event.pointerType !== 'mouse') return;
  const control = event.target.closest?.('form, #dials .tile');
  const target = control?.querySelector(control.matches('form') ? '.frame' : '.card');
  if (!target) { clearStartPointer(); return; }
  if (spotTarget !== target) { clearStartPointer(); spotTarget = target; }
  spotEvent = { x: event.clientX, y: event.clientY };
  if (spotFrame === null) spotFrame = requestAnimationFrame(drawStartPointer);
}
function drawStartPointer() {
  spotFrame = null;
  if (still || !pageVisible() || !spotTarget?.isConnected || !spotEvent) { clearStartPointer(); return; }
  const rect = spotTarget.getBoundingClientRect();
  const x = Math.max(0, Math.min(rect.width, spotEvent.x - rect.left));
  const y = Math.max(0, Math.min(rect.height, spotEvent.y - rect.top));
  spotTarget.style.setProperty('--spot-x', x + 'px');
  spotTarget.style.setProperty('--spot-y', y + 'px');
  spotTarget.classList.add('pointer-lit');
}
function updateMotion() {
  still = motionPreference.matches || data.motion === 'off' || data.motion === 'reduced';
  document.documentElement.classList.toggle('still', still);
  document.documentElement.dataset.motion = still ? 'off' : 'full';
  if (still) {
    delete document.documentElement.dataset.entryMotion;
    for (const animation of dialMotion) animation.cancel();
    dialMotion.clear();
  }
}
updateMotion();
// This opt-in belongs to the initial page only; live appearance updates cannot replay it.
if (!still) {
  const root = document.documentElement;
  const main = document.querySelector('main');
  root.dataset.entryMotion = '';
  main.addEventListener('animationend', e => {
    if (e.target.parentElement === main && e.animationName === 'page-arrive') delete root.dataset.entryMotion;
  });
}
motionPreference.addEventListener('change', () => { updateMotion(); syncWallpaper(); });
const css = (name) => cssCache[name] || (cssCache[name] = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#fa1e4e');
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
let w = 0;
let h = 0;
let state = {};

// Soft wallpapers don't need full sharpness: fewer pixels = far less work per frame
const SCALE = { grid: 1.5, rain: 1, particles: 1, aurora: 0.5, none: 1 };
let cache = null; // parts of the picture that never move, drawn once per resize

function resize() {
  const dpr = Math.min(SCALE[wallpaper], window.devicePixelRatio || 1);
  w = window.innerWidth; h = window.innerHeight;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  state = {};
  cache = null;
  if (wallpaper === 'particles') {
    state.dots = Array.from({ length: Math.round(Math.min(80, (w * h) / 20000)) }, () => ({
      x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, r: 1 + Math.random() * 1.6,
    }));
  }
  if (wallpaper === 'rain') {
    const cols = Math.ceil(w / 18);
    state.drops = Array.from({ length: cols }, () => ({ y: Math.random() * h, v: 1.2 + Math.random() * 2.8, len: 40 + Math.random() * 140 }));
  }
}

// The selected wallpaper stays selected in Light; use a pale ground rather than
// hiding the picture or painting a dark canvas over the light page.
const lightGround = () => document.documentElement.dataset.look?.endsWith('light');
const ground = dark => lightGround() ? '#edf1f8' : dark;
const PAINT = {
  // Synthwave-style perspective grid with a horizon glow
  grid(time) {
    if (!w || !h || !canvas.width || !canvas.height) return; // tab not laid out yet
    const c1 = css('--accent');
    const horizon = h * 0.56;
    if (!cache) { // still parts: drawn once per resize into an off-screen canvas
      cache = document.createElement('canvas');
      cache.width = canvas.width; cache.height = canvas.height;
      const g = cache.getContext('2d');
      g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      const sky = g.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, ground('#07060a')); sky.addColorStop(1, rgba(c1, 0.22));
      g.fillStyle = sky; g.fillRect(0, 0, w, horizon);
      g.fillStyle = ground('#060508'); g.fillRect(0, horizon, w, h - horizon);
      const sun = g.createRadialGradient(w / 2, horizon, 0, w / 2, horizon, w * 0.32);
      sun.addColorStop(0, rgba(c1, 0.45)); sun.addColorStop(1, rgba(c1, 0));
      g.fillStyle = sun; g.fillRect(0, 0, w, h);
      g.strokeStyle = rgba(c1, 0.55); g.lineWidth = 1;
      for (let i = -20; i <= 20; i++) { // lines converging on the horizon
        g.globalAlpha = 0.7 - Math.abs(i) * 0.025;
        g.beginPath(); g.moveTo(w / 2 + i * 6, horizon); g.lineTo(w / 2 + i * (w / 14), h); g.stroke();
      }
      g.globalAlpha = 1;
      g.fillStyle = rgba(c1, 0.8); g.fillRect(0, horizon - 1, w, 2);
    }
    if (!state.drawnSky) { ctx.drawImage(cache, 0, 0, w, h); state.drawnSky = true; } // sky never changes
    // only the ground (where the lines move) is redrawn each frame
    const sy = cache.height / h;
    const top = Math.floor(horizon + 1);
    ctx.drawImage(cache, 0, top * sy, cache.width, (h - top) * sy, 0, top, w, h - top);
    ctx.strokeStyle = rgba(c1, 0.55); ctx.lineWidth = 1;
    const shift = ((time / 1000) * 0.35) % 1;
    for (let i = 0; i < 18; i++) { // the only moving part: lines rushing towards you
      const p = (i + shift) / 18;
      const y = horizon + (h - horizon) * p * p;
      ctx.globalAlpha = Math.min(1, p * 1.6);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },
  particles() {
    const c1 = css('--accent');
    const c2 = css('--accent-2');
    ctx.fillStyle = ground('#07060a'); ctx.fillRect(0, 0, w, h);
    if (!state.particleGlow) {
      // The gradient doesn't move; reuse it until a resize or accent change.
      const glow = ctx.createRadialGradient(w * 0.15, h, 0, w * 0.15, h, w * 0.7);
      glow.addColorStop(0, rgba(c1, 0.18)); glow.addColorStop(1, rgba(c1, 0));
      state.particleGlow = glow;
    }
    ctx.fillStyle = state.particleGlow; ctx.fillRect(0, 0, w, h);
    const dots = state.dots || [];
    ctx.lineWidth = 1;
    for (let i = 0; i < dots.length; i++) {
      const a = dots[i];
      if (!still) { a.x += a.vx * 2; a.y += a.vy * 2; if (a.x < 0 || a.x > w) a.vx *= -1; if (a.y < 0 || a.y > h) a.vy *= -1; } // x2: same speed at 30 fps
      for (let j = i + 1; j < dots.length; j++) {
        const b = dots[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        // Reject distant pairs without a square root; keep the original
        // distance/opacity calculation for every visible connecting line.
        if (dx * dx + dy * dy >= 130 * 130) continue;
        const dist = Math.hypot(dx, dy);
        if (dist < 130) { ctx.strokeStyle = rgba(c1, (1 - dist / 130) * 0.35); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      ctx.fillStyle = i % 2 ? c1 : c2; ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, 6.2832); ctx.fill();
    }
  },
  aurora(time) {
    const c1 = css('--accent');
    const c2 = css('--accent-2');
    ctx.fillStyle = ground('#06050a'); ctx.fillRect(0, 0, w, h);
    const s = time / 1000;
    const blobs = [
      [0.25 + Math.sin(s * 0.13) * 0.12, 0.75 + Math.cos(s * 0.11) * 0.08, 0.55, c1, 0.42],
      [0.75 + Math.cos(s * 0.09) * 0.12, 0.25 + Math.sin(s * 0.12) * 0.1, 0.5, c2, 0.32],
      [0.55 + Math.sin(s * 0.07) * 0.2, 0.55 + Math.sin(s * 0.1) * 0.1, 0.35, c1, 0.2],
    ];
    ctx.globalCompositeOperation = lightGround() ? 'source-over' : 'lighter';
    for (const [x, y, r, color, a] of blobs) {
      const cx = x * w, cy = y * h, radius = r * Math.max(w, h);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      g.addColorStop(0, rgba(color, a)); g.addColorStop(1, rgba(color, 0));
      // The gradient is transparent outside this circle, so don't submit
      // those pixels to the compositor. Leave a pixel of antialias margin.
      const x0 = Math.max(0, Math.floor(cx - radius - 1));
      const y0 = Math.max(0, Math.floor(cy - radius - 1));
      const x1 = Math.min(w, Math.ceil(cx + radius + 1));
      const y1 = Math.min(h, Math.ceil(cy + radius + 1));
      ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    ctx.globalCompositeOperation = 'source-over';
  },
  rain() {
    const c1 = css('--accent');
    if (!cache) { // one raindrop, drawn once and stretched for every column
      cache = document.createElement('canvas'); cache.width = 2; cache.height = 128;
      const g = cache.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0, rgba(c1, 0)); grad.addColorStop(1, rgba(c1, 0.55));
      g.fillStyle = grad; g.fillRect(0, 0, 2, 128);
    }
    ctx.fillStyle = lightGround() ? 'rgba(237,241,248,0.35)' : 'rgba(6,5,9,0.35)'; ctx.fillRect(0, 0, w, h); // trails
    (state.drops || []).forEach((d, i) => {
      if (!still) { d.y += d.v * 2; if (d.y - d.len > h) { d.y = -Math.random() * 200; d.v = 1.2 + Math.random() * 2.8; } } // x2: same speed at 30 fps
      ctx.drawImage(cache, i * 18 + 8, d.y - d.len, 1.5, d.len);
    });
  },
  none() { ctx.fillStyle = ground(document.documentElement.dataset.look?.startsWith('trace') ? '#000' : '#0b0a0f'); ctx.fillRect(0, 0, w, h); },
};

// 30 frames a second is smooth for a background and halves the work.
// Keep a single cancellable frame, and advance time only while painting.
const FRAME_MS = 1000 / 30;
let last = null;
let elapsed = 0;
let paused = false;
let hostVisible = true;
let pageActive = true;
let request = null;
let running = false;
let dirty = true;
let needsResize = true;
let firstPaint = true;

function pageDisplayed() {
  return pageActive && hostVisible && !document.hidden && window.innerWidth > 0 && window.innerHeight > 0;
}
function pageVisible() {
  return pageDisplayed() && !paused;
}
function canAnimate() {
  return pageVisible() && !still && wallpaper !== 'none'; // also while you type in the address bar
}
function stopWallpaper() {
  if (request !== null) cancelAnimationFrame(request);
  request = null;
  running = false;
  last = null;
}
// The visible canvas and the cached still parts can each hold a large bitmap.
function releaseWallpaper() {
  if (canvas.width || canvas.height) canvas.width = canvas.height = 0;
  if (cache) cache.width = cache.height = 0;
  cache = null;
  state = {};
  w = h = 0;
  dirty = needsResize = true;
}
function paintWallpaper(time) {
  try {
    PAINT[wallpaper](time);
    return true;
  } catch {
    cache = null;
    state.drawnSky = false;
    state.particleGlow = null;
    return false;
  }
}
function frame(now) {
  request = null;
  running = false;
  if (!canAnimate()) { stopWallpaper(); return; }
  if (now - last >= FRAME_MS - 2) {
    elapsed += now - last;
    last = now;
    dirty = !paintWallpaper(elapsed);
  }
  kick();
}
function kick() {
  if (running || !canAnimate()) return;
  if (last === null) last = performance.now();
  running = true;
  request = requestAnimationFrame(frame);
}
function syncWallpaper() {
  const visible = pageVisible();
  document.documentElement.toggleAttribute('data-start-visible', visible);
  document.documentElement.toggleAttribute('data-motion-hidden', !visible);
  if (!pageVisible() || still) clearStartPointer();
  syncClock();
  if (!canAnimate()) stopWallpaper();
  if (!pageDisplayed()) { releaseWallpaper(); return; }
  // Personal wallpaper already has a CSS fallback ground and a separate image.
  // Never allocate/paint a viewport-sized canvas behind that still picture.
  if (lastWallpaper === 'mine') {
    if (canvas.width || canvas.height || cache || w || h) releaseWallpaper();
    dirty = needsResize = firstPaint = false;
    return;
  }
  if (dirty) {
    if (needsResize && document.documentElement.dataset.pattern) {
      // No allocation is needed behind an inline CSS pattern.
      w = h = 0;
      canvas.width = canvas.height = 0;
      state = {};
      cache = null;
      needsResize = false;
    }
    if (needsResize) {
      resize();
      if (wallpaper === 'rain') { ctx.fillStyle = ground('#060509'); ctx.fillRect(0, 0, w, h); }
      needsResize = false;
    }
    // CSS patterns have no canvas. A photo keeps its still fallback ground.
    if (document.documentElement.dataset.pattern) {
      dirty = false;
    } else {
      dirty = !paintWallpaper(still || firstPaint ? 0 : elapsed);
    }
    firstPaint = false;
  }
  kick();
}
window.addEventListener('sultan-appearance', ({ detail }) => {
  if (!isRecord(detail)) return;
  data.motion = detail.motion;
  updateMotion();
  if (typeof detail.c === 'boolean') { data.c = detail.c; document.body.classList.toggle('no-clock', !detail.c); }
  const recolor = applyAccent(detail.a);
  // A personal picture is supplied only at page load by the existing local preload.
  const previousWallpaper = lastWallpaper;
  if (detail.w !== 'mine' || data.w === 'mine') lastWallpaper = detail.w;
  const previousLook = document.documentElement.dataset.look;
  const next = applyLook({ ...detail, w: lastWallpaper });
  const lookChanged = previousLook !== document.documentElement.dataset.look;
  document.body.classList.toggle('my-wallpaper', lastWallpaper === 'mine');
  if (next !== wallpaper || lookChanged || previousWallpaper !== lastWallpaper) {
    if (next !== wallpaper) elapsed = 0;
    wallpaper = next;
    dirty = needsResize = true;
  } else if (recolor && wallpaper !== 'none') {
    // Repaint even when motion is off. Keep existing particle positions.
    cache = null;
    state.drawnSky = false;
    state.particleGlow = null;
    dirty = true;
  }
  syncWallpaper();
});
// The shell reports window focus; page visibility covers switches to other tabs.
window.addEventListener('sultan-window-focus', (e) => {
  paused = !e.detail;
  if (paused || !hostVisible) window.SultanGlow?.calm(); else window.SultanGlow?.wake();
  syncWallpaper();
});
// A host can also explicitly report a covered/hidden webview (for example
// the boss cover), independently of the OS window focus.
window.addEventListener('sultan-start-visibility', e => {
  if (typeof e.detail !== 'boolean') return;
  hostVisible = e.detail;
  if (hostVisible && !paused) window.SultanGlow?.wake(); else window.SultanGlow?.calm();
  syncWallpaper();
});
window.addEventListener('resize', () => { dirty = needsResize = true; syncWallpaper(); });
document.addEventListener('visibilitychange', syncWallpaper);
document.addEventListener('pointermove', queueStartPointer, { passive: true });
document.addEventListener('pointerout', e => {
  const from = e.target.closest?.('form, #dials .tile');
  const to = e.relatedTarget?.closest?.('form, #dials .tile');
  if (from && from !== to) clearStartPointer();
}, { passive: true });
document.addEventListener('pointercancel', clearStartPointer);
window.addEventListener('blur', clearStartPointer);
window.addEventListener('pagehide', () => { pageActive = false; syncWallpaper(); });
window.addEventListener('pageshow', () => { pageActive = true; syncWallpaper(); });
syncWallpaper();

/* GX search effect: the bar under the search field shows while there is text in it */
(() => {
  const form = document.querySelector('form');
  const input = form && form.querySelector('input');
  if (!input) return;
  const sync = () => form.classList.toggle('typing', input.value.length > 0);
  input.addEventListener('input', sync);
  sync();
})();
