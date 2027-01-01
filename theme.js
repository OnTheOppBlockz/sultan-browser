// Shared colour themes (used by the browser window and the lock screen).
// Each theme is one strong accent colour, like a gaming-browser theme, plus a second shade for gradients.
(function () {
  const ACCENTS = [
    { name: 'Crimson', color: '#fa1e4e', color2: '#ff5a36' },
    { name: 'Magenta', color: '#ff2d95', color2: '#c13cff' },
    { name: 'Violet',  color: '#9d4dff', color2: '#5b5bff' },
    { name: 'Azure',   color: '#2f8cff', color2: '#22c7ff' },
    { name: 'Cyan',    color: '#12d6ef', color2: '#3ef0c0' },
    { name: 'Toxic',   color: '#39ff6a', color2: '#b6ff2e' },
    { name: 'Amber',   color: '#ff9a1f', color2: '#ffcf3a' },
    { name: 'Ice',     color: '#bfe3ff', color2: '#8fb8ff' },
  ];
  const PLAIN = { name: 'Plain', color: '#7a9cff', color2: '#7a9cff', on: '#0b1020' };

  // The custom accent comes from the colour picker. The second shade is the same colour
  // turned a little round the colour wheel; text on it is black or white, whichever reads better.
  const HEX = /^#[0-9a-f]{6}$/i;
  function shade(hex) {
    let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    let h = 0, sat = 0;
    if (d) {
      sat = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    h = (h + 22 + 360) % 360;
    const c = (1 - Math.abs(2 * l - 1)) * sat, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    const [r2, g2, b2] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return '#' + [r2, g2, b2].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
  }
  function luminance(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function textOn(hex) {
    // Use the higher contrast of black and white, even at mid-tone colours.
    return luminance(hex) > .179 ? '#000000' : '#ffffff';
  }
  function accentText(hex) {
    // Lift dark accents for small text on raised panels without changing the theme.
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    let color = hex;
    for (let step = 1; step <= 10 && luminance(color) < .36; step++) {
      color = '#' + rgb.map(c => Math.round(c + (255 - c) * step / 10).toString(16).padStart(2, '0')).join('');
    }
    return color;
  }

  function customColor() { try { const v = localStorage.getItem('sultan-theme-custom'); return HEX.test(v || '') ? v.toLowerCase() : '#ff3cac'; } catch { return '#ff3cac'; } }
  const CUSTOM = { name: 'Custom', custom: true, color: '', color2: '', on: '' };
  function fillCustom(hex) { CUSTOM.color = hex; CUSTOM.color2 = shade(hex); CUSTOM.on = textOn(hex); }
  fillCustom(customColor());
  // Index 8 is persisted by older versions. Append new presets after it.
  const CUSTOM_INDEX = ACCENTS.length;
  ACCENTS.push(CUSTOM,
    { name: 'Coral', color: '#ff806b', color2: '#ffb686' },
    { name: 'Jade', color: '#22c997', color2: '#95ebbe' },
    { name: 'Iris', color: '#938cff', color2: '#cda3ff' },
    { name: 'Honey', color: '#ffd45c', color2: '#ffae4f' },
    { name: 'Trace', color: '#8b5cf6', color2: '#c4b5fd' });
  const TRACE_INDEX = ACCENTS.length - 1;
  for (const accent of ACCENTS) accent.on = textOn(accent.color);
  function setCustom(hex) {
    if (typeof hex !== 'string' || !HEX.test(hex)) return false;
    try { localStorage.setItem('sultan-theme-custom', hex.toLowerCase()); } catch { /* ignore */ }
    fillCustom(hex.toLowerCase());
    return true;
  }

  const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');

  function apply(accent, root) {
    const el = (root || document.documentElement).style;
    el.setProperty('--accent', accent.color);
    el.setProperty('--accent-2', accent.color2);
    el.setProperty('--accent-text', accentText(accent.color));
    el.setProperty('--accent-rgb', hexToRgb(accent.color));
    el.setProperty('--on-accent', accent.on);
    el.setProperty('--accent-glow', accent === PLAIN ? 'transparent' : 'rgba(' + hexToRgb(accent.color) + ',.45)');
  }
  function clamp(i) {
    // A corrupted localStorage value must not index ACCENTS with NaN or a fraction.
    const index = typeof i === 'number' || typeof i === 'string' ? Number(i) : 0;
    if (!Number.isSafeInteger(index)) return 0;
    return (index % ACCENTS.length + ACCENTS.length) % ACCENTS.length;
  }
  function saved() { try { return clamp(localStorage.getItem('sultan-theme') ?? TRACE_INDEX); } catch { return TRACE_INDEX; } }
  function save(i) { try { localStorage.setItem('sultan-theme', String(clamp(i))); } catch { /* ignore */ } }

  // Once: everyone gets the Trace look. The earlier colours stay in Settings, and people who chose Light keep it.
  function moveToTrace() {
    try {
      if (localStorage.getItem('sultan-trace')) return;
      localStorage.setItem('sultan-trace', 'new');
      if (['light', 'white'].includes(localStorage.getItem('sultan-shellTheme'))) return;
      localStorage.removeItem('sultan-shellTheme');
      save(TRACE_INDEX);
    } catch { /* the defaults are Trace anyway */ }
  }

  function traceLook() {
    try {
      const look = localStorage.getItem('sultan-shellTheme');
      return look === 'auto' ? !matchMedia('(prefers-color-scheme: light)').matches : !['dark', 'light'].includes(look);
    } catch { return true; }
  }

  function appearance(settings) {
    const root = document.documentElement;
    root.dataset.corners = ['soft', 'round'].includes(settings.cornerStyle) ? settings.cornerStyle : 'sharp';
    root.dataset.density = ['compact', 'roomy'].includes(settings.uiDensity) ? settings.uiDensity : 'normal';
    root.dataset.sidebar = settings.sidebarPosition === 'right' ? 'right' : 'left';
    root.dataset.motion = ['reduced', 'off'].includes(settings.animations) ? settings.animations : 'full';
  }

  window.SultanTheme = { appearance, ACCENTS, PLAIN, apply, saved, save, clamp, setCustom, CUSTOM_INDEX, traceLook };
  // The shared motion stylesheet stops clocks even when the OS merely hides the window.
  const syncMotionVisibility = () => document.documentElement.toggleAttribute('data-motion-hidden', document.hidden);
  document.addEventListener('visibilitychange', syncMotionVisibility);
  syncMotionVisibility();
  moveToTrace();
  apply(ACCENTS[saved()]);
})();
