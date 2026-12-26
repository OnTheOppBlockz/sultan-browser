const {
  app, BrowserWindow, Menu, ipcMain, session, globalShortcut, nativeImage, webContents, dialog, shell, protocol, nativeTheme,
  clipboard, screen, powerMonitor, net,
} = require('electron');
// Widevine (Netflix, Disney+, Prime Video...): only in the castLabs build of Electron that Sultan ships with
const { components } = require('electron');
const path = require('path');
const ownPage = require('./own-page');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const i18n = require('./i18n-core.js');
const replaceFile = require('./replace-file');
const keyFile = require('./key-file');

// A released Sultan takes no orders from whoever starts it (a changed shortcut, another program): no debugger, no
// records of your connections, no switched-off protection, and none of the settings that only the tests use. The Node
// side of this is in package.json (electronFuses). 99.0.0 is the build the tests look into; it is never published.
if (app.isPackaged && app.getVersion() !== '99.0.0') {
  for (const name of Object.keys(process.env)) if (/^SULTAN_/i.test(name)) delete process.env[name];
  for (const name of ['remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address', 'remote-allow-origins', 'auto-open-devtools-for-tabs',
    'log-net-log', 'net-log-capture-mode', 'ssl-key-log-file', 'enable-logging', 'log-file', 'load-extension', 'disable-web-security', 'disable-site-isolation-trials',
    'ignore-certificate-errors', 'ignore-certificate-errors-spki-list', 'allow-running-insecure-content', 'host-rules', 'host-resolver-rules',
    'unsafely-treat-insecure-origin-as-secure', 'js-flags', 'renderer-cmd-prefix', 'utility-cmd-prefix']) app.commandLine.removeSwitch(name);
}

let ElectronBlocker = null;
let tld = null;
try { tld = require('tldts-experimental'); } catch { /* falls back to a simple check */ }
try { ({ ElectronBlocker } = require('@ghostery/adblocker-electron')); } catch {
  try { ({ ElectronBlocker } = require('@cliqz/adblocker-electron')); } catch { /* run npm install */ }
}

// A partition name WITHOUT the "persist:" prefix lives in memory only:
// no cookies, history, cache or logins are ever written to disk.
let PARTITION = 'sultan-private'; // with extensions on it is a folder that is emptied at every lock and start (extensions.js)
const LOCK_KEY = 'CommandOrControl+Shift+X';
const BOSS_KEY = 'CommandOrControl+Shift+B';

const filterLists = require('./filter-lists');
const listWork = require('./list-work');

const RISKY_EXT = new Set([
  '.exe', '.msi', '.scr', '.bat', '.cmd', '.com', '.pif', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh',
  '.ps1', '.jar', '.apk', '.dll', '.hta', '.lnk', '.reg', '.cpl', '.msp', '.appx', '.msix', '.appxbundle', '.msixbundle', '.appinstaller', '.application',
  '.iso', '.img', '.vhd', '.vhdx', '.msc', '.chm', '.url', '.scf', '.wsc', '.sct', '.xll', '.diagcab', // disc images and Windows files that can start programs
]);

const toolbar = require('./toolbar');
const { KDF_N, MIN_PASSWORD, stretchAhead, makeRecord, matches, deriveVaultKey, wrapKey, unwrapKey, passwordRecord, base32Encode, normalizeRecoveryKey, recoveryKek, newRecovery, sealBackup, openBackup } = require('./password');
const DEFAULT_SETTINGS = {
  toolbarButtons: toolbar.ids,
  blurOnFocusLoss: true,
  captureProtection: true,
  volumeCap: 60,
  disguise: false,
  adblock: true,
  downloadGuard: true,
  downloadFolder: '',     // '' = Windows' own Downloads folder; only set through the folder window
  downloadAsk: false,
  virusCheck: true,       // Microsoft Defender checks finished downloads
  blockThirdPartyCookies: true,
  saveLogins: true,
  startPage: 'google',
  searchEngine: 'google', // built-in provider or a validated custom HTTPS template
  googleIdentity: 'chrome', // how Sultan presents itself on Google's sign-in pages: 'chrome' or 'firefox'
  netLimit: 0,            // Mbit/s, 0 = off
  ramLimitMB: 0,          // 0 = off; otherwise idle tabs sleep when Sultan uses more than this
  cpuLimit: 0,            // % of the processor; 0 = off; otherwise the busiest background tab sleeps when Sultan keeps using more
  panelWidth: 420,        // width of a sidebar site's panel (drag its edge)
  panelPinned: false,     // the panel sits beside the page instead of over it
  autoSleepMinutes: 0,    // 0 = off
  wipeOnFailures: true,   // erase everything after 5 wrong passwords or recovery keys
  redirectGuard: true,    // stop pages sending you to another site unless you clicked a link there
  lockOnSleep: true,      // lock when the PC sleeps or Windows locks
  wallpaper: 'grid',      // start page background
  uiSounds: false,
  startupSwords: true,    // two swords clash on the lock screen when Sultan starts
  bookmarksBar: false,
  cornerStyle: 'sharp',
  uiDensity: 'normal',
  sidebarPosition: 'left',
  settingsCategory: 'look',
  animations: 'full',    // full, reduced or off
  uiSoundVolume: 35,     // percent, separate from the video volume limit
  rememberVideo: true,    // remember video speed and volume per site
  pauseOnUnplug: true,    // pause when headphones disconnect
  restoreTabs: false,     // reopen your tabs after unlocking (saved encrypted)
  recoveryNagOff: false,  // stop reminding me to create a recovery key
  tourDone: false,        // the welcome guide has been shown once
  startClock: false,      // big clock on the Sultan page (Opera GX's speed dial has none)
  darkSites: false,       // ask websites for their dark design (Opera GX's "force dark pages")
  sidebarHide: [],        // sidebar buttons switched off in sidebar setup
  compactTabs: false,
  tabColumn: 220,         // width of that column (drag its edge)
  tabPosition: 'top',     // 'side': the tabs stand in a column beside the page
  tabPreviews: true,      // a small picture of the page when you hover over a tab (like Opera GX)
  keepSignedIn: true,     // stay signed in to sites: their sign-in cookies are kept in your encrypted vault between unlocks
  keepHistory: true,      // history is kept in your encrypted vault (off: it's forgotten at every lock)
  dnsProvider: 'cloudflare', // who turns site names into addresses: cloudflare or quad9 (encrypted), or system (this PC's setting)
  blockHarmful: true,     // scam sites, and ads for adult sites
  cnameUncloak: true,     // look through a site's own addresses that really point to a tracker (Brave's "CNAME uncloaking")
  widevine: true,         // protected streaming (Netflix, Disney+, Prime Video): Google's Widevine module is fetched and kept up to date
  pageFilter: 'none',     // "shaders" like GX's: a look laid over web pages (none, night, mono, vivid, retro)
  seenVersion: '',        // the last Sultan version whose "What's new" you saw
  dialPictures: true,     // speed dials show a picture of the site (taken while you're on it, kept in your encrypted vault)
  panicKey: LOCK_KEY,     // lock and wipe, from any app
  bossKey: BOSS_KEY,      // boss key, from any app
  clearClipboard: true,   // empty the clipboard when Sultan locks
  lockOnMinimize: false,  // lock when the window is minimised
  autoUpdate: true,       // installed Sultan checks GitHub for new versions and installs them on restart
  idleMinutes: 10,
  language: 'en-US',      // Sultan's own menus and texts: English unless you pick another of Chrome's 55 languages ('auto' follows Windows)
  langV: 1,               // 2.4.1 made English the default instead of the Windows language
  translateTo: '',        // pages are translated into this language ('' = the same as Sultan's)
  translateOffer: true,
  httpsOnly: true,        // http pages are opened over https (with a way out for sites that have none)
  fingerprintGuard: true, // canvas, WebGL and audio readouts are slightly randomised per site   // a translate button appears in the address bar on pages in another language
  spellcheck: true,       // red underlines and suggestions while you type (dictionaries come from Google, nothing you type is sent)
  extensions: false,      // Chrome extensions; needs a restart, because they only work in a session kept on disk
  autofill: true,         // fill in saved addresses and cards on forms (kept in your encrypted vault)
};
const BOOLEAN_SETTINGS = [
  'blurOnFocusLoss', 'captureProtection', 'disguise', 'adblock', 'downloadGuard', 'virusCheck', 'blockThirdPartyCookies', 'saveLogins', 'uiSounds', 'startupSwords', 'bookmarksBar', 'redirectGuard', 'lockOnSleep', 'wipeOnFailures', 'rememberVideo', 'clearClipboard', 'lockOnMinimize', 'pauseOnUnplug', 'restoreTabs', 'recoveryNagOff', 'autoUpdate', 'tourDone', 'startClock', 'darkSites', 'tabPreviews', 'compactTabs', 'widevine', 'cnameUncloak', 'panelPinned', 'keepSignedIn', 'keepHistory', 'dialPictures', 'translateOffer', 'spellcheck', 'autofill', 'httpsOnly', 'fingerprintGuard', 'extensions', 'blockHarmful',
];

const DECOY_FAVORITES = [
  { title: 'Wikipedia', url: 'https://www.wikipedia.org/' },
  { title: 'BBC News', url: 'https://www.bbc.com/news' },
  { title: 'Weather', url: 'https://weather.com/' },
];

let lockWin = null;
let mainWin = null;
let settings = { ...DEFAULT_SETTINGS };
let mode = 'real';            // 'real' or 'decoy' (duress password)
let bossActive = false;
let unlocked = null; // a new token every time Sultan opens, null while locked: tells work that waited whether it is still the same session
let exportSession = null; // Opaque identity only, never hold a vault key across a picker.
let vaultKey = null;          // only in memory, only while unlocked
let favorites = [];
let logins = [];              // saved logins: only ever stored encrypted, only in memory while unlocked
let syncData = null;          // sync between PCs: { folder, code, id, state }, kept in the vault; null = off
let watchLater = [];          // videos saved to watch later (encrypted with the vault)
let videoPrefs = {};          // remembered speed/volume per site (encrypted with the vault)
let tabSaveTimer = null;
const TAB_SAVE_MS = 30000;
const TABS_KEPT = 500; // restored tabs sleep until you open them, so many cost little
let openTabs = [];            // the tabs open right now (memory only), reported by the browser window
let lastTabs = [];            // tabs to reopen after unlocking (encrypted with the vault, only if you switch it on)
let siteCookies = [];         // sign-in cookies kept between unlocks (encrypted with the vault)
let keptHistory = [];         // history kept between unlocks (encrypted with the vault)
let siteStorage = {};         // sites' own storage (localStorage) kept for staying signed in, e.g. Discord (encrypted with the vault)
let myWallpaper = '';          // your own start-page picture (encrypted with the vault)
let workspaceList = [];        // your workspaces' names (encrypted with the vault)
let sidePanels = [];          // sites you keep in the sidebar, GX-style web panels (encrypted with the vault)
let pinnedTabs = [];          // pinned tabs (encrypted with the vault): reopened at every unlock
let privateVideos = [];       // videos kept encrypted in Sultan's own folder (the list itself is in the vault)
let autofillData = { addresses: [], cards: [] }; // addresses and cards for forms (encrypted with the vault)
let blocker = null;
let blocklist = new Set();
let blockerReady = Promise.resolve();
let opening = false;           // an unlock is in progress (stops a double Enter opening two windows)
const downloadActions = require('./download-actions');
const downloadLocations = downloadActions.locationController({
  load: () => (mode === 'real' ? { folder: settings.downloadFolder, ask: settings.downloadAsk } : { folder: '', ask: false }),
  // a choice only counts once it is on the disk
  save: (pref) => { const next = { ...settings, downloadFolder: pref.folder, downloadAsk: pref.ask }; writeFileSafe(userFile('settings.json'), JSON.stringify(next)); settings.downloadFolder = pref.folder; settings.downloadAsk = pref.ask; },
  standard: () => { try { return app.getPath('downloads'); } catch { return ''; } },
});
const downloads = new Map();   // this session's downloads (memory only)
let downloadSeq = 0;

const userFile = (name) => path.join(app.getPath('userData'), name);
const unfinished = require('./unfinished')(() => userFile('unfinished.json'));

// Write to a temporary file, then swap it in: a crash or power cut mid-save can't leave a half-written file
function writeFileSafe(file, data) {
  const tmp = file + '.tmp';
  // Flushed first: a power cut must never leave an empty password or settings file behind.
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  replaceFile(tmp, file);
}

// set by one module and used by others
let fpSecret = crypto.randomBytes(32);
let ownRules = [];
let dnsInUse = '';
let positionTimer = null;
let extensions = null;

// What the modules below share with this file. Always read through ctx, because much of it changes or is set up later.
const ctx = {
  get addWatchLater() { return addWatchLater; },
  get adultAd() { return adultAd; },
  get AF_ADDRESS() { return AF_ADDRESS; },
  get applyPageFilter() { return applyPageFilter; },
  get applyUserHides() { return applyUserHides; },
  get asks() { return asks; },
  get autofillData() { return autofillData; },
  get blockedCount() { return blockedCount; },
  get blockingPausedFor() { return blockingPausedFor; },
  get bossActive() { return bossActive; },
  get buildMenu() { return buildMenu; },
  get cameFrom() { return cameFrom; },
  get cleanAutofill() { return cleanAutofill; },
  get countBlocked() { return countBlocked; },
  get download() { return download; },
  get downloadFrom() { return downloadFrom; },
  get downloadLocations() { return downloadLocations; },
  get downloads() { return downloads; },
  get ElectronBlocker() { return ElectronBlocker; },
  get engine() { return engine; },
  get exportSession() { return exportSession; },
  get unlocked() { return unlocked; },
  get unfinished() { return unfinished; },
  get filterKeys() { return filterKeys; },
  get fpSecret() { return fpSecret; },
  get fromUI() { return fromUI; },
  get harmful() { return harmful; },
  get httpAllowed() { return httpAllowed; },
  get httpsUpgraded() { return httpsUpgraded; },
  get iconNow() { return iconNow; },
  get isBlockedHost() { return isBlockedHost; },
  get isPopupAd() { return isPopupAd; },
  get isSignInHost() { return isSignInHost; },
  get isThirdParty() { return isThirdParty; },
  get intrudes() { return intrudes; }, get judge() { return judge; }, get extraPolicy() { return extraPolicy; }, get sendQuiet() { return sendQuiet; },
  get isWebUrl() { return isWebUrl; },
  get keptPrograms() { return keptPrograms; },
  get localAddress() { return localAddress; },
  get loginsAllowed() { return loginsAllowed; },
  get mainWin() { return mainWin; },
  get matchUserAgent() { return matchUserAgent; },
  get mode() { return mode; },
  get noteForm() { return noteForm; },
  get notify() { return notify; },
  get pageKeyHandler() { return pageKeyHandler; },
  get permissionCheck() { return permissionCheck; },
  get permissionRequest() { return permissionRequest; },
  get pinnedTabs() { return pinnedTabs; },
  get readAuth() { return readAuth; },
  get recentGesture() { return recentGesture; },
  get refusedPrograms() { return refusedPrograms; },
  get RISKY_EXT() { return RISKY_EXT; },
  get sameSite() { return sameSite; },
  get saveSettings() { return saveSettings; },
  get saveVault() { return saveVault; },
  get sendBlocked() { return sendBlocked; },
  get sentForms() { return sentForms; },
  get settings() { return settings; }, get shellLook() { return shellLook; },
  get shownForms() { return shownForms; },
  get showPageMenu() { return showPageMenu; },
  get sidePanels() { return sidePanels; },
  get signInWins() { return signInWins; }, get isPage() { return isPage; },
  get siteKey() { return siteKey; },
  get siteKind() { return siteKind; },
  get siteOf() { return siteOf; },
  get stopPage() { return stopPage; },
  get storeSitePreferences() { return storeSitePreferences; },
  get strictAdPage() { return strictAdPage; },
  get strictBlocked() { return strictBlocked; },
  get T() { return T; },
  get tabOpeners() { return tabOpeners; },
  get trail() { return trail; },
  get takeFilters() { return takeFilters; },
  get throttleContents() { return throttleContents; },
  get tidyHistory() { return tidyHistory; },
  get tLang() { return tLang; },
  get TRACKING_PARAMS() { return TRACKING_PARAMS; },
  get skipsTo() { return skipsTo; },
  get translateTarget() { return translateTarget; },
  get userFile() { return userFile; },
  get vaultBroken() { return vaultBroken; },
  get vaultKey() { return vaultKey; },
  get videoPrefs() { return videoPrefs; },
  get watchMedia() { return watchMedia; },
  get workspaceList() { return workspaceList; },
  get writeAuth() { return writeAuth; },
  get writeFileSafe() { return writeFileSafe; },
  get blocker() { return blocker; }, set blocker(v) { blocker = v; },
  get dnsInUse() { return dnsInUse; }, set dnsInUse(v) { dnsInUse = v; },
  get downloadSeq() { return downloadSeq; }, set downloadSeq(v) { downloadSeq = v; },
  get extensions() { return extensions; }, set extensions(v) { extensions = v; },
  get favorites() { return favorites; }, set favorites(v) { favorites = v; },
  get logins() { return logins; }, set logins(v) { logins = v; },
  get ownRules() { return ownRules; }, set ownRules(v) { ownRules = v; },
  get PARTITION() { return PARTITION; }, set PARTITION(v) { PARTITION = v; },
  get positionTimer() { return positionTimer; }, set positionTimer(v) { positionTimer = v; },
  get privateVideos() { return privateVideos; }, set privateVideos(v) { privateVideos = v; },
  get syncData() { return syncData; }, set syncData(v) { syncData = v; },
  get watchLater() { return watchLater; }, set watchLater(v) { watchLater = v; },
};

/* ====================== settings ====================== */

function loadSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(userFile('settings.json'), 'utf8')) || {};
    settings = { ...DEFAULT_SETTINGS, ...saved };
    if (typeof settings.downloadFolder !== 'string' || !path.isAbsolute(settings.downloadFolder)) settings.downloadFolder = '';
    settings.downloadAsk = settings.downloadAsk === true;
    // Buttons that were removed must not reset a toolbar you arranged yourself
    if (Array.isArray(settings.toolbarButtons)) settings.toolbarButtons = settings.toolbarButtons.filter((id) => !['btn-mute', 'btn-slower', 'btn-faster', 'btn-loop', 'btn-pip', 'btn-savevideo'].includes(id));
    if (!toolbar.valid(settings.toolbarButtons)) settings.toolbarButtons = toolbar.ids;
    if (!dnsLookup.valid(settings.dnsProvider)) settings.dnsProvider = DEFAULT_SETTINGS.dnsProvider;
    // The face scan was removed: forget any AWS keys an earlier version stored, and rewrite the file without them
    const old = ['awsAccessKey', 'awsSecretKey', 'awsRegion'].filter((k) => k in settings);
    if (old.length) { for (const k of old) delete settings[k]; saveSettings(); }
    // English is the default since 2.4.1: installs that were only following Windows switch to English once
    if (!saved.langV) { if (!saved.language || saved.language === 'auto') settings.language = 'en-US'; settings.langV = 1; saveSettings(); }
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try { writeFileSafe(userFile('settings.json'), JSON.stringify(settings)); } catch { /* ignore */ }
}

const SultanSearch = require('./search-engines');
const engine = () => SultanSearch.selected(settings);

function sanitizeSettings(patch) {
  const out = {};
  for (const key of BOOLEAN_SETTINGS) {
    if (typeof patch[key] === 'boolean') out[key] = patch[key];
  }
  if (['sharp', 'soft', 'round'].includes(patch.cornerStyle)) out.cornerStyle = patch.cornerStyle;
  if (['compact', 'normal', 'roomy'].includes(patch.uiDensity)) out.uiDensity = patch.uiDensity;
  if (['look', 'privacy', 'lock', 'hiding', 'tabs', 'shortcuts', 'language', 'video', 'downloads', 'bookmarks', 'about'].includes(patch.settingsCategory)) out.settingsCategory = patch.settingsCategory;
  if (['left', 'right'].includes(patch.sidebarPosition)) out.sidebarPosition = patch.sidebarPosition;
  if (Number.isInteger(patch.tabColumn) && patch.tabColumn >= 140 && patch.tabColumn <= 420) out.tabColumn = patch.tabColumn;
  if (['top', 'side'].includes(patch.tabPosition)) out.tabPosition = patch.tabPosition;
  if (['full', 'reduced', 'off'].includes(patch.animations)) out.animations = patch.animations;
  // Invalid updates leave the last saved sound level untouched.
  if (Number.isFinite(patch.uiSoundVolume) && patch.uiSoundVolume >= 0 && patch.uiSoundVolume <= 100) {
    out.uiSoundVolume = Math.round(patch.uiSoundVolume);
  }
  if (Number.isFinite(patch.volumeCap)) out.volumeCap = Math.min(100, Math.max(10, Math.round(patch.volumeCap)));
  if ([0, 5, 10, 20, 60].includes(patch.idleMinutes)) out.idleMinutes = patch.idleMinutes;
  if (dnsLookup.valid(patch.dnsProvider)) out.dnsProvider = patch.dnsProvider;
  if (['google', 'sultan'].includes(patch.startPage)) out.startPage = patch.startPage;
  Object.assign(out, SultanSearch.preferences(patch));
  const siteSearch = SultanSearch.shortcuts(patch.siteSearch);
  if (siteSearch) out.siteSearch = siteSearch;
  if (['chrome', 'firefox'].includes(patch.googleIdentity)) out.googleIdentity = patch.googleIdentity;
  if ([0, 1, 5, 10, 25].includes(patch.netLimit)) out.netLimit = patch.netLimit;
  if ([0, 5, 10, 30].includes(patch.autoSleepMinutes)) out.autoSleepMinutes = patch.autoSleepMinutes;
  if ([0, 1024, 2048, 3072, 4096, 6144].includes(patch.ramLimitMB)) out.ramLimitMB = patch.ramLimitMB;
  if ([0, 25, 50, 75].includes(patch.cpuLimit)) out.cpuLimit = patch.cpuLimit;
  if (Object.prototype.hasOwnProperty.call(PAGE_FILTERS, patch.pageFilter)) out.pageFilter = patch.pageFilter;
  if (typeof patch.seenVersion === 'string' && /^\d+\.\d+\.\d+$/.test(patch.seenVersion)) out.seenVersion = patch.seenVersion;
  if (Number.isInteger(patch.panelWidth) && patch.panelWidth >= 320 && patch.panelWidth <= 1000) out.panelWidth = patch.panelWidth;
  if (['grid', 'particles', 'aurora', 'rain', 'orbit', 'weave', 'dunes', 'none', 'mine'].includes(patch.wallpaper)) out.wallpaper = patch.wallpaper;
  if (patch.language === 'auto' || i18n.CODES.includes(patch.language)) out.language = patch.language;
  if (patch.translateTo === '' || i18n.CODES.includes(patch.translateTo)) out.translateTo = patch.translateTo;
  if (toolbar.valid(patch.toolbarButtons)) out.toolbarButtons = [...patch.toolbarButtons];
  if (Array.isArray(patch.sidebarHide)) out.sidebarHide = [...new Set(patch.sidebarHide.filter((k) => SIDEBAR_ITEMS.includes(k)))];
  return out;
}

/* ====================== identity (title + icon) ====================== */

const icon = (name) => nativeImage.createFromPath(path.join(__dirname, 'assets', name));

function titleNow() {
  if (bossActive) return 'Q3 Budget Review - Documents';
  if (mode === 'decoy') return 'Browser';
  return settings.disguise ? 'Documents' : 'Sultan';
}

function iconNow() {
  return icon(bossActive || mode === 'decoy' || settings.disguise ? 'disguise.png' : 'sultan.png');
}

function applyIdentity(win) {
  if (!win || win.isDestroyed()) return;
  win.setTitle(titleNow());
  win.setIcon(iconNow());
  // The taskbar groups by this name: a pinned Sultan icon belongs to Sultan's window, a disguised window to nothing
  if (process.platform === 'win32' && app.isPackaged) try { win.setAppDetails({ appId: titleNow() === 'Sultan' ? APP_ID : 'Documents.Window' }); } catch { /* closing */ }
}
const APP_ID = 'com.sultan.browser'; // the installer's shortcuts carry the same one

// Network limiter: caps download/upload speed for every open tab (via the browser's own throttling)
function throttleContents(wc) {
  try {
    if (wc.isDestroyed() || wc.getType() !== 'webview') return;
    if (!settings.netLimit && !wc.debugger.isAttached()) return; // nothing to turn off
    if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
    const bytesPerSecond = settings.netLimit ? (settings.netLimit * 1000 * 1000) / 8 : -1;
    wc.debugger.sendCommand('Network.enable')
      .then(() => wc.debugger.sendCommand('Network.emulateNetworkConditions', {
        offline: false, latency: 0, downloadThroughput: bytesPerSecond, uploadThroughput: bytesPerSecond,
      }))
      .catch(() => { /* tab is closing */ });
  } catch { /* ignore */ }
}

function applyNetworkLimit() {
  for (const wc of webContents.getAllWebContents()) throttleContents(wc);
}

const SIDEBAR_ITEMS = ['control', 'favs', 'later', 'videos', 'logins', 'history'];
// Shaders (like Opera GX's): a look laid over every web page; Sultan's own pages stay as they are
const PAGE_FILTERS = {
  none: '',
  night: 'sepia(.35) saturate(1.15) brightness(.88) hue-rotate(-12deg)',
  mono: 'grayscale(1) contrast(1.05)',
  vivid: 'saturate(1.45) contrast(1.08)',
  retro: 'sepia(.55) contrast(1.15) saturate(1.3) hue-rotate(-18deg)',
};
const filterKeys = new Map(); // webContents id -> inserted CSS key
function applyPageFilter(wc) {
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return;
  const url = wc.getURL();
  const old = filterKeys.get(wc.id);
  if (old) { wc.removeInsertedCSS(old).catch(() => {}); filterKeys.delete(wc.id); }
  const f = PAGE_FILTERS[settings.pageFilter] || '';
  if (!f || !/^https?:/.test(url)) return;
  wc.insertCSS('html { filter: ' + f + ' !important; }', { cssOrigin: 'user' }).then((key) => { if (!wc.isDestroyed()) filterKeys.set(wc.id, key); }).catch(() => {});
}
function applySettings() {
  applyDns();
  applyNetworkLimit();
  for (const wc of webContents.getAllWebContents()) applyPageFilter(wc);
  // Websites that have a dark design show it (the setting sites read as "prefers dark")
  try { nativeTheme.themeSource = settings.darkSites ? 'dark' : 'system'; } catch { /* ignore */ }
  for (const win of [mainWin, lockWin]) {
    if (win && !win.isDestroyed()) {
      win.setContentProtection(!!settings.captureProtection);
      applyIdentity(win);
    }
  }
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('settings', shownSettings());
}

/* ====================== password + vault ====================== */

function readAuth() {
  return keyFile.read(userFile('auth.json'));
}
function writeAuth(auth) { keyFile.write(userFile('auth.json'), auth, writeFileSafe); }

/* ---- wrong attempts and the wipe ---- */
const WIPE_AFTER = 5;
function readFailures() {
  try { return Math.max(0, Number(JSON.parse(fs.readFileSync(userFile('lockout.json'), 'utf8')).failures) || 0); } catch { return 0; }
}
function writeFailures(n) {
  let first = Date.now();
  try { if (n > 1) first = Number(JSON.parse(fs.readFileSync(userFile('lockout.json'), 'utf8')).first) || first; } catch { /* new streak */ }
  try { if (n) writeFileSafe(userFile('lockout.json'), JSON.stringify({ failures: n, first, last: Date.now() })); else fs.unlinkSync(userFile('lockout.json')); } catch { /* ignore */ }
}
function readFailureTimes() {
  try { const d = JSON.parse(fs.readFileSync(userFile('lockout.json'), 'utf8')); return { first: Number(d.first) || Number(d.last) || 0, last: Number(d.last) || 0 }; } catch { return { first: 0, last: 0 }; }
}
// Wrong passwords typed while you were away (not the typo you just made): shown once after unlocking
let intrusionNote = null;
function noteIntrusion() {
  const count = readFailures();
  const { first, last } = readFailureTimes();
  // The first wrong try was more than 2 minutes ago, so it wasn't just you mistyping now
  intrusionNote = count && first && Date.now() - first > 2 * 60 * 1000 ? { count, last } : null;
}
const attemptsLeft = () => (settings.wipeOnFailures ? Math.max(0, WIPE_AFTER - readFailures()) : null);

function wipeEverything() {
  exportSession = null; unlocked = null;
  unfinished.clean();
  for (const f of ['auth.json', 'auth.copy.json', 'auth.copy.json.tmp', 'vault.bin', 'settings.json', 'lockout.json', 'auth.json.tmp', 'vault.bin.tmp', 'settings.json.tmp', 'lockout.json.tmp']) {
    try { fs.unlinkSync(userFile(f)); } catch { /* wasn't there */ }
  }
  // the previous vault copy, any damaged copies and the prepared ad lists (they name your own lists) go too
  try { for (const f of fs.readdirSync(app.getPath('userData'))) if (f === 'vault.prev.bin' || /^vault\.damaged-\d+\.bin$|^adblock-[\w-]+\.(json|bin)(\.tmp)?$|^sites-\w+\.bin(\.tmp)?$|^\.updaterId$/.test(f)) fs.unlinkSync(userFile(f)); } catch { /* nothing there */ }
  vaultBroken = false;
  settings = { ...DEFAULT_SETTINGS };
  vaultKey = null; syncData = null; favorites = []; logins = []; watchLater = []; videoPrefs = {}; ownRules = []; lastTabs = []; pinnedTabs = []; sidePanels = []; myWallpaper = ''; workspaceList = []; siteCookies = []; keptHistory = []; siteStorage = {}; openTabs = []; privateVideos = []; autofillData = { addresses: [], cards: [] };
  try { fs.rmSync(userFile('videos'), { recursive: true, force: true }); } catch { /* none saved */ }
  if (extensions) extensions.erase(); else try { fs.rmSync(userFile('extensions'), { recursive: true, force: true }); } catch { /* none added */ }
  try { session.defaultSession.clearStorageData({ storages: ['localstorage'] }); } catch { /* ignore */ } // theme choice
  applySettings();
  registerGlobalKeys(); // back to the default panic and boss keys
}

// Counts a wrong password or recovery code; wipes after the limit (the count survives restarts)
function registerFailure(error) {
  const n = readFailures() + 1;
  writeFailures(n);
  if (settings.wipeOnFailures && n >= WIPE_AFTER) {
    wipeEverything();
    return { ok: false, wiped: true, error: 'Too many wrong attempts. Sultan erased everything and has been reset.' };
  }
  return { ok: false, error, remaining: attemptsLeft() };
}
const attemptDelay = () => new Promise((r) => setTimeout(r, Math.min(readFailures(), 5) * 1000));

// Favorites and logins are stored encrypted (AES-256-GCM) with a key derived from your password.
// The previous copy is kept too (vault.prev.bin): if the newest one is ever damaged (a power cut mid-write),
// the previous one opens instead. If neither opens, Sultan never writes over them (so nothing is lost for good).
let vaultBroken = false, vaultFrom = '';
function readVaultFile(name) {
  const buf = fs.readFileSync(userFile(name));
  const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey, buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  const plain = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}
function loadVault() {
  syncData = null;
  favorites = [];
  logins = [];
  watchLater = [];
  videoPrefs = {}; ownRules = [];
  privateVideos = []; autofillData = { addresses: [], cards: [] };
  vaultBroken = false; vaultFrom = '';
  if (!vaultKey) return;
  let data = null;
  const exists = (n) => { try { return fs.statSync(userFile(n)).size > 0; } catch { return false; } };
  // (vault.bin.tmp: written in full, but the cut came before it took its place)
  for (const name of ['vault.bin', 'vault.bin.tmp', 'vault.prev.bin']) {
    if (!exists(name)) continue;
    try { data = readVaultFile(name); vaultFrom = name; if (name !== 'vault.bin') console.error('vault.bin could not be opened; using the previous copy'); break; } catch { /* try the previous copy */ }
  }
  if (!data) {
    if (exists('vault.bin') || exists('vault.prev.bin')) {
      vaultBroken = true; // keep the files untouched; nothing will be written over them this time
      try { fs.copyFileSync(userFile('vault.bin'), userFile('vault.damaged-' + Date.now() + '.bin')); } catch { /* best effort */ }
    }
    return;
  }
  if (Array.isArray(data)) { favorites = data; return; } // older format: favorites only
  favorites = Array.isArray(data.favorites) ? data.favorites : [];
  logins = Array.isArray(data.logins) ? data.logins : [];
  watchLater = Array.isArray(data.watchLater) ? data.watchLater : [];
  videoPrefs = data.videoPrefs && typeof data.videoPrefs === 'object' ? data.videoPrefs : {};
  ownRules = filterLists.rules(data.ownRules);
  lastTabs = Array.isArray(data.lastTabs) ? data.lastTabs : [];
  pinnedTabs = Array.isArray(data.pinnedTabs) ? data.pinnedTabs : [];
  sidePanels = Array.isArray(data.sidePanels) ? data.sidePanels : [];
  workspaceList = Array.isArray(data.workspaces) ? data.workspaces : [];
  myWallpaper = typeof data.wallpaper === 'string' && data.wallpaper.startsWith('data:image/jpeg;base64,') ? data.wallpaper : '';
  siteCookies = Array.isArray(data.siteCookies) ? data.siteCookies : [];
  keptHistory = Array.isArray(data.history) ? data.history : [];
  siteStorage = data.siteStorage && typeof data.siteStorage === 'object' && !Array.isArray(data.siteStorage) ? data.siteStorage : {};
  privateVideos = Array.isArray(data.privateVideos) ? data.privateVideos : [];
  syncData = data.sync && typeof data.sync.folder === 'string' && typeof data.sync.code === 'string' && data.sync.state ? data.sync : null;
  const af = data.autofill && typeof data.autofill === 'object' ? data.autofill : {};
  autofillData = { addresses: Array.isArray(af.addresses) ? af.addresses : [], cards: Array.isArray(af.cards) ? af.cards : [] };
}

function encryptVault(key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify({ favorites, logins, watchLater, videoPrefs, lastTabs, pinnedTabs, sidePanels, siteCookies, history: keptHistory, siteStorage, wallpaper: myWallpaper, workspaces: workspaceList, privateVideos, autofill: autofillData, ownRules, sync: syncData }), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]);
}

let saveWarned = 0;
function saveVault() {
  // A full or broken disk must not go unnoticed: you'd believe your things are kept
  try { writeVault(); } catch (e) { if (Date.now() - saveWarned > 60000) { saveWarned = Date.now(); notify(T('Could not save')); } throw e; }
}
function writeVault() {
  if (!vaultKey) return; // decoy mode never writes anything
  if (vaultBroken) return; // never write over a vault that couldn't be opened
  const file = userFile('vault.bin');
  const tmp = file + '.tmp';
  // What was opened may stand only in the unfinished file. It moves to its place before that name is written to again
  if (vaultFrom === 'vault.bin.tmp') { replaceFile(tmp, file); vaultFrom = 'vault.bin'; }
  const data = encryptVault(vaultKey);
  // written in full and flushed to the disk before it replaces the old one; the old one becomes the previous copy
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  // (a damaged vault.bin must not take the place of the previous copy that just opened)
  try { if (fs.existsSync(file) && !/prev|tmp/.test(vaultFrom)) replaceFile(file, userFile('vault.prev.bin')); } catch { /* keep going */ }
  replaceFile(tmp, file); vaultFrom = 'vault.bin'; // (a crash right between the two leaves the previous copy, which opens instead)
  syncSoon();
}

/* ====================== blocking ====================== */

function loadBlocklist() {
  // Bundled list + your own optional list in the Sultan data folder (blocklist.txt)
  const lines = [];
  for (const file of [path.join(__dirname, 'blocklist.txt'), userFile('blocklist.txt')]) {
    try { lines.push(...fs.readFileSync(file, 'utf8').split(/\r?\n/)); } catch { /* optional */ }
  }
  blocklist = new Set(lines.map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#')));
}

function isBlockedHost(hostname) {
  const parts = hostname.toLowerCase().split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (blocklist.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

// "Same site" = same registrable domain (so a.example.co.uk and b.example.co.uk match, but two different .co.uk sites don't)
function siteOf(u) {
  const host = new URL(u).hostname.toLowerCase();
  if (tld) { const d = tld.getDomain(host, { allowPrivateDomains: true }); if (d) return d; } // github.io, blogspot.com etc. count per site
  return /^[\d.]+$/.test(host) || !host.includes('.') ? host : host.split('.').slice(-2).join('.');
}
function sameSite(a, b) {
  try { return siteOf(a) === siteOf(b); } catch { return false; }
}

/* ---------- secure connections: http is upgraded to https, with a way out for sites that have none ---------- */
// Routers and storage boxes at home make their own https certificate, which no browser can check. For addresses on your
// own network you may go on; the choice holds for exactly this certificate, until Sultan locks. Never for public sites.
const certSeen = new Map(), certAllowed = new Map(); // host -> fingerprint
app.on('certificate-error', (e, _wc, url, _error, certificate, cb) => {
  let host = ''; try { host = new URL(url).hostname.toLowerCase(); } catch { return; }
  if (!localAddress(host)) return;
  if (certAllowed.get(host) === certificate.fingerprint) { e.preventDefault(); cb(true); } else certSeen.set(host, certificate.fingerprint);
});
// Only Sultan's own windows may ask for things here; websites reach just the few made for them
const FOR_PAGES = /^(sultan:|start:|ext:call$)/, handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (name, answer) => handle(name, (e, ...args) => (FOR_PAGES.test(name) || fromUI(e) || fromLock(e) ? answer(e, ...args) : null));
const fromErrorPage = (e) => e.sender.getType() === 'webview' && ownPage(e.senderFrame ? e.senderFrame.url : e.sender.getURL()) === 'error.html';
ipcMain.on('sultan:cert', (e, url, allow) => {
  let host = '';
  try { const u = new URL(String(url)); if (u.protocol === 'https:' && fromErrorPage(e)) host = u.hostname.toLowerCase(); } catch { /* not an address */ }
  if (allow && certSeen.has(host)) certAllowed.set(host, certSeen.get(host));
  e.returnValue = certSeen.has(host);
});
// For the site information: https, but with a certificate you accepted yourself
ipcMain.handle('site:own-certificate', (_e, url) => { try { const u = new URL(String(url)); return u.protocol === 'https:' && certAllowed.has(u.hostname.toLowerCase()); } catch { return false; } });
const httpAllowed = new Set();      // hosts you chose "Continue to the insecure site" for (until Sultan locks)
const httpsUpgraded = new Map();    // webContents id -> { https, http } of the page last upgraded there
// This PC, your router and other devices at home stay on http (they rarely have certificates)
function localAddress(host) {
  host = String(host).toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') return true;
  if (!host.includes('.') && !host.includes(':')) return true; // a single name such as "router" or "nas"
  if (/\.(local|lan|home|internal|home\.arpa)$/.test(host)) return true;
  return /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || /^f[cd][0-9a-f]{2}:|^fe80:/.test(host);
}
ipcMain.handle('https:fallback', (e, wcId, url) => {
  if (!fromUI(e)) return '';
  const up = httpsUpgraded.get(Number(wcId));
  return up && up.https === url ? up.http : '';
});
// From Sultan's own error page (a file in the tab), after you click "Continue to the insecure site"
ipcMain.on('sultan:allow-http', (e, httpUrl) => {
  let ok = false;
  try {
    const u = new URL(String(httpUrl));
    if (fromErrorPage(e) && u.protocol === 'http:') { httpAllowed.add(u.hostname.toLowerCase()); ok = true; }
  } catch { /* not allowed */ }
  e.returnValue = ok;
});

/* ---------- site permissions: camera, microphone, location, notifications ---------- */
// Asked once per site in a bar above the page; the answer is kept with the site's other settings (encrypted).
const ASKABLE = { media: 1, geolocation: 1, notifications: 1, 'clipboard-read': 1, midi: 1 };
// Never a question in Chrome either: keeping the screen on (recipes, videos), protected films (Netflix)
const ALWAYS = { fullscreen: 1, 'clipboard-sanitized-write': 1, pointerLock: 1, 'screen-wake-lock': 1, mediaKeySystem: 1 };
// The engine only knows yes and no, so a site nobody has answered yet would read "blocked" and never ask (Meet, WhatsApp).
// Pages learn from here what you really blocked; the rest reads "not asked yet" (guest-preload.js).
ipcMain.on('sultan:perm-blocked', (e) => {
  const from = e.senderFrame ? e.senderFrame.url : '';
  e.returnValue = Object.keys(PERM_KINDS).filter((k) => mode !== 'real' || sitePerm(from, k) === 'block');
});
const PERM_KINDS = { camera: 1, microphone: 1, geolocation: 1, notifications: 1, 'clipboard-read': 1, midi: 1 };
const pendingPerms = new Map(); // id -> { cb, timer }
let permSeq = 0;
function permKinds(permission, details) {
  if (permission !== 'media') return [permission];
  const types = (details && details.mediaTypes) || [];
  const out = [];
  if (types.includes('video')) out.push('camera');
  if (types.includes('audio')) out.push('microphone');
  return out.length ? out : ['camera', 'microphone'];
}
function sitePerm(origin, kind) {
  let host = '';
  try { host = new URL(origin).hostname; } catch { return ''; }
  const p = videoPrefs[siteKey(host)];
  return (p && p.perms && p.perms[kind]) || '';
}
function setSitePerm(host, kind, value) {
  const k = siteKey(host);
  if (!k) return;
  const cur = { ...(videoPrefs[k] || {}) };
  const perms = { ...(cur.perms || {}) };
  if (value) perms[kind] = value; else delete perms[kind];
  if (Object.keys(perms).length) cur.perms = perms; else delete cur.perms;
  if (Object.keys(cur).length) videoPrefs[k] = cur; else delete videoPrefs[k];
  saveVault();
}
// Many sites only hand a file out if the request says which of their pages it was on. Other sites learn the address of the
// site only, as with any link.
function downloadFrom(contents, url, shown = contents.getURL()) {
  let referer = '';
  try { const page = new URL(shown), to = new URL(url); if (isWebUrl(page.href) && isWebUrl(url) && !(page.protocol === 'https:' && to.protocol === 'http:')) referer = page.origin === to.origin ? page.href.split('#')[0] : page.origin + '/'; } catch { /* a page of its own */ }
  (contents.isDestroyed() ? session.fromPartition(PARTITION) : contents).downloadURL(url, referer ? { headers: { Referer: referer } } : undefined);
}
// A pop-up window can't show Sultan's note about which site fills the screen, so none may: it could draw a false lock screen
const popUp = (wc) => { try { return signInWins.has(BrowserWindow.fromWebContents(wc)); } catch { return false; } };
const keptPrograms = new Set(), refusedPrograms = new Set(); // addresses of programs you chose to keep; tabs you said no to
function permissionRequest(wc, permission, cb, details = {}) {
  // An email address or a link for another app: Sultan asks and opens it itself
  if (permission === 'openExternal') { cb(false); if (wc && !wc.isDestroyed() && details.externalURL) asks.external(wc, details.externalURL); return; }
  if (ALWAYS[permission]) return cb(permission !== 'fullscreen' || !popUp(wc));
  if (permission === 'display-capture') return cb(!!wc && !wc.isDestroyed() && mode === 'real'); // the picker is the question (page-asks.js)
  if (!ASKABLE[permission] || mode !== 'real' || !wc || wc.isDestroyed() || wc.getType() !== 'webview') return cb(false);
  const origin = details.requestingUrl || wc.getURL();
  let host = '';
  try { const u = new URL(origin); if (u.protocol !== 'https:' && !localAddress(u.hostname)) return cb(false); host = u.hostname; } catch { return cb(false); }
  const kinds = permKinds(permission, details);
  const answers = kinds.map((k) => sitePerm(origin, k));
  if (answers.every((a) => a === 'allow')) return cb(true);
  if (answers.some((a) => a === 'block')) return cb(false);
  if (!mainWin || mainWin.isDestroyed()) return cb(false);
  const id = ++permSeq;
  const timer = setTimeout(() => { if (pendingPerms.has(id)) { pendingPerms.delete(id); cb(false); } }, 120000);
  pendingPerms.set(id, { cb, timer, host, kinds });
  mainWin.webContents.send('perm-ask', { id, wcId: wc.id, host, kinds });
}
// Files you give a page (photo and text editors): reading one you picked or dropped is fine, changing it is asked once per
// file. The engine doesn't wait for an answer here, so the page asks through guest-preload.js and then tries again.
const mayChange = new Set(); // origin and path
const wantsChange = new Map(); // origin -> the path just asked about
function fileCheck(origin, { fileAccessType, filePath }) {
  if (mode !== 'real' || !filePath) return false;
  if (fileAccessType === 'readable') return true;
  for (let p = filePath; ; p = path.dirname(p)) { if (mayChange.has(originOf(origin) + p)) return true; if (p === path.dirname(p)) break; }
  wantsChange.set(originOf(origin), filePath);
  return false;
}
ipcMain.handle('sultan:file-ask', (e) => {
  const wc = e.sender, origin = originOf(e.senderFrame ? e.senderFrame.url : ''), file = wantsChange.get(origin);
  if (!origin || !file || mode !== 'real' || wc.getType() !== 'webview' || !recentGesture(wc) || !mainWin || mainWin.isDestroyed()) return false;
  wantsChange.delete(origin);
  return new Promise((resolve) => {
    const id = ++permSeq, host = new URL(origin).hostname;
    const cb = (yes) => { if (yes) mayChange.add(origin + file); resolve(!!yes); };
    pendingPerms.set(id, { cb, timer: setTimeout(() => { if (pendingPerms.delete(id)) cb(false); }, 120000), host, kinds: [] });
    mainWin.webContents.send('perm-ask', { id, wcId: wc.id, host, kinds: [], file: path.basename(file) });
  });
});
function permissionCheck(wc, permission, requestingOrigin, details = {}) {
  if (permission === 'fileSystem') return fileCheck(requestingOrigin, details);
  if (ALWAYS[permission]) return permission !== 'fullscreen' || !popUp(wc);
  if (!ASKABLE[permission] || mode !== 'real') return false;
  if (wc && !wc.isDestroyed() && wc.getType() !== 'webview') return false;
  const one = permission === 'media' && { video: 'camera', audio: 'microphone' }[details.mediaType];
  return (one ? [one] : permKinds(permission)).some((k) => sitePerm(requestingOrigin, k) === 'allow');
}
ipcMain.on('perm:answer', (e, id, allow, remember) => {
  if (!fromUI(e)) return;
  const p = pendingPerms.get(Number(id));
  if (!p) return;
  pendingPerms.delete(Number(id)); clearTimeout(p.timer);
  if (remember) for (const k of p.kinds) setSitePerm(p.host, k, allow ? 'allow' : 'block');
  p.cb(!!allow);
});
ipcMain.handle('perm:list', (e) => {
  if (!fromUI(e)) return [];
  return Object.entries(videoPrefs).filter(([, v]) => v && v.perms && Object.keys(v.perms).length)
    .map(([site, v]) => ({ site, perms: { ...v.perms } })).sort((a, b) => a.site.localeCompare(b.site));
});
ipcMain.handle('perm:set', (e, site, kind, value) => {
  if (!fromUI(e) || typeof site !== 'string' || !['camera', 'microphone', 'geolocation', 'notifications', 'clipboard-read', 'midi'].includes(kind)) return false;
  setSitePerm(site, kind, value === 'allow' || value === 'block' ? value : '');
  return true;
});

/* ad-blocking.js: ad and tracker blocking: the filter lists, fingerprint protection, pop-up rules, ad pages and scam sites */
const { isThirdParty, intrudes, judge, extraPolicy, sendQuiet, skipsTo, TRACKING_PARAMS, refreshLists, applyOwnRules, takeFilters, initBlocker, isPopupAd, notify, blockedCount, countBlocked, sendBlocked, strictBlocked, strictBypass, stopPage, siteKind, adultAd, cameFrom, tabOpeners, harmful, strictAdPage } = require('./ad-blocking')(ctx);

/* web-session.js: the session web pages run in: address lookups, what each request may do, and downloads */
const { dnsLookup, applyDns, download, blockingPausedFor, firefoxUserAgent, isGoogleSignIn, matchUserAgent, setupSession } = require('./web-session')(ctx);

/* ---------- staying signed in (all sites), kept encrypted in your vault ---------- */
// The browsing session itself lives only in memory. So you don't have to sign in again after every
// lock, the sites' cookies are copied into your encrypted vault when Sultan locks or closes (and every
// couple of minutes, in case the PC crashes), and put back when you unlock. Never in the decoy browser.
let keepTimer = null;
// Sites you chose to forget (shield menu > "Forget me on this site"): never kept, like Brave's "Forget me when I close this site"
function forgetSite(host) {
  const h = String(host || '').toLowerCase().replace(/^\./, '');
  for (let k = h; k; k = k.includes('.') ? k.slice(k.indexOf('.') + 1) : '') {
    const p = videoPrefs[siteKey(k)];
    if (p && p.forget) return true;
    if (!k.includes('.')) break;
  }
  return false;
}
// The engine's network part keeps the cookies in memory. If it crashes they are gone, so they are put back from
// the vault first: an emptied jar must never be saved over the sign-ins you had. The address lookup setting is lost too.
let netCrashes = 0;
let signInsBack = Promise.resolve(true);
let wiping = null;      // the session is being erased: what it holds now must not be saved
let quitting = false;
// Without this, Electron opens an error box that freezes every tab until someone clicks it, even over the boss page.
// Before there is a window, the box is the only way to tell you why Sultan didn't start.
process.on('uncaughtException', (err) => {
  console.error(err);
  if (!lockWin && !mainWin) { dialog.showErrorBox('Sultan', String(err?.stack || err)); app.exit(1); }
});
app.on('child-process-gone', (_e, d) => {
  if (d.serviceName !== 'network.mojom.NetworkService' || d.reason === 'clean-exit') return;
  netCrashes++;
  dnsInUse = ''; applyDns();
  // Right after the crash the engine may never answer, so try again until it does
  signInsBack = bringSignInsBack(100);
});
// true once they are back. Until then the cookies in the engine are incomplete and are never saved.
async function bringSignInsBack(wait = 0) {
  const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
  await Promise.race([wiping, pause(15000)]); // locking may still be erasing the session
  for (let i = 0; i < 6; i++) {
    if (i || wait) await pause(i ? 500 : wait);
    if (await Promise.race([restoreSignIns().then(() => true, () => false), pause(3000)])) return true;
  }
  return false;
}
let lastKeep = 0;
async function keepSignIns() {
  if (!(await signInsBack) || wiping || quitting || mode !== 'real' || !vaultKey) return;
  const crashes = netCrashes;
  lastKeep = Date.now();
  if (!settings.keepSignedIn) { if (siteCookies.length || Object.keys(siteStorage).length) { siteCookies = []; siteStorage = {}; saveVault(); } return; }
  let list = [];
  try { list = await session.fromPartition(PARTITION).cookies.get({}); } catch { return; }
  const next = list.filter((c) => c && c.name && c.domain && String(c.value).length < 8192 && !forgetSite(c.domain)).slice(0, 4000).map((c) => ({
    name: c.name, value: c.value, domain: c.domain, hostOnly: !!c.hostOnly, path: c.path || '/', secure: !!c.secure,
    httpOnly: !!c.httpOnly, sameSite: c.sameSite || 'unspecified', ...(c.session || !c.expirationDate ? {} : { expirationDate: c.expirationDate }),
  }));
  if (!vaultKey || mode !== 'real' || wiping || quitting || crashes !== netCrashes) return; // locked, closed or crashed meanwhile
  if (JSON.stringify(next) === JSON.stringify(siteCookies)) return;
  siteCookies = next;
  saveVault();
}
async function restoreSignIns() {
  if (mode !== 'real' || !vaultKey || !settings.keepSignedIn || !siteCookies.length) return;
  const jar = session.fromPartition(PARTITION).cookies;
  const now = Date.now() / 1000;
  await Promise.all(siteCookies.map(async (c) => {
    if (c.expirationDate && c.expirationDate < now) return;
    if (forgetSite(c.domain)) return;
    const host = String(c.domain).replace(/^\./, '');
    const details = { url: (c.secure ? 'https://' : 'http://') + host + (c.path || '/'), name: c.name, value: c.value, path: c.path || '/',
      secure: c.secure, httpOnly: c.httpOnly, sameSite: ['unspecified', 'no_restriction', 'lax', 'strict'].includes(c.sameSite) ? c.sameSite : 'unspecified' };
    if (!c.hostOnly) details.domain = c.domain;
    if (c.expirationDate) details.expirationDate = c.expirationDate;
    try { await jar.set(details); } catch { /* a cookie the engine won't take back is skipped */ }
  }));
}
let keepSoonTimer = null;
let cookieWatch = false;
function startKeepTimer() {
  clearInterval(keepTimer);
  keepTimer = setInterval(() => { keepSignIns().catch(() => {}); }, 2 * 60 * 1000);
  // a sign-in (or sign-out) is kept a few seconds after it happens, so even a crash or a power cut can't lose it
  if (!cookieWatch) {
    cookieWatch = true;
    session.fromPartition(PARTITION).cookies.on('changed', () => {
      if (mode !== 'real' || !vaultKey || !settings.keepSignedIn) return;
      // a few seconds after the change, but not more often than every 30 seconds (sites change cookies constantly)
      if (keepSoonTimer) return;
      const wait = Math.max(4000, lastKeep + 30000 - Date.now());
      keepSoonTimer = setTimeout(() => { keepSoonTimer = null; keepSignIns().catch(() => {}); }, wait);
    });
  }
}
// Sites' own storage (localStorage): some sites keep your sign-in there instead of in a cookie (Discord, for one).
// The page script hands it over now and then; it's given back before the site's own code runs at the next visit.
const STORAGE_MAX_SITE = 2 * 1024 * 1024, STORAGE_MAX_SITES = 150, STORAGE_MAX_TOTAL = 16 * 1024 * 1024;
let storageSaveTimer = null;
const senderOrigin = (e) => { try { return new URL(e.senderFrame.url).origin; } catch { return ''; } };
ipcMain.on('sultan:storage-get', (e) => {
  let out = null;
  try {
    const origin = senderOrigin(e);
    if (e.sender.getType() === 'webview' && mode === 'real' && vaultKey && settings.keepSignedIn && /^https:/.test(origin) && siteStorage[origin] && !forgetSite(new URL(origin).hostname)) out = siteStorage[origin].items;
  } catch { /* nothing to give back */ }
  e.returnValue = out;
});
ipcMain.on('sultan:storage-keep', (e, items) => {
  try {
    const origin = senderOrigin(e);
    if (e.sender.getType() !== 'webview' || mode !== 'real' || !vaultKey || !settings.keepSignedIn || !/^https:/.test(origin)) return;
    if (forgetSite(new URL(origin).hostname)) { if (siteStorage[origin]) { delete siteStorage[origin]; if (!storageSaveTimer) storageSaveTimer = setTimeout(() => { storageSaveTimer = null; try { if (vaultKey && mode === 'real') saveVault(); } catch { /* next save */ } }, 30000); } return; }
    if (!items || typeof items !== 'object' || Array.isArray(items)) return;
    const clean = {};
    let size = 0;
    for (const [k, v] of Object.entries(items)) { if (typeof v !== 'string') continue; size += k.length + v.length; clean[k] = v; }
    if (size > STORAGE_MAX_SITE) return;
    const had = siteStorage[origin];
    if (!Object.keys(clean).length) { if (!had) return; delete siteStorage[origin]; }
    else {
      if (had && JSON.stringify(had.items) === JSON.stringify(clean)) return;
      siteStorage[origin] = { items: clean, at: Date.now() };
      const keys = Object.keys(siteStorage);
      // the sites you used least recently make room when there are too many or it gets too big
      keys.sort((a, b) => siteStorage[a].at - siteStorage[b].at);
      const sizeOf = (k) => Object.entries(siteStorage[k].items).reduce((n, [x, y]) => n + x.length + y.length, 0);
      let total = keys.reduce((n, k) => n + sizeOf(k), 0);
      for (const k of keys) {
        if (Object.keys(siteStorage).length <= STORAGE_MAX_SITES && total <= STORAGE_MAX_TOTAL) break;
        if (k === origin) continue;
        total -= sizeOf(k); delete siteStorage[k];
      }
    }
    // written at most every 30 seconds (and always when Sultan locks or closes)
    if (!storageSaveTimer) storageSaveTimer = setTimeout(() => { storageSaveTimer = null; try { if (vaultKey && mode === 'real') saveVault(); } catch { /* next save */ } }, 30000);
  } catch { /* ignore */ }
});

// History, kept in the vault when "Keep history" is on
ipcMain.handle('history:keep', (e, list) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return false;
  const next = settings.keepHistory && Array.isArray(list)
    ? list.filter((h) => { if (!h || !isWebUrl(String(h.url))) return false; try { return !forgetSite(new URL(String(h.url)).hostname); } catch { return false; } }).slice(0, 2000).map((h) => ({ url: String(h.url).slice(0, 2000), title: String(h.title || '').slice(0, 200), at: Number(h.at) || Date.now() }))
    : [];
  if (JSON.stringify(next) === JSON.stringify(keptHistory)) return true;
  keptHistory = next;
  saveVault();
  return true;
});

function wipeSession() {
  const run = wiping = eraseSession().finally(() => { if (wiping === run) wiping = null; });
  return run;
}
async function eraseSession() {
  const ses = session.fromPartition(PARTITION);
  try {
    if (extensions) return await extensions.wipeSites(); // the extensions' own storage stays

    await ses.clearStorageData();
    await ses.clearCache();
    await ses.clearAuthCache();
  } catch { /* ignore */ }
}

/* ad-hiding.js: hides the boxes ads leave behind */
require('./ad-hiding')(ctx);

/* private-videos.js: private videos: encrypted, and playable only in Sultan */
const { registerVideoProtocol } = require('./private-videos')(ctx);

/* ====================== hotkeys (work even while a page has focus) ====================== */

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
  if (name === 'fullscreen' && mainWin && !mainWin.isDestroyed()) {
    event.preventDefault();
    mainWin.setFullScreen(!mainWin.isFullScreen());
    return;
  }
  if (name && mainWin && !mainWin.isDestroyed()) {
    event.preventDefault();
    mainWin.webContents.send('hotkey', name);
  }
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
    if (!used && mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('hotkey', name);
  };
  entry.settle = settle; entry.timer = setTimeout(settle, 400);
  keysAtPage.push(entry);
}
ipcMain.on('page-key', (e, code, used) => { const entry = keysAtPage.find((x) => x.id === e.sender.id && x.code === code); if (entry) entry.settle(!!used); });

/* ====================== windows ====================== */

function createLockWindow(starting = false) {
  lockWin = new BrowserWindow({
    ...room(420, 540),
    resizable: false,
    maximizable: false,
    title: titleNow(),
    icon: iconNow(),
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged || app.getVersion() === '99.0.0', // nobody looks into Sultan's own windows; pages have theirs (F12)
    },
  });
  lockWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  lockWin.webContents.on('will-navigate', (e) => e.preventDefault());
  applyIdentity(lockWin);
  lockWin.setContentProtection(!!settings.captureProtection);
  lockWin.on('page-title-updated', (e) => e.preventDefault());
  // The swords greet you once per start, never after locking, and never when Sultan passes for something else
  const swords = starting && settings.startupSwords && !settings.disguise;
  lockWin.loadFile(path.join(__dirname, 'lock.html'), swords ? { query: { swords: String(settings.uiSoundVolume) } } : {});
  lockWin.on('closed', () => { lockWin = null; });
}

// Remember the window size and position (only if it is still on a connected screen)
function savedBounds() {
  const b = settings.windowBounds;
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null;
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x + 100 <= a.x + a.width && b.y + 60 <= a.y + a.height && b.x + b.width - 100 >= a.x && b.y >= a.y - 20;
  });
  if (!visible) return null;
  // The screen may be smaller than last time (a laptop without its monitor): all of the window has to fit, its buttons above all
  const a = screen.getDisplayMatching(b).workArea, width = Math.min(b.width, a.width), height = Math.min(b.height, a.height), within = (v, from, size, whole) => Math.max(from, Math.min(v, from + whole - size));
  return a.width >= b.width && a.height >= b.height && b.x + b.width <= a.x + a.width + 100 ? b : { ...b, width, height, x: within(b.x, a.x, width, a.width), y: within(b.y, a.y, height, a.height) };
}

function saveBounds() {
  if (!mainWin || mainWin.isDestroyed() || mainWin.isFullScreen() || mainWin.isMinimized()) return;
  settings.windowBounds = { ...mainWin.getNormalBounds(), maximized: mainWin.isMaximized() };
  saveSettings();
}

// See-through, so the light of the top bar shows behind the window buttons
let shellLook = 'trace';
const windowButtons = () => ({ color: bossActive ? '#185abd' : '#00000000', symbolColor: bossActive ? '#ffffff' : shellLook === 'light' ? '#171b2a' : '#d9d4e4', height: 40 });

// The light follows the mouse everywhere in the window. Pages and the empty part of the title bar don't report
// the mouse to the shell, so its position is read here: only while Sultan is in front, and it goes nowhere else.
let cursorTimer = null;
let lightFollows = false;
function followCursor(on = lightFollows || !!(mainWin && !mainWin.isDestroyed() && mainWin.isFullScreen())) {
  clearInterval(cursorTimer);
  cursorTimer = null;
  if (!on) return;
  let last = '';
  cursorTimer = setInterval(() => {
    if (!mainWin || mainWin.isDestroyed()) return followCursor(false);
    if (!mainWin.isFocused() || bossActive) return;
    const p = screen.getCursorScreenPoint(), b = mainWin.getContentBounds();
    const at = { x: p.x - b.x, y: p.y - b.y };
    const inside = at.x >= 0 && at.y >= 0 && at.x < b.width && at.y < b.height;
    const now = inside ? at.x + ',' + at.y : '';
    if (now === last) return;
    last = now;
    mainWin.webContents.send('cursor', inside ? at : null);
  }, 33);
}
ipcMain.on('shell-look', (e, look, follow) => {
  if (!mainWin || mainWin.isDestroyed() || e.sender !== mainWin.webContents) return;
  shellLook = look === 'light' || look === 'trace' ? look : 'dark';
  try { mainWin.setTitleBarOverlay(windowButtons()); } catch { /* not on this system */ }
  lightFollows = follow === true;
  followCursor();
});

// A small screen with large scaling has less room than Sultan likes: then it takes what there is
const room = (width, height) => { const a = screen.getPrimaryDisplay().workAreaSize; return { width: Math.min(width, a.width), height: Math.min(height, a.height) }; };
function createMainWindow() {
  const bounds = savedBounds(), least = room(860, 520);
  mainWin = new BrowserWindow({
    ...(bounds ? { width: bounds.width, height: bounds.height } : room(1280, 800)),
    ...(bounds ? { x: bounds.x, y: bounds.y } : {}),
    minWidth: least.width,
    minHeight: least.height,
    title: titleNow(),
    icon: iconNow(),
    backgroundColor: '#000000',
    titleBarStyle: 'hidden',
    titleBarOverlay: windowButtons(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: true,
      spellcheck: false,
      devTools: !app.isPackaged || app.getVersion() === '99.0.0', // nobody looks into Sultan's own windows; pages have theirs (F12)
    },
  });
  if (bounds && bounds.maximized) mainWin.maximize();
  applyIdentity(mainWin);
  mainWin.setContentProtection(!!settings.captureProtection);
  mainWin.on('page-title-updated', (e) => e.preventDefault());
  mainWin.on('close', saveBounds);
  mainWin.on('close', (e) => { if (downloadsRunning(() => app.quit())) e.preventDefault(); });
  mainWin.on('query-session-end', () => { closeAnyway = true; }); // Windows is shutting down: nothing to ask
  // The browser window itself never opens new windows or leaves its own page:
  // anything like that would run outside the private, ad-blocked session
  mainWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWin.webContents.on('will-navigate', (e) => e.preventDefault());
  mainWin.loadFile(path.join(__dirname, 'index.html'));

  mainWin.webContents.on('before-input-event', hotkeyHandler);
  mainWin.on('focus', () => { clipEnter(); mainWin.webContents.send('win-focus', true); });
  // F11: the bars slide away and come back when the mouse touches the edge
  for (const [event, full] of [['enter-full-screen', true], ['leave-full-screen', false]]) mainWin.on(event, () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    mainWin.webContents.send('full-screen', full);
    followCursor(full || lightFollows);
  });
  // If Sultan's own window crashes, it never stays open half-broken: it locks (wiping the session as usual),
  // and the lock screen comes back so you can carry on
  mainWin.webContents.on('render-process-gone', (_e, details) => {
    if (details && details.reason === 'clean-exit') return;
    console.error('Sultan window stopped (' + (details && details.reason) + '): locking');
    setImmediate(() => { lockNow({ crashed: true }).catch(() => {}); });
  });
  // The back/forward buttons on the side of many mice (Windows and Linux report them as "app commands")
  mainWin.on('app-command', (_e, cmd) => {
    if (!mainWin || mainWin.isDestroyed()) return;
    if (cmd === 'browser-backward') mainWin.webContents.send('hotkey', 'back');
    else if (cmd === 'browser-forward') mainWin.webContents.send('hotkey', 'forward');
  });
  mainWin.on('blur', () => {
    clipLeave();
    // Moving to one of Sultan's own sign-in windows isn't leaving Sultan: no blur, no mute
    setTimeout(() => {
      if (!mainWin || mainWin.isDestroyed() || mainWin.isFocused()) return;
      const f = BrowserWindow.getFocusedWindow();
      if (f && signInWins.has(f)) return;
      mainWin.webContents.send('win-focus', false);
    }, 60);
  });
  mainWin.on('minimize', () => { if (settings.lockOnMinimize && mode === 'real') setImmediate(lockNow); });
  clipEnter(); // a new window opens in front

  // Locked-down webviews: no node, no preloads, our private partition only.
  mainWin.webContents.on('will-attach-webview', (_e, webPreferences, params) => {
    // The only script pages ever get is ours (login autofill); it exposes nothing to the page itself
    webPreferences.preload = path.join(__dirname, 'guest-preload.js');
    webPreferences.spellcheck = !!settings.spellcheck; // dictionaries come from Google once; what you type stays here
    webPreferences.plugins = true; // Chrome's own PDF viewer: PDFs open in the tab instead of downloading
    webPreferences.nodeIntegration = false;
    // Sultan's page script also runs inside frames (embedded players): uBlock's anti-ad scripts, the browser
    // identity and the pop-out button reach them too. Node stays off everywhere; the frames are sandboxed.
    webPreferences.nodeIntegrationInSubFrames = true;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.webviewTag = false;
    webPreferences.transparent = false; // pages without a background of their own are white, as in every browser
    params.partition = PARTITION;
  });

  mainWin.on('closed', () => { mainWin = null; windowReady = false; });
}

async function openAfterAuth() {
  syncSoon();
  if (opening || (mainWin && !mainWin.isDestroyed())) return;
  opening = true;
  try {
    // Give the ad-block lists a few seconds to finish loading (first run downloads them)
    // All at the same time, each with its own limit, so a slow one never adds to the others
    const upTo = (ms, what) => Promise.race([Promise.resolve(what).catch(() => {}), new Promise((r) => setTimeout(r, ms))]);
    signInsBack = bringSignInsBack();
    await Promise.all([
      upTo(8000, blockerReady),
      upTo(4000, signInsBack), // you're still signed in to your sites
      upTo(3000, widevineReady), // Netflix & co. can play straight away
      extensions && mode === 'real' ? upTo(8000, extensions.start()) : null,
    ]);
    applyOwnRules();
    startKeepTimer();
    exportSession = mode === 'real' && vaultKey ? Symbol() : null;
    unlocked = exportSession && Symbol();
    createMainWindow();
    remindIfEngineOld();
    tellUpdateReady();
    tellKeysTaken();
    if (lockWin) lockWin.close();
  } finally {
    opening = false;
  }
}

/* ---- clipboard: forget what you copied in Sultan when it locks ---- */
// Only clears it when the clipboard was changed while Sultan was in front, and nothing
// newer was copied in another app since, so text you copied elsewhere is never lost.
// Works with both clipboard APIs: the newer promise-based one (Electron 44+) and the older one.
async function clipSig() {
  try {
    if (typeof clipboard.availableFormats === 'function') {
      return clipboard.availableFormats().join(',') + '|' + clipboard.readText() + '|' + JSON.stringify(clipboard.readImage().getSize());
    }
    const parts = [];
    for (const item of await clipboard.read()) {
      for (const type of item.types) {
        let v = '';
        try {
          const blob = await item.getType(type);
          v = typeof blob === 'string' ? blob : blob && typeof blob.size === 'number' ? blob.size + ':' + (/^text\//.test(type) ? await blob.text() : '') : '';
        } catch { /* type went away */ }
        parts.push(type + '=' + v);
      }
    }
    return parts.join('|');
  } catch { return ''; }
}
// Clipboard checks run one after another, in the order they happened
let clipChain = Promise.resolve();
const clipQueue = (fn) => { clipChain = clipChain.then(fn).catch(() => {}); return clipChain; };
let clipOnEnter = null;   // clipboard when Sultan came to the front
let clipOnLeave = null;   // clipboard when Sultan went to the background, if Sultan changed it
function clipEnter() { clipQueue(async () => { clipOnEnter = await clipSig(); }); }
function clipLeave() {
  clipQueue(async () => {
    const now = await clipSig();
    if (clipOnEnter !== null && now !== clipOnEnter) clipOnLeave = now;
    clipOnEnter = null;
  });
}
function clearSultanClipboard() {
  if (!settings.clearClipboard) return;
  const focused = !!(mainWin && !mainWin.isDestroyed() && mainWin.isFocused()); // decided now, before the window closes
  clipQueue(async () => {
    const now = await clipSig();
    const changedHere = focused ? (clipOnEnter !== null && now !== clipOnEnter) : (clipOnLeave !== null && now === clipOnLeave);
    if (changedHere) { try { clipboard.clear(); } catch { /* nothing to clear */ } }
    clipOnEnter = null;
    clipOnLeave = null;
  });
}

function flushVideoPrefs() {
  if (videoPrefsTimer) { clearTimeout(videoPrefsTimer); videoPrefsTimer = null; saveVault(); }
  if (positionTimer) { clearTimeout(positionTimer); positionTimer = null; saveVault(); } // private video positions
}

// Remembers your tabs for next time (only with the switch on; the panic key never does)
function rememberTabs(panic) {
  if (mode !== 'real' || !vaultKey) return;
  const next = !panic && settings.restoreTabs ? openTabs.slice(0, TABS_KEPT) : [];
  if (JSON.stringify(next) === JSON.stringify(lastTabs)) return;
  lastTabs = next;
  saveVault();
}

async function lockNow(opts = {}) {
  unlocked = null;
  exportSession = null; // Stop exports before the first await, including during sign-in persistence.
  // the panic key hides Sultan at once, before anything else happens
  if (opts.panic && mainWin && !mainWin.isDestroyed()) { try { mainWin.hide(); } catch { /* closing */ } }
  closeSignInWindows();
  clearTimeout(keepSoonTimer); keepSoonTimer = null;
  if (storageSaveTimer) { clearTimeout(storageSaveTimer); storageSaveTimer = null; try { saveVault(); } catch { /* best effort */ } }
  await Promise.race([keepSignIns().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]); // before the key is forgotten and the session wiped (never holds up a panic lock)
  strictBypass.clear(); strictBlocked.clear(); asks.forget(); trail.forget(); mayChange.clear(); wantsChange.clear(); keptPrograms.clear(); refusedPrograms.clear();
  httpAllowed.clear(); certAllowed.clear(); certSeen.clear(); httpsUpgraded.clear(); fpSecret = crypto.randomBytes(32);
  for (const [id, p] of pendingPerms) { pendingPerms.delete(id); clearTimeout(p.timer); try { p.cb(false); } catch { /* gone */ } }
  clearTimeout(tabSaveTimer); tabSaveTimer = null;
  // Saving can fail (a full disk). Whatever happens here, the key must go and the window must close.
  for (const last of [flushVideoPrefs, () => rememberTabs(!!opts.panic)]) try { last(); } catch (e) { console.error('Not saved while locking:', e.message); }
  openTabs = [];
  try { app.clearRecentDocuments(); } catch { /* not on this system */ } // Windows jump list: no recent files
  clearSultanClipboard();
  // Open the lock window first so the app never has zero windows (which would quit it)
  bossActive = false;
  mode = 'real';
  if (vaultKey) vaultKey.fill(0); // overwritten, not only let go of
  vaultKey = null;
  syncData = null;
  dialPicTaken.clear();
  favorites = [];
  logins = [];
  watchLater = [];
  videoPrefs = {};
  ownRules = []; applyOwnRules();
  lastTabs = [];
  pinnedTabs = [];
  sidePanels = [];
  myWallpaper = '';
  workspaceList = [];
  siteCookies = [];
  keptHistory = [];
  siteStorage = {};
  privateVideos = []; autofillData = { addresses: [], cards: [] };
  trCache.clear();
  if (extensions) extensions.stop();
  if (!lockWin) createLockWindow();
  if (mainWin) { try { saveBounds(); } catch { /* only its place */ } mainWin.destroy(); mainWin = null; }
  faviconCache.clear();
  downloads.clear();
  applyIdentity(lockWin);
  await wipeSession();
  cleanMemory();
}
// Lets go of what was open right after a lock, not whenever the engine happens to clean up. This lowers the number of copies
// but is no guarantee: measured, a few stay in released memory until something else is written there. Only quitting ends that.
function cleanMemory() {
  try {
    require('v8').setFlagsFromString('--expose-gc');
    const gc = require('vm').runInNewContext('gc');
    setTimeout(() => { try { gc(); gc(); } catch { /* not in this engine */ } }, 300);
  } catch { /* not in this engine */ }
}

function toggleBoss() {
  if (!mainWin || mainWin.isDestroyed()) return;
  bossActive = !bossActive;
  if (bossActive && exportSession) exportSession = Symbol();
  applyIdentity(mainWin);
  try {
    mainWin.setTitleBarOverlay(windowButtons());
  } catch { /* not supported */ }
  mainWin.webContents.send('boss', bossActive);
  // An open sign-in window would give the game away: hide it with the boss page, bring it back after
  for (const w of signInWins) { try { if (!w.isDestroyed()) { if (bossActive) w.hide(); else w.show(); } } catch { /* gone */ } }
}

/* ====================== watch later ====================== */

// Saved in the encrypted vault (memory only in the decoy browser)
function addWatchLater(url, title) {
  if (!isWebUrl(url)) return false;
  const clean = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  let host = url;
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* keep */ }
  watchLater = watchLater.filter((w) => w.url !== url);
  watchLater.unshift({ title: clean || host, url, added: Date.now() });
  watchLater = watchLater.slice(0, 500);
  saveVault();
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('later-changed', watchLater);
    mainWin.webContents.send('toast', T('Watch later') + ': ' + watchLater[0].title.slice(0, 60));
  }
  return true;
}

/* page-menu.js: the right-click menu of pages, and "Hide this element" */
const { isWebUrl, applyUserHides, tidyHistory, showPageMenu } = require('./page-menu')(ctx);

/* page-guard.js: what a page may do with its tab: the redirect guard, pop-ups and sign-in windows */
const { isPage, trail, navIntents, isSignInHost, isSignIn, signInWins, closeSignInWindows, redirectBlocked, recentGesture, sentForms, shownForms, noteForm, asks } = require('./page-guard')(ctx);

/* ====================== IPC ====================== */

// Every call is checked against the window it came from: pages inside tabs can never reach these
// Only Sultan's own page in its own window may ask for your things: not a frame in it, nor anything the window was led to
const ownSender = (e, win, page) => {
  if (!win || win.isDestroyed() || e.sender !== win.webContents) return false;
  const f = e.senderFrame; // null once the page is gone
  if (!f) return true;
  return f === win.webContents.mainFrame && ownPage(f.url) === page;
};
const fromUI = (e) => ownSender(e, mainWin, 'index.html');
const fromLock = (e) => ownSender(e, lockWin, 'lock.html');
const loginsAllowed = (e) => fromUI(e) && mode === 'real' && !!vaultKey && !!unlocked; // (not any more once a lock has begun)

ipcMain.handle('auth:state', (e) => {
  if (!fromLock(e)) return { hasPassword: true };
  const auth = readAuth();
  return { hasPassword: !!auth, recovery: !!(auth && auth.recovery), remaining: attemptsLeft(), panicKey: validKey(settings.panicKey) ? settings.panicKey : LOCK_KEY };
});

ipcMain.handle('auth:setup', (e, password) => {
  if (!fromLock(e)) return { ok: false, error: 'Not available.' };
  if (readAuth()) return { ok: false, error: 'Password already set.' };
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return { ok: false, error: 'Use at least 10 characters.' };
  const key = crypto.randomBytes(32);
  // A vault whose key file is gone can't be opened with a new password. Set aside, or nothing new would ever be saved over it.
  for (const f of ['vault.bin', 'vault.prev.bin', 'vault.bin.tmp']) try { if (fs.existsSync(userFile(f))) replaceFile(userFile(f), userFile('vault.damaged-' + Date.now() + f.length + '.bin')); } catch { /* reported when it is opened */ }
  writeAuth(passwordRecord(password, key));
  writeFailures(0);
  mode = 'real';
  vaultKey = key;
  loadVault();
  openAfterAuth();
  return { ok: true };
});

ipcMain.handle('auth:verify', (e, password) => verifyLock(e, password).catch((err) => {
  if (err.noMemory) return { ok: false, error: 'There isn\'t enough free memory to check the password. Close some apps and try again.' };
  throw err;
}));
async function verifyLock(e, password) {
  if (!fromLock(e) || opening) return { ok: false, error: '' };
  const pw = String(password);
  await attemptDelay();
  const auth = readAuth();
  if (!auth) return { ok: false, error: 'No password set.' };

  let ahead = {};
  try { ahead = await stretchAhead(pw, auth); } catch { /* damaged record: judged below */ }
  if (matches(auth, pw, ahead.hash)) {
    let key;
    if (auth.wrap) {
      key = (ahead.lock && auth.wrap1 && unwrapKey(auth.wrap1, ahead.lock)) || unwrapKey(auth.wrap, ahead.key || deriveVaultKey(pw, auth));
      if (!key) return { ok: false, error: 'Sultan\'s key file is damaged, so your favorites and logins can\'t be opened.' };
      // Same vault key, locked again with the current cost. If this can't be saved, the old record still works.
      if (auth.n !== KDF_N) { try { writeAuth({ ...auth, ...passwordRecord(pw, key) }); } catch { /* next unlock */ } }
      else if (ahead.lock && !(auth.wrap1 && unwrapKey(auth.wrap1, ahead.lock))) { try { writeAuth({ ...auth, wrap1: wrapKey(key, ahead.lock) }); } catch { /* next unlock */ } } // from an older Sultan: quicker from now on
    } else {
      // Older Sultan: the vault was locked straight with the password. Keep that key and store it locked.
      if (!auth.vaultSalt) auth.vaultSalt = crypto.randomBytes(16).toString('hex');
      key = deriveVaultKey(pw, auth);
      writeAuth({ ...auth, ...passwordRecord(pw, key) });
    }
    noteIntrusion();
    try { keyFile.repair(userFile('auth.json'), writeFileSafe); } catch { /* next unlock */ }
    writeFailures(0);
    mode = 'real';
    vaultKey = key;
    loadVault();
    openAfterAuth();
    return { ok: true };
  }

  if (auth.duress && matches(auth.duress, pw, ahead.duress)) {
    if (auth.duress.n !== KDF_N) { try { writeAuth({ ...auth, duress: makeRecord(pw) }); } catch { /* next unlock */ } }
    writeFailures(0); // looks exactly like a normal unlock
    mode = 'decoy';
    vaultKey = null;
    favorites = DECOY_FAVORITES.map((f) => ({ ...f }));
    watchLater = [];
    videoPrefs = {};
    privateVideos = []; autofillData = { addresses: [], cards: [] };
    logins = [];
    openAfterAuth();
    return { ok: true };
  }

  return registerFailure('Wrong password.');
}

// Forgotten password: your recovery key lets you choose a new one
ipcMain.handle('auth:recover', async (e, { key, password } = {}) => {
  if (!fromLock(e) || opening) return { ok: false, error: '' };
  const auth = readAuth();
  if (!auth || !auth.recovery) return { ok: false, error: 'No recovery key has been created.' };
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return { ok: false, error: 'Use at least 10 characters for the new password.' };
  if (normalizeRecoveryKey(key).length !== 32) return { ok: false, error: 'A recovery key is 32 letters and numbers. Check you typed all of it.' };
  await attemptDelay();
  const vk = unwrapKey(auth.recovery.wrap, recoveryKek(key, auth.recovery.salt));
  if (!vk) return registerFailure('That recovery key is wrong.');
  if (auth.duress && matches(auth.duress, password)) return { ok: false, error: 'That is your decoy password. Choose a different one.' };
  writeAuth({ ...auth, ...passwordRecord(password, vk) });
  noteIntrusion();
  writeFailures(0);
  mode = 'real';
  vaultKey = vk;
  loadVault();
  openAfterAuth();
  return { ok: true };
});

/* ---- recovery key (Settings, only while unlocked) ---- */
ipcMain.handle('recovery:create', (e) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { ok: false, error: 'Not available.' };
  const auth = readAuth();
  if (!auth) return { ok: false, error: 'No password set.' };
  const { key, record } = newRecovery(vaultKey);
  auth.recovery = record; // a new key replaces the old one, which stops working
  writeAuth(auth);
  return { ok: true, key: key.match(/.{4}/g).join('-') };
});
ipcMain.handle('recovery:remove', (e) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { ok: false };
  const auth = readAuth();
  if (auth) { delete auth.recovery; writeAuth(auth); }
  return { ok: true };
});

// The decoy browser gets a fresh Sultan's settings: your own search engine or toolbar would show that there is another one
const DECOY_KEEPS = ['language', 'langV', 'animations', 'captureProtection', 'blurOnFocusLoss', 'volumeCap', 'panicKey', 'bossKey', 'adblock', 'idleMinutes'];
const shownSettings = () => (mode === 'real' ? settings : { ...DEFAULT_SETTINGS, ...Object.fromEntries(DECOY_KEEPS.map((k) => [k, settings[k]])) });
ipcMain.handle('init', (e) => {
  if (!fromUI(e)) return null;
  const auth = readAuth();
  const restoreTabs = mode === 'real' && settings.restoreTabs ? lastTabs.filter((t) => !t.pinned) : [];
  const pinned = mode === 'real' ? pinnedTabs : [];
  const panels = mode === 'real' ? sidePanels : [];
  const keptHist = mode === 'real' && settings.keepHistory ? keptHistory : [];
  const intrusion = mode === 'real' ? intrusionNote : null;
  intrusionNote = null; // shown once
  const skipTour = !!process.env.SULTAN_SKIP_TOUR; // automated tests only
  return { mode, version: app.getVersion(), partition: PARTITION, extensionsOn: !!extensions && mode === 'real', settings: shownSettings(), favorites, restoreTabs, pinned, panels, workspaces: mode === 'real' ? workspaceList : [], wallpaper: mode === 'real' ? myWallpaper : '', history: keptHist, vaultProblem: mode === 'real' && vaultBroken, intrusion, skipTour, duressSet: mode === 'real' && !!(auth && auth.duress), recoverySet: mode === 'real' && !!(auth && auth.recovery) };
});

ipcMain.handle('settings:set', (e, patch) => {
  if (!fromUI(e) || mode !== 'real' || !patch || typeof patch !== 'object') return shownSettings();
  const beforeLang = settings.language, beforeMotion = settings.animations;
  settings = { ...settings, ...sanitizeSettings(patch) };
  if (settings.animations !== beforeMotion) updateReaderMotion();
  saveSettings();
  if (settings.language !== beforeLang) { refreshTranslator(); initBlocker(); }
  applySettings();
  applySpellcheck();
  // "Keep history" or "Stay signed in" turned off: what was kept is deleted straight away
  if (vaultKey && mode === 'real') {
    let changed = false;
    if (!settings.keepHistory && keptHistory.length) { keptHistory = []; changed = true; }
    if (!settings.keepSignedIn && (siteCookies.length || Object.keys(siteStorage).length)) { siteCookies = []; siteStorage = {}; changed = true; }
    if (changed) { try { saveVault(); } catch { /* next save */ } }
  }
  // Speed-dial pictures turned off: the stored pictures are deleted too
  if (!settings.dialPictures && vaultKey && favorites.some((f) => f.pic)) { for (const f of favorites) delete f.pic; dialPicTaken.clear(); try { saveVault(); } catch { /* next save */ } }
  return settings;
});

ipcMain.handle('duress:set', (e, password) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { ok: false, error: 'Not available.' };
  const auth = readAuth();
  if (!auth) return { ok: false, error: 'No password set.' };
  if (password === '') { delete auth.duress; writeAuth(auth); return { ok: true, cleared: true }; }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return { ok: false, error: 'Use at least 10 characters.' };
  if (matches(auth, password)) return { ok: false, error: 'Must be different from your main password.' };
  auth.duress = makeRecord(password);
  writeAuth(auth);
  return { ok: true };
});

ipcMain.handle('vault:add', (e, fav) => {
  if (!fromUI(e) || !fav) return favorites;
  try {
    const url = new URL(String(fav.url));
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return favorites;
    const previous = favorites.find(f => f.url && (f.url === url.href || bookmarks.address(f.url) === url.href));
    const entry = { ...previous, title: String(fav.title || url.hostname).slice(0, 80), url: url.href };
    if (fav.folderId && favorites.some(f => f.type === 'folder' && f.id === fav.folderId)) entry.folderId = fav.folderId;
    // Keep imported links and folder records when adding another speed dial.
    storeBookmarks([entry, ...favorites.filter(f => f !== previous && f.url !== url.href)]);
  } catch { /* ignore bad input */ }
  return favorites;
});

ipcMain.handle('vault:remove', (e, url) => {
  if (!fromUI(e) || typeof url !== 'string') return favorites;
  favorites = favorites.filter((f) => f.url !== url);
  saveVault();
  return favorites;
});

/* saved-logins.js: importing bookmarks, and the saved logins */
const { bookmarks, storeBookmarks, savedGroup, faviconCache, originOf } = require('./saved-logins')(ctx);

/* ---- open tabs (for "Reopen my tabs") ---- */
ipcMain.on('tabs:report', (e, list) => {
  if (!fromUI(e) || mode !== 'real' || !Array.isArray(list)) return;
  // Pins reopen separately. Reserve the final slot for a later active tab.
  const regular = list.filter(t => t && !t.pinned && isWebUrl(String(t.url)));
  const selected = regular.findIndex(t => t.active);
  const kept = regular.slice(0, TABS_KEPT);
  if (selected >= kept.length) kept[kept.length - 1] = regular[selected];
  openTabs = kept.map(t => ({
    url: String(t.url), title: String(t.title || '').slice(0, 140), active: !!t.active,
    pinned: false, group: savedGroup(t.group), ws: Number.isInteger(t.ws) ? t.ws : 0, ...(t.tabMuted === true ? { tabMuted: true } : {}),
  }));
  // Kept while you browse too, so a power cut or a crash can't lose them
  if (settings.restoreTabs && !tabSaveTimer) tabSaveTimer = setTimeout(() => { tabSaveTimer = null; rememberTabs(false); }, Number(process.env.SULTAN_TAB_SAVE) || TAB_SAVE_MS);
});
// Tab previews: a small picture of a tab's page, made in memory only (never saved)
ipcMain.handle('tab:preview', async (e, wcId) => {
  if (!fromUI(e) || (!settings.tabPreviews && !settings.dialPictures)) return null;
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return null;
  try {
    const img = await wc.capturePage();
    if (!img || img.isEmpty()) return null;
    keepDialPicture(wc, img);
    return settings.tabPreviews ? 'data:image/jpeg;base64,' + img.resize({ width: 288, quality: 'good' }).toJPEG(85).toString('base64') : null;
  } catch { return null; }
});
// Speed-dial pictures (like Opera GX): while a favorite's site is in front, its picture is kept with that favorite
// in your encrypted vault, refreshed at most once per unlock. The decoy browser never keeps any.
const dialPicTaken = new Set();
let dialSaveTimer = null;
function keepDialPicture(wc, img) {
  if (!settings.dialPictures || mode !== 'real' || !vaultKey || wc.isLoading()) return;
  let host;
  try { const u = new URL(wc.getURL()); if (!/^https?:$/.test(u.protocol)) return; host = u.hostname.replace(/^www\./, ''); } catch { return; }
  const fav = favorites.filter(f => f.url).slice(0, 12).find((f) => { try { return new URL(f.url).hostname.replace(/^www\./, '') === host; } catch { return false; } });
  if (!fav || dialPicTaken.has(fav.url)) return;
  const size = img.getSize();
  if (size.width < 200 || size.height < 120) return;
  // a 16:10 picture from the top of the page, the shape of a speed-dial card
  const h = Math.min(size.height, Math.round(size.width * 0.625));
  const pic = img.crop({ x: 0, y: 0, width: size.width, height: h }).resize({ width: 420, quality: 'good' }).toJPEG(72);
  if (!pic || pic.length > 120000) return;
  dialPicTaken.add(fav.url);
  fav.pic = 'data:image/jpeg;base64,' + pic.toString('base64');
  clearTimeout(dialSaveTimer);
  dialSaveTimer = setTimeout(() => { try { if (vaultKey) saveVault(); } catch { /* next save keeps it */ } }, 1500);
}
// The Sultan start page asks for the pictures (only Sultan's own start page gets them)
ipcMain.handle('start:pictures', (e) => {
  try {
    if (e.sender.getType() !== 'webview' || mode !== 'real' || !settings.dialPictures) return [];
    if (ownPage(e.sender.getURL()) !== 'start.html') return [];
  } catch { return []; }
  return favorites.filter(f => f.url).slice(0, 12).filter((f) => typeof f.pic === 'string' && f.pic.startsWith('data:image/jpeg;base64,')).map((f) => ({ url: f.url, pic: f.pic }));
});
ipcMain.handle('start:wallpaper', (e) => {
  try {
    if (e.sender.getType() !== 'webview' || mode !== 'real' || settings.wallpaper !== 'mine') return '';
    if (ownPage(e.sender.getURL()) !== 'start.html') return '';
  } catch { return ''; }
  return myWallpaper;
});
// Sidebar web panels: kept with your vault (the decoy browser never keeps any)
ipcMain.handle('panels:set', (e, list) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey || !Array.isArray(list)) return false;
  const next = list.filter((t) => t && isWebUrl(String(t.url))).slice(0, 8)
    .map((t) => ({ url: String(t.url), title: String(t.title || '').slice(0, 80) }));
  if (JSON.stringify(next) === JSON.stringify(sidePanels)) return true;
  sidePanels = next;
  saveVault();
  return true;
});
// Pinned tabs: kept with your vault (the decoy browser never keeps any)
ipcMain.handle('pins:set', (e, list) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey || !Array.isArray(list)) return false;
  const next = list.filter((t) => t && isWebUrl(String(t.url))).slice(0, 20)
    .map((t) => ({ url: String(t.url), title: String(t.title || '').slice(0, 140) }));
  if (JSON.stringify(next) === JSON.stringify(pinnedTabs)) return true;
  pinnedTabs = next;
  saveVault();
  return true;
});

/* ---- panic and boss keys (work from any app; you can choose them) ---- */
// Accepts things like "CommandOrControl+Shift+X" or "Alt+F9": at least Ctrl or Alt, then one key
const KEY_RE = /^((CommandOrControl|Control|Alt|Shift)\+){1,3}([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Delete|Insert|Home|End|PageUp|PageDown|Escape|Backspace|`|-|=|\[|\]|;|'|,|\.|\/)$/;
function validKey(k) { return typeof k === 'string' && KEY_RE.test(k) && /(CommandOrControl|Control|Alt)\+/.test(k); }
let keysTaken = []; // panic and boss key, when another program holds them
function tellKeysTaken() {
  if (keysTaken.length) registerGlobalKeys(); // it may have been closed since
  if (keysTaken.length && mainWin && !mainWin.isDestroyed()) mainWin.webContents.once('did-finish-load', () => setTimeout(() => notify(keysTaken.join(', ').replace(/CommandOrControl|CmdOrCtrl|Control/g, 'Ctrl') + ': ' + T('Another app is already using that key. Pick a different one.')), 1500));
}
function registerGlobalKeys() {
  globalShortcut.unregisterAll();
  const panic = validKey(settings.panicKey) ? settings.panicKey : LOCK_KEY;
  const boss = validKey(settings.bossKey) ? settings.bossKey : BOSS_KEY;
  let okPanic = false; let okBoss = false;
  try { okPanic = globalShortcut.register(panic, () => lockNow({ panic: true })); } catch { /* bad key */ } // panic: wipe and lock (and forget open tabs)
  try { okBoss = globalShortcut.register(boss, () => toggleBoss()); } catch { /* bad key */ }             // boss key: decoy page + mute
  mediaKeys();
  keysTaken = [okPanic ? '' : panic, okBoss ? '' : boss].filter(Boolean);
  return { okPanic, okBoss };
}
// Play, pause and skip on your keyboard or headphones, for the tab that last played something. The engine can do this
// too, but would show the title and picture of your video in Windows' own volume display. Sultan holds the keys only
// while there is something to control, so other players keep theirs.
const MEDIA_KEYS = { MediaPlayPause: 'playpause', MediaNextTrack: 'nexttrack', MediaPreviousTrack: 'previoustrack', MediaStop: 'stop' };
let mediaTab = null, mediaTimer = null;
function mediaKeys() {
  const on = !!mediaTab && !mediaTab.isDestroyed();
  for (const [key, action] of Object.entries(MEDIA_KEYS)) {
    try {
      if (!on) globalShortcut.unregister(key);
      else if (!globalShortcut.isRegistered(key)) globalShortcut.register(key, () => { if (!bossActive && mediaTab && !mediaTab.isDestroyed()) for (const f of mediaTab.mainFrame.framesInSubtree) try { f.send('media-key', action); } catch { /* frame gone */ } });
    } catch { /* another program has it */ }
  }
}
function watchMedia(contents) {
  const drop = () => { if (mediaTab === contents) { mediaTab = null; mediaKeys(); } };
  contents.on('media-started-playing', () => { clearTimeout(mediaTimer); if (mediaTab !== contents) { mediaTab = contents; mediaKeys(); } });
  contents.on('media-paused', () => { if (mediaTab === contents) { clearTimeout(mediaTimer); mediaTimer = setTimeout(drop, 15 * 60000); } });
  contents.on('did-navigate', drop);
  contents.on('audio-state-changed', (e) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('tab-audible', contents.id, e.audible); });
  contents.once('destroyed', drop);
}
// While you press a new key in Settings, the current ones are switched off so they don't fire
ipcMain.handle('keys:pause', (e, paused) => { if (fromUI(e)) { if (paused) globalShortcut.unregisterAll(); else registerGlobalKeys(); } });
ipcMain.handle('keys:set', (e, which, key) => {
  if (!fromUI(e) || mode !== 'real' || !['panicKey', 'bossKey'].includes(which)) return { ok: false, error: 'Not available.' };
  const next = key === 'default' ? (which === 'panicKey' ? LOCK_KEY : BOSS_KEY) : String(key || '');
  if (!validKey(next)) return { ok: false, error: 'Use Ctrl or Alt with one other key.' };
  const other = which === 'panicKey' ? settings.bossKey : settings.panicKey;
  if (next === other) return { ok: false, error: 'That’s already your ' + (which === 'panicKey' ? 'boss key' : 'panic key') + '.' };
  const before = settings[which];
  settings[which] = next;
  const r = registerGlobalKeys();
  if (!(which === 'panicKey' ? r.okPanic : r.okBoss)) {
    settings[which] = before;
    registerGlobalKeys();
    return { ok: false, error: 'Another app is already using that key. Pick a different one.' };
  }
  saveSettings();
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('settings', shownSettings());
  return { ok: true, key: next };
});

/* ---- about + engine age ---- */
// Chromium ships a new major version every 4 weeks (138 was 24 June 2025), so the version tells us
// roughly how old Sultan's engine is, without going online.
function engineAgeDays(chromeVersion, now = Date.now()) {
  const major = parseInt(String(chromeVersion || ''), 10);
  if (!Number.isFinite(major) || major < 100) return 0;
  const released = Date.UTC(2025, 5, 24) + (major - 138) * 28 * 86400000;
  return Math.max(0, Math.floor((now - released) / 86400000));
}
const ENGINE_OLD_DAYS = 150; // Electron supports only its 3 newest versions (about 24 weeks)
ipcMain.handle('app:about', (e) => (fromUI(e) ? {
  version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
  ageDays: engineAgeDays(process.versions.chrome), old: engineAgeDays(process.versions.chrome) > ENGINE_OLD_DAYS,
} : null));
// Once every 2 weeks at most, after unlocking, if the engine is getting old
/* ====================== automatic updates ====================== */
// Only the installed Sultan updates itself (not `npm start`). New versions come from the GitHub
// releases of OnTheOppBlockz/sultan-browser: downloaded quietly, installed when Sultan restarts or quits.
let updater = null;
let updateReady = null; // version waiting to be installed
function setupUpdater() {
  if (process.env.SULTAN_FAKE_UPDATE) { updateReady = process.env.SULTAN_FAKE_UPDATE; return; } // tests only
  if (!app.isPackaged || updater) return;
  try { updater = require('electron-updater').autoUpdater; } catch { return; }
  // The updater would send GitHub a number that stays the same for this PC for good (made for releases that go out bit by bit,
  // which Sultan doesn't use). Nobody needs it: every check gets the same empty one, and the saved number goes.
  updater.getOrCreateStagingUserId = async () => '00000000-0000-0000-0000-000000000000';
  fs.rm(userFile('.updaterId'), { force: true }, () => {});
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowDowngrade = false;
  updater.logger = null;
  const genuine = require('./update-check').guard(updater, require('./package.json').updateKeys);
  updater.on('update-downloaded', async (info) => { if (!(await genuine(info))) return; updateReady = info.version; tellUpdateReady(); });
  updater.on('error', () => { /* offline or GitHub unreachable: try again later */ });
  const check = () => { if (settings.autoUpdate) updater.checkForUpdates().catch(() => {}); };
  setTimeout(check, 15000);
  setInterval(check, 4 * 3600 * 1000);
}
// The notice only shows in the real browser: the decoy never mentions Sultan
function tellUpdateReady() {
  if (updateReady && mode === 'real' && vaultKey && mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('update-ready', updateReady);
}
// "Reload page" on a frozen tab: end its stuck page process; the window then loads the page again
ipcMain.on('tab:rest', (e, wcId) => {
  const wc = fromUI(e) && webContents.fromId(Number(wcId));
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return;
  for (const f of wc.mainFrame.framesInSubtree) { try { f.send('rest'); } catch { /* frame gone */ } }
});
ipcMain.handle('tab:end-hung', (e, wcId) => {
  if (!fromUI(e)) return false;
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return false;
  try { wc.forcefullyCrashRenderer(); return true; } catch { return false; }
});
// Closing Sultan in the middle of a download asks first; `go` is what to do after a yes
let closeAnyway = false, closeAsked = false;
function downloadsRunning(go) {
  if (closeAnyway || bossActive || !mainWin || mainWin.isDestroyed()) return false;
  if (![...downloads.values()].some((d) => typeof d.getState === 'function' && d.getState() === 'progressing')) return false;
  if (closeAsked) return true;
  closeAsked = true;
  asks.closeAnyway().then((yes) => { closeAsked = false; if (yes) { closeAnyway = true; go(); } });
  return true;
}
ipcMain.handle('update:state', (e) => (fromUI(e) && mode === 'real' && vaultKey ? updateReady : null));
ipcMain.handle('update:install', (e) => {
  if (!fromUI(e) || !updater || !updateReady) return false;
  const install = () => setImmediate(() => { try { updater.quitAndInstall(true, true); } catch { /* ignore */ } });
  if (!downloadsRunning(install)) install();
  return true;
});

function remindIfEngineOld() {
  const age = engineAgeDays(process.versions.chrome);
  if (age <= ENGINE_OLD_DAYS || mode !== 'real') return;
  if (Date.now() - (Number(settings.engineReminded) || 0) < 14 * 86400000) return;
  settings.engineReminded = Date.now();
  saveSettings();
  const months = Math.round(age / 30);
  setTimeout(() => notify('Sultan\u2019s engine is about ' + months + ' months old. It needs a Sultan update with a newer engine for the latest security fixes: see Settings > About.'), 4000);
}

/* ---- erase everything now (Settings) ---- */
ipcMain.handle('wipe:now', (e, password) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { ok: false, error: 'Not available.' };
  const auth = readAuth();
  if (!auth || !matches(auth, String(password || ''))) return { ok: false, error: 'That isn\u2019t your Sultan password.' };
  wipeEverything();
  setImmediate(async () => {
    await lockNow({ panic: true });
    try { fs.unlinkSync(userFile('settings.json')); } catch { /* not there */ } // closing re-saved the window size
  });
  return { ok: true };
});

/* backup-sync.js: encrypted backups, Chrome extensions, and sync between PCs */
const { startExtensions, syncSoon } = require('./backup-sync')(ctx);

/* ---- remembered video speed / volume per site ---- */
// Keyed by site (example.com), kept in the encrypted vault; the decoy keeps them in memory only
const siteKey = (host) => String(host || '').toLowerCase().replace(/^www\./, '').slice(0, 120);
let videoPrefsTimer = null;
ipcMain.handle('video:pref-get', (e, host) => (fromUI(e) ? videoPrefs[siteKey(host)] || null : null));
ipcMain.handle('video:pref-set', (e, host, pref) => {
  if (!fromUI(e) || !pref || typeof pref !== 'object') return;
  const k = siteKey(host);
  if (!k) return;
  const cur = { ...(videoPrefs[k] || {}) };
  const rate = Number(pref.rate);
  const volume = Number(pref.volume);
  if (Number.isFinite(rate) && rate >= 0.25 && rate <= 4) cur.rate = Math.round(rate * 100) / 100;
  if (Number.isFinite(volume) && volume >= 0 && volume <= 1) cur.volume = Math.round(volume * 100) / 100;
  const zoom = Number(pref.zoom);
  if (Number.isFinite(zoom) && zoom >= 0.5 && zoom <= 3) cur.zoom = Math.round(zoom * 100) / 100;
  storeSitePreferences(k, cur);
});
function storeSitePreferences(k, cur) {
  videoPrefs[k] = cur;
  const keys = Object.keys(videoPrefs);
  if (keys.length > 300) delete videoPrefs[keys[0]];
  clearTimeout(videoPrefsTimer);                 // slider drags send many changes: write once they settle
  videoPrefsTimer = setTimeout(saveVault, 1500);
}
ipcMain.handle('video:pref-clear', (e) => {
  if (!fromUI(e)) return;
  // forgets speed, volume, zoom and reader appearance; sites where you paused blocking or hid elements keep that
  for (const [k, v] of Object.entries(videoPrefs)) {
    const keep = {};
    if (v && v.noBlock) keep.noBlock = true;
    if (v && Array.isArray(v.hide) && v.hide.length) keep.hide = v.hide;
    if (v && v.forget) keep.forget = true;
    if (v && v.outOk) keep.outOk = true;
    if (v && v.adultOk) keep.adultOk = true;
    if (Object.keys(keep).length) videoPrefs[k] = keep; else delete videoPrefs[k];
  }
  saveVault();
});

/* ---- fresh start: clear cookies, cache and logins-in-progress without locking ---- */
ipcMain.handle('session:fresh', async (e) => {
  if (!fromUI(e)) return false;
  for (const wc of webContents.getAllWebContents()) navIntents.delete(wc.id);
  faviconCache.clear();
  await wipeSession();
  // a fresh start signs you out for good: the kept sign-ins go too
  if (mode === 'real' && vaultKey && (siteCookies.length || Object.keys(siteStorage).length)) { siteCookies = []; siteStorage = {}; clearTimeout(storageSaveTimer); storageSaveTimer = null; saveVault(); }
  return true;
});

// Cleaner (Sultan Control): clears just what you picked
ipcMain.handle('cleaner:run', async (e, pick) => {
  if (!fromUI(e) || !pick || typeof pick !== 'object') return false;
  const ses = session.fromPartition(PARTITION);
  try {
    if (pick.cache) { await ses.clearCache(); await ses.clearStorageData({ storages: ['shadercache', 'cachestorage'] }); faviconCache.clear(); }
    if (pick.cookies) { await ses.clearStorageData({ storages: ['cookies'] }); await ses.clearAuthCache(); siteCookies = []; }
    if (pick.storage) { await ses.clearStorageData({ storages: ['localstorage', 'indexdb', 'websql', 'serviceworkers', 'filesystem', 'cachestorage'] }); siteStorage = {}; }
    if ((pick.cookies || pick.storage) && mode === 'real' && vaultKey) { clearTimeout(keepSoonTimer); keepSoonTimer = null; saveVault(); }
  } catch { return false; }
  return true;
});

/* ---- ad blocker: pause on one site ---- */
// Right-click on Back or Forward: the pages this tab has been on. Middle-click opens the nearest one in a new tab.
ipcMain.on('nav-menu', (e, wcId, step, open) => {
  if (!fromUI(e)) return;
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview' || (step !== 1 && step !== -1)) return;
  const nav = wc.navigationHistory, items = [];
  for (let i = nav.getActiveIndex() + step; i >= 0 && i < nav.length() && items.length < 15; i += step) {
    const at = i, entry = nav.getEntryAtIndex(i);
    if (!entry || !entry.url) continue;
    if (open) { if (isWebUrl(entry.url)) mainWin.webContents.send('open-tab-behind', entry.url, wc.id); return; }
    const title = String(entry.title || entry.url).replace(/&/g, '&&');
    items.push({ label: title.length > 60 ? title.slice(0, 60) + '\u2026' : title, click: () => { if (!wc.isDestroyed()) nav.goToIndex(at); } });
  }
  if (items.length) buildMenu(items).popup({ window: mainWin });
});
ipcMain.handle('shield-menu', (e, host) => new Promise((resolve) => {
  if (!fromUI(e)) { resolve(null); return; }
  const k = siteKey(host);
  const paused = !!(k && videoPrefs[k] && videoPrefs[k].noBlock);
  const pick = (action) => () => resolve(action);
  buildMenu([
    { label: 'Block ads and trackers', type: 'checkbox', checked: !!settings.adblock, click: pick('toggle-all') },
    { label: k ? 'Pause blocking on ' + k : 'Pause blocking on this site', type: 'checkbox', checked: paused, enabled: !!k && !!settings.adblock, click: pick('toggle-site') },
    { type: 'separator' },
    { label: k ? 'Forget me on ' + k + ' (no sign-in or history kept)' : 'Forget me on this site', type: 'checkbox', checked: !!(k && videoPrefs[k] && videoPrefs[k].forget), enabled: !!k && mode === 'real', click: pick('toggle-forget') },
    ...(k && videoPrefs[k] && Array.isArray(videoPrefs[k].hide) && videoPrefs[k].hide.length
      ? [{ type: 'separator' }, { label: T('Show hidden elements again on') + ' ' + k + ' (' + videoPrefs[k].hide.length + ')', click: pick('unhide-site') }] : []),
  ]).popup({ window: mainWin, callback: () => resolve(null) });
}));
ipcMain.handle('adblock:site', (e, host, pause) => {
  if (!fromUI(e)) return false;
  const k = siteKey(host);
  if (!k) return false;
  const cur = { ...(videoPrefs[k] || {}) };
  if (pause) cur.noBlock = true; else delete cur.noBlock;
  if (Object.keys(cur).length) videoPrefs[k] = cur; else delete videoPrefs[k];
  saveVault();
  return !!pause;
});
// Video tools: run in the frame that really holds the video (the page, or an embedded player from another site)
ipcMain.handle('video:all-frames', async (e, wcId, code) => {
  if (!fromUI(e) || typeof code !== 'string' || code.length > 20000) return false;
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return false;
  let frames = [];
  try { frames = wc.mainFrame.framesInSubtree.filter((f) => f !== wc.mainFrame); } catch { return false; }
  await Promise.all(frames.slice(0, 40).map((f) => f.executeJavaScript(code, false).catch(() => {})));
  return true;
});
ipcMain.handle('video:run', async (e, wcId, scoreCode, code, opts = {}) => {
  if (!fromUI(e) || typeof scoreCode !== 'string' || typeof code !== 'string') return null;
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return null;
  let frames = [];
  try { frames = wc.mainFrame.framesInSubtree.filter((f) => f && !f.isDestroyed?.()); } catch { frames = [wc.mainFrame]; }
  const scored = await Promise.all(frames.slice(0, 40).map((f) => Promise.race([
    f.executeJavaScript(scoreCode, false).then((n) => (typeof n === 'number' ? n : -1)).catch(() => -1),
    new Promise((r) => setTimeout(() => r(-1), 1500)),
  ])));
  let best = -1, at = -1;
  scored.forEach((n, i) => { if (n > best) { best = n; at = i; } });
  if (at < 0 || best < 0) return { found: false };
  const frame = frames[at];
  if (opts && opts.skipMain && frame === wc.mainFrame) return { found: true, result: null, frame: 'main' };
  try {
    const result = await unlessPageLeaves(wc, frame.executeJavaScript(code, true));
    return { found: true, result: result == null ? null : String(result).slice(0, 4000), frame: frame === wc.mainFrame ? 'main' : 'sub' };
  } catch { return { found: false }; }
});
ipcMain.handle('workspaces:set', (e, list) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey || !Array.isArray(list)) return false;
  workspaceList = list.filter((w) => w && Number.isInteger(w.id) && w.id > 0 && w.id < 1000).slice(0, 8).map((w) => ({ id: w.id, name: String(w.name || '').slice(0, 30) }));
  saveVault();
  return true;
});
ipcMain.handle('wallpaper:set', (e, pic) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return false;
  if (typeof pic !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(pic) || pic.length > 6 * 1024 * 1024) return false;
  myWallpaper = pic;
  saveVault();
  return true;
});
ipcMain.on('tab:devtools', (e, id) => { const wc = fromUI(e) && webContents.fromId(Number(id)); if (wc && wc.getType() === 'webview') { if (wc.isDevToolsOpened()) wc.closeDevTools(); else wc.openDevTools({ mode: 'detach' }); } });
ipcMain.on('app:front', (e) => { if (!fromUI(e)) return; if (mainWin.isMinimized()) mainWin.restore(); mainWin.show(); mainWin.focus(); });
ipcMain.handle('app:quit', (e) => { if (fromUI(e)) setTimeout(() => app.quit(), 50); return true; });
ipcMain.handle('site:forget', (e, host, on) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return false;
  const k = siteKey(host);
  if (!k) return false;
  const cur = { ...(videoPrefs[k] || {}) };
  if (on) cur.forget = true; else delete cur.forget;
  if (Object.keys(cur).length) videoPrefs[k] = cur; else delete videoPrefs[k];
  if (on) {
    // what was kept for it goes now
    siteCookies = siteCookies.filter((c) => !forgetSite(c.domain));
    for (const o of Object.keys(siteStorage)) { try { if (forgetSite(new URL(o).hostname)) delete siteStorage[o]; } catch { /* skip */ } }
    keptHistory = keptHistory.filter((h) => { try { return !forgetSite(new URL(h.url).hostname); } catch { return true; } });
  }
  saveVault();
  return !!on;
});
ipcMain.handle('adblock:unhide', (e, host) => {
  if (!fromUI(e)) return false;
  const k = siteKey(host);
  if (!k || !videoPrefs[k]) return false;
  const cur = { ...videoPrefs[k] };
  delete cur.hide;
  if (Object.keys(cur).length) videoPrefs[k] = cur; else delete videoPrefs[k];
  saveVault();
  return true;
});
ipcMain.handle('adblock:site-get', (e, host) => {
  if (!fromUI(e)) return false;
  const p = videoPrefs[siteKey(host)];
  return !!(p && p.noBlock);
});

/* ---- watch later ---- */
ipcMain.handle('later:list', (e) => (fromUI(e) ? watchLater : []));
ipcMain.handle('later:add', (e, item) => { if (fromUI(e) && item) addWatchLater(String(item.url || ''), item.title); return watchLater; });
ipcMain.handle('later:order', (e, urls) => {
  if (!fromUI(e) || !Array.isArray(urls)) return watchLater;
  const rank = new Map(urls.map((u, i) => [u, i]));
  watchLater = [...watchLater].sort((a, b) => (rank.has(a.url) ? rank.get(a.url) : 1e6) - (rank.has(b.url) ? rank.get(b.url) : 1e6));
  saveVault();
  return watchLater;
});
ipcMain.handle('later:remove', (e, url) => {
  if (!fromUI(e)) return watchLater;
  watchLater = url === '*' ? [] : watchLater.filter((w) => w.url !== url);
  saveVault();
  return watchLater;
});

/* ---- downloads panel ---- */
ipcMain.handle('download:location', async (e, command) => {
  const owner = mainWin;
  const current = () => owner === mainWin && fromUI(e) && e.senderFrame === e.sender.mainFrame &&
    mode === 'real' && !bossActive;
  if (!current()) return null;
  try {
    const pref = await downloadLocations.change(owner, command, () => dialog.showOpenDialog(owner, {
      title: T('Downloads'), properties: ['openDirectory', 'createDirectory']
    }), current);
    return pref && { ...pref, folder: pref.folder || app.getPath('downloads'), standard: !pref.folder };
  } catch { return null; }
});
ipcMain.handle('download:action', async (e, { id, action } = {}) => {
  if (!fromUI(e) || e.senderFrame !== e.sender.mainFrame || bossActive) return false;
  try {
    if (action === 'open-after' || action === 'cancel-open') {
      return mode === 'real' && downloadActions.requestOpen(downloads.get(id), action === 'open-after');
    }
    return await downloadActions.act(downloads, id, action, {
      // Re-enter will-download, including its risky-file checks and Save dialog.
      retry: url => session.fromPartition(PARTITION).downloadURL(url),
      open: file => shell.openPath(file),
      show: file => shell.showItemInFolder(file),
      remove: file => fs.promises.rm(file, { force: true }),
      drag: file => e.sender.startDrag({ file, icon: icon('sultan.png') }),
    });
  } catch { return false; }
});

ipcMain.on('lock', (e) => { if (fromUI(e)) lockNow(); });

/* ====================== auto-lock ====================== */

// Pure decision, easy to test: lock after N idle minutes, but never during fullscreen or while sound plays
function idleShouldLock({ idleSeconds, idleMinutes, fullscreen, audible }) {
  if (!idleMinutes) return false;
  if (idleSeconds < idleMinutes * 60) return false;
  return !(fullscreen || audible);
}

const IDLE_WARN_SECONDS = 15;
let idleWarned = false;
function idleCheck() {
  try {
    if (!mainWin || mainWin.isDestroyed()) return;
    const audible = webContents.getAllWebContents().some((wc) => !wc.isDestroyed() && wc.getType() === 'webview' && wc.isCurrentlyAudible());
    const state = { idleSeconds: powerMonitor.getSystemIdleTime(), idleMinutes: settings.idleMinutes, fullscreen: mainWin.isFullScreen(), audible };
    if (idleShouldLock(state)) { idleWarned = false; lockNow(); return; }
    // A heads-up shortly before the auto-lock, so it never catches you mid-read
    const warnAt = { ...state, idleSeconds: state.idleSeconds + IDLE_WARN_SECONDS };
    if (idleShouldLock(warnAt)) {
      if (!idleWarned) { idleWarned = true; notify('Locking in ' + IDLE_WARN_SECONDS + ' seconds. Move the mouse to stay unlocked.'); }
    } else idleWarned = false;
  } catch { /* ignore */ }
}

/* ====================== languages (Sultan's own texts) ====================== */

// Which of Chrome's 55 languages Sultan shows: your choice in Settings, or (auto) the one Windows uses
function uiLang() {
  if (settings.language && settings.language !== 'auto' && i18n.CODES.includes(settings.language)) return settings.language;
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
  const fromOwn = (mainWin && e.sender === mainWin.webContents) || (lockWin && e.sender === lockWin.webContents) || !!ownPage(e.sender.getURL());
  e.returnValue = fromOwn ? { lang: tLang, dict: dictFor(tLang), rtl: i18n.RTL.includes(tLang) } : null;
});
ipcMain.handle('i18n:languages', (e) => (fromUI(e) ? { languages: i18n.LANGUAGES, current: tLang, system: i18n.bestLanguage((() => { try { return app.getLocale(); } catch { return 'en-US'; } })()) } : null));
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
ipcMain.handle('app:restart', (e) => {
  if (!fromUI(e) || mode !== 'real') return false;
  app.relaunch();
  setTimeout(() => app.quit(), 50);
  return true;
});

/* page-services.js: services for pages: spell check, printing, translation, reader mode, addresses and cards */
const { applySpellcheck, unlessPageLeaves, translateTarget, trCache, updateReaderMotion, AF_ADDRESS, cleanAutofill } = require('./page-services')(ctx);

/* ====================== lifecycle ====================== */

// Keep what's playing out of Windows' media pop-up (the box that appears when you press the volume
// keys, which shows the video's title and picture, also on the Windows lock screen). Side effect:
// your keyboard's play/pause media keys don't control Sultan's videos; use Alt+K instead.
// FedCm: Google's sign-in without a window. The engine offers it to sites but can't show it, so signing in would wait
// forever; without it sites use their ordinary sign-in window.
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService,FedCm,WebPayments');
// The same for paying through the browser, floating page windows, dictation (it would go to Google) and Chrome's built-in
// AI: sites have another way if these aren't offered
app.commandLine.appendSwitch('disable-blink-features', 'DocumentPictureInPictureAPI,ScriptedSpeechRecognition,TranslationAPI,LanguageDetectionAPI,AISummarizationAPI,AIPromptAPI');

// Chrome's own parts (the PDF viewer, print preview, spelling, pages' language) speak your language too
try {
  let early = {};
  try { early = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')) || {}; } catch { early = {}; }
  const lang = !early.langV && (!early.language || early.language === 'auto') ? 'en-US' : early.language; // English unless you chose otherwise
  if (i18n.CODES.includes(lang)) app.commandLine.appendSwitch('lang', lang);
} catch { /* first start: Windows' language */ }

// sultan-video://v/<id>/<name> plays a private video, decrypted on the fly (see "private videos")
protocol.registerSchemesAsPrivileged([{ scheme: 'sultan-video', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
  { scheme: 'sultan-quiet', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, bypassCSP: true } }, // (ad-blocking.js)
  { scheme: require('./extensions.js').STAND_IN, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

// Links from other programs wait until Sultan is unlocked
const defaultBrowser = require('./default-browser');
let outsideLinks = [];
let windowReady = false;
function openFromOutside(url) {
  if (!url) return;
  if (windowReady && mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('open-tab', url); else outsideLinks = [...outsideLinks, url].slice(-10);
}
openFromOutside(defaultBrowser.linkIn(process.argv));
ipcMain.handle('links:waiting', (e) => { if (!fromUI(e)) return []; windowReady = true; const list = outsideLinks; outsideLinks = []; return list; });
ipcMain.handle('default:set', async (e) => {
  if (!fromUI(e) || process.platform !== 'win32' || !app.isPackaged) return false;
  try { await defaultBrowser.register(process.execPath); await shell.openExternal('ms-settings:defaultapps?registeredAppUser=Sultan'); return true; } catch { return false; }
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit(); // a second Sultan would fight over the same data; the first one keeps running
} else {
  app.on('second-instance', (_e, argv) => {
    openFromOutside(defaultBrowser.linkIn(argv));
    const win = mainWin || lockWin;
    if (win && !win.isDestroyed() && !bossActive) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);

    loadSettings();
    // Windows only shows messages from sites if it knows whose they are. They carry the name Sultan, so not when disguised.
    if (process.platform === 'win32' && app.isPackaged && !settings.disguise) app.setAppUserModelId(APP_ID);
    startExtensions();
    applyDns(); // before anything goes online
    refreshTranslator();
    loadBlocklist();
    setupSession();
    if (extensions) extensions.attach();
    applySpellcheck();
    registerVideoProtocol();
    unfinished.clean();
    applyNetworkLimit();
    blockerReady = refreshLists();
    setInterval(refreshLists, 6 * 60 * 60 * 1000);
    startWidevine();
    createLockWindow(true);
    setupUpdater();

    setInterval(idleCheck, 10000);
    // Lid closed, PC asleep, or Win+L: lock straight away so Sultan is never open underneath
    for (const ev of ['suspend', 'lock-screen']) {
      powerMonitor.on(ev, () => { if (settings.lockOnSleep && mainWin && !mainWin.isDestroyed()) lockNow(); });
    }
    registerGlobalKeys();
  });
}

// Widevine: started while you type your password, so streaming sites can play when the browser opens.
// The first start downloads Google's module once (a few MB); after that it's only checked for updates.
let widevineReady = Promise.resolve(null);
let widevineState = 'off';
function startWidevine() {
  if (!components || typeof components.whenReady !== 'function') { widevineState = 'unsupported'; return; }
  if (settings.widevine === false) { try { components.updatesEnabled = false; } catch { /* older build */ } widevineState = 'off'; return; }
  widevineState = 'installing';
  widevineReady = components.whenReady().then((r) => { widevineState = 'ready'; return r; }).catch((err) => {
    widevineState = 'failed';
    console.error('Widevine could not be installed:', err && err.message);
    return null;
  });
}
ipcMain.handle('widevine:status', (e) => {
  if (!fromUI(e)) return null;
  let detail = null;
  try { detail = components && components.status ? components.status() : null; } catch { /* ignore */ }
  const cdm = detail && components.WIDEVINE_CDM_ID ? detail[components.WIDEVINE_CDM_ID] : null;
  return { state: widevineState, version: cdm && cdm.version ? String(cdm.version) : '' };
});

let quitKept = false;
app.on('before-quit', (ev) => {
  if (downloadsRunning(() => app.quit())) return ev.preventDefault();
  // stay signed in: the sign-in cookies are put in the vault before Sultan closes
  if (storageSaveTimer) { clearTimeout(storageSaveTimer); storageSaveTimer = null; try { saveVault(); } catch { /* best effort */ } }
  if (!quitKept && mode === 'real' && vaultKey && settings.keepSignedIn) { ev.preventDefault(); quitKept = true; Promise.race([keepSignIns(), new Promise((r) => setTimeout(r, 3000))]).catch(() => {}).finally(() => app.quit()); return; }
  quitting = true;
  flushVideoPrefs(); rememberTabs(false); wipeSession(); try { app.clearRecentDocuments(); } catch { /* not on this system */ } });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  if (!lockWin && !mainWin) app.quit();
});

module.exports = { firefoxUserAgent, isGoogleSignIn, isSignIn, engineAgeDays, idleShouldLock, sameSite, redirectBlocked, initBlocker, getBlocker: () => blocker, normalizeRecoveryKey, sealBackup, openBackup };
