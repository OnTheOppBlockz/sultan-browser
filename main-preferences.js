// Domain functions. The composition root supplies live references to shared state.
module.exports = function createPreferences(deps) {

function loadSettings() {
  try {
    const saved = JSON.parse(deps.fs.readFileSync(deps.userFile('settings.json'), 'utf8')) || {};
    deps.settings = { ...deps.DEFAULT_SETTINGS, ...saved };
    if (!deps.toolbar.valid(deps.settings.toolbarButtons)) deps.settings.toolbarButtons = deps.toolbar.ids;
    // The face scan was removed: forget any AWS keys an earlier version stored, and rewrite the file without them
    const old = ['awsAccessKey', 'awsSecretKey', 'awsRegion'].filter((k) => k in deps.settings);
    if (old.length) { for (const k of old) delete deps.settings[k]; saveSettings(); }
    // English is the default since 2.4.1: installs that were only following Windows switch to English once
    if (!saved.langV) { if (!saved.language || saved.language === 'auto') deps.settings.language = 'en-US'; deps.settings.langV = 1; saveSettings(); }
  } catch {
    deps.settings = { ...deps.DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try { deps.writeFileSafe(deps.userFile('settings.json'), JSON.stringify(deps.settings)); } catch { /* ignore */ }
}

function titleNow() {
  if (deps.bossActive) return 'Q3 Budget Review - Documents';
  if (deps.mode === 'decoy') return 'Browser';
  return deps.settings.disguise ? 'Documents' : 'Sultan';
}

function iconNow() {
  return deps.icon(deps.bossActive || deps.mode === 'decoy' || deps.settings.disguise ? 'disguise.png' : 'sultan.png');
}

function applyIdentity(win) {
  if (!win || win.isDestroyed()) return;
  win.setTitle(titleNow());
  win.setIcon(iconNow());
}

function applySettings() {
  deps.applyNetworkLimit();
  for (const wc of deps.webContents.getAllWebContents()) deps.applyPageFilter(wc);
  // Websites that have a dark design show it (the setting sites read as "prefers dark")
  try { deps.nativeTheme.themeSource = deps.settings.darkSites ? 'dark' : 'system'; } catch { /* ignore */ }
  for (const win of [deps.mainWin, deps.lockWin]) {
    if (win && !win.isDestroyed()) {
      win.setContentProtection(!!deps.settings.captureProtection);
      applyIdentity(win);
    }
  }
  if (deps.mainWin && !deps.mainWin.isDestroyed()) deps.mainWin.webContents.send('settings', deps.settings);
}

function registerGlobalKeys() {
  deps.globalShortcut.unregisterAll();
  const panic = deps.validKey(deps.settings.panicKey) ? deps.settings.panicKey : deps.LOCK_KEY;
  const boss = deps.validKey(deps.settings.bossKey) ? deps.settings.bossKey : deps.BOSS_KEY;
  let okPanic = false; let okBoss = false;
  try { okPanic = deps.globalShortcut.register(panic, () => deps.lockNow({ panic: true })); } catch { /* bad key */ } // panic: wipe and lock (and forget open tabs)
  try { okBoss = deps.globalShortcut.register(boss, () => deps.toggleBoss()); } catch { /* bad key */ }             // boss key: decoy page + mute
  return { okPanic, okBoss };
}

function setupUpdater() {
  if (process.env.SULTAN_FAKE_UPDATE) { deps.updateReady = process.env.SULTAN_FAKE_UPDATE; return; } // tests only
  if (!deps.app.isPackaged || deps.updater) return;
  try { deps.updater = require('electron-updater').autoUpdater; } catch { return; }
  deps.updater.autoDownload = true;
  deps.updater.autoInstallOnAppQuit = true;
  deps.updater.allowDowngrade = false;
  deps.updater.logger = null;
  deps.updater.on('update-downloaded', (info) => { deps.updateReady = info && info.version; tellUpdateReady(); });
  deps.updater.on('error', () => { /* offline or GitHub unreachable: try again later */ });
  const check = () => { if (deps.settings.autoUpdate) deps.updater.checkForUpdates().catch(() => {}); };
  setTimeout(check, 15000);
  setInterval(check, 4 * 3600 * 1000);
}

// The notice only shows in the real browser: the decoy never mentions Sultan
function tellUpdateReady() {
  if (deps.updateReady && deps.mode === 'real' && deps.vaultKey && deps.mainWin && !deps.mainWin.isDestroyed()) deps.mainWin.webContents.send('update-ready', deps.updateReady);
}

function remindIfEngineOld() {
  const age = deps.engineAgeDays(process.versions.chrome);
  if (age <= deps.ENGINE_OLD_DAYS || deps.mode !== 'real') return;
  if (Date.now() - (Number(deps.settings.engineReminded) || 0) < 14 * 86400000) return;
  deps.settings.engineReminded = Date.now();
  saveSettings();
  const months = Math.round(age / 30);
  setTimeout(() => deps.notify('Sultan\u2019s engine is about ' + months + ' months old. It needs a Sultan update with a newer engine for the latest security fixes: see Settings > About.'), 4000);
}

// Which of Chrome's 55 languages Sultan shows: your choice in Settings, or (auto) the one Windows uses
function uiLang() {
  if (deps.settings.language && deps.settings.language !== 'auto' && deps.i18n.CODES.includes(deps.settings.language)) return deps.settings.language;
  let sys = '';
  try { sys = (deps.app.getPreferredSystemLanguages && deps.app.getPreferredSystemLanguages()[0]) || deps.app.getLocale(); } catch { /* before ready */ }
  return deps.i18n.bestLanguage(sys || 'en-US');
}

function dictFor(lang) {
  if (lang === 'en-US') return {};
  if (!deps.dictFiles.has(lang)) {
    let d = {};
    try { d = JSON.parse(deps.fs.readFileSync(deps.path.join(__dirname, 'i18n', lang + '.json'), 'utf8')); } catch { /* not translated: English */ }
    deps.dictFiles.set(lang, d);
  }
  return deps.dictFiles.get(lang);
}

function refreshTranslator() {
  deps.tLang = uiLang();
  deps.T = deps.i18n.makeTranslator(dictFor(deps.tLang));
}

function trMenu(items) {
  return items.map((it) => {
    if (!it || it.type === 'separator') return it;
    const out = { ...it };
    if (out.role && !out.label && deps.ROLE_LABELS[out.role]) out.label = deps.ROLE_LABELS[out.role];
    if (out.label) out.label = deps.T(out.label);
    if (Array.isArray(out.submenu)) out.submenu = trMenu(out.submenu);
    return out;
  });
}

// Languages to check: Sultan's language plus English (when a dictionary exists for them)
function spellLanguages(ses) {
  let avail = [];
  try { avail = ses.availableSpellCheckerLanguages || []; } catch { /* none */ }
  const want = [];
  const add = (code) => {
    const base = code.split('-')[0].toLowerCase();
    const hit = avail.find((a) => a.toLowerCase() === code.toLowerCase()) || avail.find((a) => a.toLowerCase().split('-')[0] === base);
    if (hit && !want.includes(hit)) want.push(hit);
  };
  add(deps.tLang);
  add('en-US');
  return want.slice(0, 3);
}

function applySpellcheck() {
  try {
    const ses = deps.session.fromPartition(deps.PARTITION);
    ses.setSpellCheckerEnabled(!!deps.settings.spellcheck);
    if (deps.settings.spellcheck && process.platform !== 'darwin') ses.setSpellCheckerLanguages(spellLanguages(ses));
  } catch { /* no dictionaries here */ }
}

return { loadSettings, saveSettings, titleNow, iconNow, applyIdentity, applySettings, registerGlobalKeys, setupUpdater, tellUpdateReady, remindIfEngineOld, uiLang, dictFor, refreshTranslator, trMenu, spellLanguages, applySpellcheck };
};
