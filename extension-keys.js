// The keyboard shortcuts an extension brings along (manifest "commands"). Sultan's own keys come first, see main-hotkeys.js.
const NAMED = { ',': 'Comma', '.': 'Period', ' ': 'Space', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown', insert: 'Insert', delete: 'Delete', arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right' };
const VALID = /^(?:Ctrl|Alt)\+(?:Shift\+)?(?:[A-Z\d]|Comma|Period|Space|Home|End|PageUp|PageDown|Insert|Delete|Up|Down|Left|Right)$/;
// [[command, shortcut]], at most four with a shortcut, as in Chrome
function shortcuts(manifest) {
  let n = 0;
  const all = manifest.commands && typeof manifest.commands === 'object' ? Object.entries(manifest.commands).slice(0, 50) : [];
  return all.map(([name, c]) => {
    const keys = c && c.suggested_key, wish = String((typeof keys === 'string' ? keys : keys && (keys.windows || keys.default)) || '').replace(/\s/g, '').replace(/^Shift\+(Ctrl|Alt)\+/, '$1+Shift+');
    return [name, VALID.test(wish) && ++n <= 4 ? wish : ''];
  });
}
// What was pressed, written the same way; '' for anything no extension may have
function pressed(input) {
  if (input.type !== 'keyDown' || input.isAutoRepeat || input.meta || !input.control === !input.alt) return ''; // Ctrl+Alt is AltGr
  const code = input.code || '', key = String(input.key).toLowerCase();
  const name = /^(?:Key|Digit)(.)$/.exec(code)?.[1] || NAMED[key] || (/^[a-z\d]$/.test(key) ? key.toUpperCase() : '');
  return name && (input.control ? 'Ctrl+' : 'Alt+') + (input.shift ? 'Shift+' : '') + name;
}
module.exports = { shortcuts, pressed };
