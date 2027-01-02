// Keyboard routing lives here; live window state stays in main.js.
const { ipcMain } = require('electron');
module.exports = (ctx) => {
function hotkeyFor(input) {
  if (input.type !== 'keyDown') return null;
  let k = String(input.key).toLowerCase();
  // Keyboards with other letters or places (Russian, Greek, German brackets, French digits): the position of the key counts
  const code = input.code || '';
  if (/^Key[A-Z]$/.test(code) && !/^[a-z]$/.test(k)) k = code.slice(3).toLowerCase();
  else if (/^Digit\d$/.test(code) && input.control && !input.shift && !/^[\d=+-]$/.test(k)) k = code.slice(5);
  if (k === 'f5' && !input.alt) return input.control || input.shift ? 'hard-reload' : 'reload';
  if (k === 'f6' && !input.control && !input.alt) return 'focus-url';
  if (k === 'f3' && !input.control && !input.alt) return input.shift ? 'find-prev' : 'find-next';
  if (k === 'f11') return 'fullscreen';
  if (k === 'f12' || (k === 'i' && input.control && input.shift && !input.alt)) return 'devtools';
  if (input.control && !input.alt) {
    if (k === '=' || k === '+') return 'zoom-in';
    if (k === '-' || k === '_') return 'zoom-out';
    if (!input.shift) {
      if (k === 't') return 'new-tab';
      if (k === 'w' || k === 'f4') return 'close-tab';
      if (k === 's') return 'save-page';
      if (k === 'u') return 'view-source';
      if (k === 'g') return 'find-next';
      if (k === 'l') return 'focus-url';
      if (k === 'tab' || k === 'pagedown') return 'next-tab';
      if (k === 'pageup') return 'prev-tab';
      if (k === 'r') return 'reload';
      if (k === 'h') return 'history';
      if (k === 'f') return 'find';
      if (k === 'p') return 'print';
      if (k === 'd') return 'bookmark';
      if (k === 'k') return 'palette';
      if (k === 'j') return 'downloads';
      if (k === ' ' || k === 'space') return 'tab-search';
      if (k === '0') return 'zoom-reset';
      if (/^[1-9]$/.test(k)) return 'tab-' + k;
    } else {
      if (k === 'tab') return 'prev-tab';
      if (k === 's') return 'snapshot';
      if (k === 't') return 'reopen-tab';
      if (k === 'r') return 'hard-reload';
      if (k === 'g') return 'find-prev';
      if (k === 'delete') return 'fresh-start';
    }
  }
  if (input.alt && !input.control && !input.shift) {
    if (k === 't') return 'theater';
    if (k === 'o') return 'open-blocked';
    if (k === 'w') return 'watch-later';
    if (k === 'j') return 'skip-back';
    if (k === 'l') return 'skip-forward';
    if (k === 'k') return 'play-pause';
    if (k === 'home') return 'home';
    if (k === 'arrowleft') return 'back';
    if (k === 'arrowright') return 'forward';
  }
  return null;
}

function hotkeyHandler(event, input) {
  const name = hotkeyFor(input);
  if (name === 'fullscreen' && ctx.mainWin && !ctx.mainWin.isDestroyed()) {
    event.preventDefault();
    ctx.mainWin.setFullScreen(!ctx.mainWin.isFullScreen());
    return;
  }
  if (name && ctx.mainWin && !ctx.mainWin.isDestroyed()) {
    event.preventDefault();
    ctx.mainWin.webContents.send('hotkey', name);
  } else if (!name && ctx.extensions?.key(input)) event.preventDefault();
}

// Inside a page, the page comes first, as in every browser: Ctrl+K is "search" in many apps, Ctrl+S saves in web editors.
// guest-preload.js reports after the page has seen the key; Sultan acts if the page left it alone. Tabs, the address bar
// and reloading always stay yours. No answer (a PDF, a stuck page): Sultan acts too.
const ALWAYS_YOURS = /^(fullscreen|new-tab|close-tab|next-tab|prev-tab|tab-\d|reopen-tab|fresh-start|focus-url|reload|hard-reload)$/;
const keysAtPage = []; // { id, code, act, timer }
function pageKeyHandler(contents, event, input) {
  const name = hotkeyFor(input);
  if (!name || ALWAYS_YOURS.test(name)) return hotkeyHandler(event, input);
  const entry = { id: contents.id, code: input.code || input.key.toLowerCase() }; // keys typed by other programs have no position
  const settle = (used) => {
    const i = keysAtPage.indexOf(entry);
    if (i < 0) return;
    keysAtPage.splice(i, 1); clearTimeout(entry.timer);
    if (!used && ctx.mainWin && !ctx.mainWin.isDestroyed()) ctx.mainWin.webContents.send('hotkey', name);
  };
  entry.settle = settle; entry.timer = setTimeout(settle, 400);
  keysAtPage.push(entry);
}
ipcMain.on('page-key', (e, code, used) => { const entry = keysAtPage.find((x) => x.id === e.sender.id && x.code === code); if (entry) entry.settle(!!used); });

return { hotkeyHandler, pageKeyHandler };
};
