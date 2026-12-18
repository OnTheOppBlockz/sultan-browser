// Shared colour themes (used by the browser window and the lock screen).
// Each theme is one strong accent colour, like a gaming-browser theme, plus a second shade for gradients.
(function () {
  const ACCENTS = [
    { name: 'Crimson', color: '#fa1e4e', color2: '#ff5a36', on: '#ffffff' },
    { name: 'Magenta', color: '#ff2d95', color2: '#c13cff', on: '#ffffff' },
    { name: 'Violet',  color: '#9d4dff', color2: '#5b5bff', on: '#ffffff' },
    { name: 'Azure',   color: '#2f8cff', color2: '#22c7ff', on: '#ffffff' },
    { name: 'Cyan',    color: '#12d6ef', color2: '#3ef0c0', on: '#041418' },
    { name: 'Toxic',   color: '#39ff6a', color2: '#b6ff2e', on: '#04140a' },
    { name: 'Amber',   color: '#ff9a1f', color2: '#ffcf3a', on: '#1a0f02' },
    { name: 'Ice',     color: '#bfe3ff', color2: '#8fb8ff', on: '#0a1220' },
  ];
  const PLAIN = { name: 'Plain', color: '#7a9cff', color2: '#7a9cff', on: '#0b1020' };

  const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');

  function apply(accent, root) {
    const el = (root || document.documentElement).style;
    el.setProperty('--accent', accent.color);
    el.setProperty('--accent-2', accent.color2);
    el.setProperty('--accent-rgb', hexToRgb(accent.color));
    el.setProperty('--on-accent', accent.on);
    el.setProperty('--accent-glow', accent === PLAIN ? 'transparent' : 'rgba(' + hexToRgb(accent.color) + ',.45)');
  }
  const clamp = (i) => ((Number(i) || 0) % ACCENTS.length + ACCENTS.length) % ACCENTS.length;
  function saved() { try { return clamp(localStorage.getItem('sultan-theme')); } catch { return 0; } }
  function save(i) { try { localStorage.setItem('sultan-theme', String(clamp(i))); } catch { /* ignore */ } }

  window.SultanTheme = { ACCENTS, PLAIN, apply, saved, save, clamp };
  apply(ACCENTS[saved()]);
})();
