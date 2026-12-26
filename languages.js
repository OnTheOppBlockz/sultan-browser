// Which language Sultan speaks, its dictionaries, and menus in that language.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const i18n = require('./i18n-core.js');
const ownPage = require('./own-page');

module.exports = (ctx) => {
// Which of Chrome's 55 languages Sultan shows: your choice in Settings, or (auto) the one Windows uses
function uiLang() {
  if (ctx.settings.language && ctx.settings.language !== 'auto' && i18n.CODES.includes(ctx.settings.language)) return ctx.settings.language;
  let sys = '';
  try { sys = (app.getPreferredSystemLanguages && app.getPreferredSystemLanguages()[0]) || app.getLocale(); } catch { /* before ready */ }
  return i18n.bestLanguage(sys || 'en-US');
}
const dictFiles = new Map();
function dictFor(lang) {
  if (lang === 'en-US') return {};
  if (!dictFiles.has(lang)) {
    let d = {};
    try { d = JSON.parse(fs.readFileSync(path.join(__dirname, 'i18n', lang + '.json'), 'utf8')); } catch { /* not translated: English */ }
    dictFiles.set(lang, d);
  }
  return dictFiles.get(lang);
}
let T = (s) => s;
let tLang = 'en-US';
function refreshTranslator() {
  tLang = uiLang();
  T = i18n.makeTranslator(dictFor(tLang));
}
// Sultan's own pages ask for their texts (the browser window and lock screen, and the Sultan start/error pages)
ipcMain.on('sultan:i18n', (e) => {
  const fromOwn = (ctx.mainWin && e.sender === ctx.mainWin.webContents) || (ctx.lockWin && e.sender === ctx.lockWin.webContents) || !!ownPage(e.sender.getURL());
  e.returnValue = fromOwn ? { lang: tLang, dict: dictFor(tLang), rtl: i18n.RTL.includes(tLang) } : null;
});
ipcMain.handle('i18n:languages', (e) => (ctx.fromUI(e) ? { languages: i18n.LANGUAGES, current: tLang, system: i18n.bestLanguage((() => { try { return app.getLocale(); } catch { return 'en-US'; } })()) } : null));
// Native menus: every label in your language (Electron's built-in edit commands get labels too)
const ROLE_LABELS = { undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select all' };
function trMenu(items) {
  return items.map((it) => {
    if (!it || it.type === 'separator') return it;
    const out = { ...it };
    if (out.role && !out.label && ROLE_LABELS[out.role]) out.label = ROLE_LABELS[out.role];
    if (out.label) out.label = T(out.label);
    if (Array.isArray(out.submenu)) out.submenu = trMenu(out.submenu);
    return out;
  });
}
const buildMenu = (items) => Menu.buildFromTemplate(trMenu(items));

return { refreshTranslator, buildMenu, get T() { return T; }, get tLang() { return tLang; } };
};
