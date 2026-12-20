// One ordered allowlist shared by settings validation and the toolbar editor.
const SultanToolbar = (() => {
  const ids = Object.freeze([
    'btn-back', 'btn-forward', 'btn-reload', 'btn-home', 'btn-translate',
    'mp-play', 'mp-title', 'btn-mute', 'btn-slower', 'btn-faster', 'btn-loop',
    'btn-pip', 'btn-savevideo', 'btn-theater', 'btn-snapshot', 'btn-quick',
  ]);
  function valid(value) {
    return Array.isArray(value) && value.length <= ids.length &&
      new Set(value).size === value.length && Array.from(value).every(id => ids.includes(id));
  }
  return { ids, valid };
})();
if (typeof module !== 'undefined') module.exports = SultanToolbar;
