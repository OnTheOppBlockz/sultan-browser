const {
  app, BrowserWindow, Menu, ipcMain, session, globalShortcut, nativeImage, webContents, dialog, shell, protocol, nativeTheme,
  clipboard, screen, powerMonitor, net,
} = require('electron');
// Widevine (Netflix, Disney+, Prime Video...): only in the castLabs build of Electron that Sultan ships with
const { components } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const i18n = require('./i18n-core.js');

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
  '.ps1', '.jar', '.apk', '.dll', '.hta', '.lnk', '.reg', '.cpl', '.msp', '.appx', '.msix',
]);

const toolbar = require('./toolbar');
const { KDF_N, MIN_PASSWORD, stretchAhead, makeRecord, matches, deriveVaultKey, unwrapKey, passwordRecord, base32Encode, normalizeRecoveryKey, recoveryKek, newRecovery, sealBackup, openBackup } = require('./password');
const DEFAULT_SETTINGS = {
  toolbarButtons: toolbar.ids,
  blurOnFocusLoss: true,
  captureProtection: true,
  volumeCap: 60,
  disguise: false,
  adblock: true,
  downloadGuard: true,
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
  videoSave: 'ask',       // the video button: ask, or always 'private' / 'file'
  restoreTabs: false,     // reopen your tabs after unlocking (saved encrypted)
  recoveryNagOff: false,  // stop reminding me to create a recovery key
  tourDone: false,        // the welcome guide has been shown once
  startClock: false,      // big clock on the Sultan page (Opera GX's speed dial has none)
  darkSites: false,       // ask websites for their dark design (Opera GX's "force dark pages")
  sidebarHide: [],        // sidebar buttons switched off in sidebar setup
  compactTabs: false,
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
  videoPopout: true,      // "Pop out" button on videos you point at (like Opera GX's video pop-out)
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
  'blurOnFocusLoss', 'captureProtection', 'disguise', 'adblock', 'downloadGuard', 'blockThirdPartyCookies', 'saveLogins', 'uiSounds', 'startupSwords', 'bookmarksBar', 'redirectGuard', 'lockOnSleep', 'wipeOnFailures', 'rememberVideo', 'clearClipboard', 'lockOnMinimize', 'pauseOnUnplug', 'restoreTabs', 'recoveryNagOff', 'autoUpdate', 'tourDone', 'startClock', 'darkSites', 'tabPreviews', 'compactTabs', 'widevine', 'cnameUncloak', 'panelPinned', 'keepSignedIn', 'keepHistory', 'dialPictures', 'videoPopout', 'translateOffer', 'spellcheck', 'autofill', 'httpsOnly', 'fingerprintGuard', 'extensions', 'blockHarmful',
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
const downloadLocations = downloadActions.locationController();
const downloads = new Map();   // this session's downloads (memory only)
const videoNames = new Map();  // video address -> page title, for naming saved videos
let downloadSeq = 0;

const userFile = (name) => path.join(app.getPath('userData'), name);

// Write to a temporary file, then swap it in: a crash or power cut mid-save can't leave a half-written file
function writeFileSafe(file, data) {
  const tmp = file + '.tmp';
  // Flushed first: a power cut must never leave an empty password or settings file behind.
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

/* ====================== settings ====================== */

function loadSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(userFile('settings.json'), 'utf8')) || {};
    settings = { ...DEFAULT_SETTINGS, ...saved };
    // Buttons removed in 2.8.1 must not reset a toolbar you arranged yourself
    if (Array.isArray(settings.toolbarButtons)) settings.toolbarButtons = settings.toolbarButtons.filter((id) => !['btn-mute', 'btn-slower', 'btn-faster', 'btn-loop'].includes(id));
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
  if (['ask', 'private', 'file'].includes(patch.videoSave)) out.videoSave = patch.videoSave;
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

const SIDEBAR_ITEMS = ['control', 'favs', 'later', 'videos', 'logins', 'downloads', 'history'];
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
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('settings', settings);
}

/* ====================== password + vault ====================== */

function readAuth() {
  try { return JSON.parse(fs.readFileSync(userFile('auth.json'), 'utf8')); } catch { return null; }
}
function writeAuth(auth) { writeFileSafe(userFile('auth.json'), JSON.stringify(auth)); }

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
  exportSession = null;
  for (const f of ['auth.json', 'vault.bin', 'settings.json', 'lockout.json', 'auth.json.tmp', 'vault.bin.tmp', 'settings.json.tmp', 'lockout.json.tmp']) {
    try { fs.unlinkSync(userFile(f)); } catch { /* wasn't there */ }
  }
  // the previous vault copy and any damaged copies go too
  try { for (const f of fs.readdirSync(app.getPath('userData'))) if (f === 'vault.prev.bin' || /^vault\.damaged-\d+\.bin$/.test(f)) fs.unlinkSync(userFile(f)); } catch { /* nothing there */ }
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
let vaultBroken = false;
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
  vaultBroken = false;
  if (!vaultKey) return;
  let data = null;
  const exists = (n) => { try { return fs.statSync(userFile(n)).size > 0; } catch { return false; } };
  for (const name of ['vault.bin', 'vault.prev.bin']) {
    if (!exists(name)) continue;
    try { data = readVaultFile(name); if (name !== 'vault.bin') console.error('vault.bin could not be opened; using the previous copy'); break; } catch { /* try the previous copy */ }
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

function saveVault() {
  if (!vaultKey) return; // decoy mode never writes anything
  if (vaultBroken) return; // never write over a vault that couldn't be opened
  const file = userFile('vault.bin');
  const tmp = file + '.tmp';
  const data = encryptVault(vaultKey);
  // written in full and flushed to the disk before it replaces the old one; the old one becomes the previous copy
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { if (fs.existsSync(file)) fs.renameSync(file, userFile('vault.prev.bin')); } catch { /* keep going */ }
  fs.renameSync(tmp, file); // (a crash right between the two leaves the previous copy, which opens instead)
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
const fromErrorPage = (e) => e.sender.getType() === 'webview' && /^file:.*\/error\.html\?/.test(e.senderFrame ? e.senderFrame.url : e.sender.getURL());
ipcMain.on('sultan:cert', (e, url, allow) => {
  let host = '';
  try { const u = new URL(String(url)); if (u.protocol === 'https:' && fromErrorPage(e)) host = u.hostname.toLowerCase(); } catch { /* not an address */ }
  if (allow && certSeen.has(host)) certAllowed.set(host, certSeen.get(host));
  e.returnValue = certSeen.has(host);
});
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
    const from = e.senderFrame ? e.senderFrame.url : e.sender.getURL();
    const u = new URL(String(httpUrl));
    if (e.sender.getType() === 'webview' && from.startsWith('file:') && /\/error\.html\?/.test(from) && u.protocol === 'http:') { httpAllowed.add(u.hostname.toLowerCase()); ok = true; }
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
const keptPrograms = new Set(), refusedPrograms = new Set(); // addresses of programs you chose to keep; tabs you said no to
function permissionRequest(wc, permission, cb, details = {}) {
  // An email address or a link for another app: Sultan asks and opens it itself
  if (permission === 'openExternal') { cb(false); if (wc && !wc.isDestroyed() && details.externalURL) asks.external(wc, details.externalURL); return; }
  if (ALWAYS[permission]) return cb(true);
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
  if (ALWAYS[permission]) return true;
  if (!ASKABLE[permission] || mode !== 'real') return false;
  if (wc && !wc.isDestroyed() && wc.getType() !== 'webview') return false;
  return permKinds(permission).some((k) => sitePerm(requestingOrigin, k) === 'allow');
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

/* ---------- fingerprinting protection (like Brave): each site sees slightly different, made-up details ---------- */
// Canvas, WebGL and audio readouts get a tiny random change that stays the same for one site until Sultan
// locks, and is different on every other site, so sites can't follow you by the "shape" of your PC.
let fpSecret = crypto.randomBytes(32);
ipcMain.on('sultan:fp', (e) => {
  let out = null;
  try {
    if (e.sender.getType() === 'webview' && settings.fingerprintGuard !== false) {
      let top = '';
      try { top = e.senderFrame && e.senderFrame.top ? e.senderFrame.top.url : e.sender.getURL(); } catch { top = e.sender.getURL(); }
      const u = new URL(top);
      if (/^https?:$/.test(u.protocol) && !blockingPausedFor({ resourceType: 'mainFrame', url: u.href })) {
        const seed = crypto.createHmac('sha256', fpSecret).update(siteOf(u.href)).digest().readUInt32LE(0);
        out = { seed, cores: Math.min(os.cpus().length || 4, 8) };
      }
    }
  } catch { out = null; }
  e.returnValue = out;
});

function isThirdParty(details) {
  if (details.resourceType === 'mainFrame') return false;
  const top = details.webContents && !details.webContents.isDestroyed() ? details.webContents.getURL() : '';
  if (!top || /^(file|chrome-extension):/.test(top)) return false;
  return !sameSite(top, details.url);
}

const LIST_MAX_AGE = 7 * 24 * 3600 * 1000;
// The tracking tags Brave takes off links (its "query filter" list)
const TRACKING_PARAMS = new Set(['__hsfp', '__hssc', '__hstc', '__s', '_hsenc', '_openstat', 'dclid', 'fbclid', 'gbraid', 'gclid', 'hsCtaTracking',
  'igshid', 'mc_eid', 'ml_subscriber', 'ml_subscriber_hash', 'msclkid', 'oft_c', 'oft_ck', 'oft_d', 'oft_id', 'oft_ids', 'oft_k', 'oft_lk', 'oft_sk',
  'oly_anon_id', 'oly_enc_id', 'rb_clickid', 's_cid', 'ss_email_id', 'twclid', 'vero_conv', 'vero_id', 'wbraid', 'wickedid', 'yclid']);

// Unlock never waits for the weekly list refresh: last week's lists are used straight away
// and fresh ones are downloaded in the background. Only the very first run waits for a download.
// Checked at the start and every six hours; after a failure again in 1, 5, 15 and then every 60 minutes
let listTry = 0, listTimer = null;
function refreshLists() {
  siteLists.refresh().then((ok) => { if (!ok) retryLists(); });
  return initBlocker();
}
function retryLists() {
  if (listTimer) return;
  listTimer = setTimeout(() => { listTimer = null; refreshLists(); }, Number(process.env.SULTAN_LIST_RETRY) || [1, 5, 15, 60][Math.min(listTry++, 3)] * 60000);
  listTimer.unref?.();
}
// Sultan's lists, those for the languages of this PC and of Sultan, and your own
function wantedLists() {
  const own = filterLists.addresses(settings.filterLists);
  if (process.env.SULTAN_FILTER_LISTS) return [...process.env.SULTAN_FILTER_LISTS.split(','), ...own];
  return [...new Set([...filterLists.CORE, ...filterLists.EXTRA, ...filterLists.regional([...app.getPreferredSystemLanguages(), settings.language]), ...own])];
}
// Your own rules can name sites you visit, so they live in the vault and only work while it is open
let ownRules = [], ownOn = [];
function useBlocker(fresh) { blocker = fresh; ownOn = []; applyOwnRules(); }
function applyOwnRules() {
  if (!blocker) return;
  const want = mode === 'real' && vaultKey ? ownRules : [];
  const added = want.filter((l) => !ownOn.includes(l)), removed = ownOn.filter((l) => !want.includes(l));
  // shortcut: taking out a rule that a downloaded list has too takes out both until the next start, keep a second engine if that ever matters
  if (added.length || removed.length) blocker.updateFromDiff({ added, removed });
  ownOn = want;
}
ipcMain.handle('filters:get', (e) => (fromUI(e) && mode === 'real' && vaultKey ? { lists: filterLists.addresses(settings.filterLists), rules: ownRules } : null));
ipcMain.handle('filters:save', async (e, data) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey || !data) return null;
  const before = filterLists.addresses(settings.filterLists), typed = String(data.lists || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lists = filterLists.addresses(data.lists), bad = typed.filter((l) => !lists.includes(l));
  await Promise.all(lists.filter((l) => !before.includes(l)).map(async (l) => {
    try { const res = await net.fetch(l, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20000) }); if (!res.ok || !filterLists.looksLikeList(await res.text())) bad.push(l); } catch { bad.push(l); }
  }));
  if (mode !== 'real' || !vaultKey) return null; // locked meanwhile
  takeFilters(data.rules, lists.filter((l) => !bad.includes(l)));
  saveVault();
  return { lists: settings.filterLists, rules: ownRules, bad };
});
// Your own rules and lists from Settings, a backup or another PC. The caller saves the vault.
function takeFilters(rules, lists) {
  ownRules = filterLists.rules(rules);
  settings.filterLists = filterLists.addresses(lists);
  saveSettings();
  applyOwnRules();
  initBlocker(); // fetches lists that are new
}
async function initBlocker() {
  if (!ElectronBlocker) return;
  const cache = userFile('adblock-engine-3.bin'); // -3: more lists, anti-ad scripts and extended hiding rules (refetched once)
  let age = Infinity;
  try { age = Date.now() - fs.statSync(cache).mtimeMs; } catch { /* no saved lists yet */ }
  if (age !== Infinity && !blocker) {
    try { useBlocker(ElectronBlocker.deserialize(await fs.promises.readFile(cache))); } catch { blocker = null; }
  }
  loadPopupRules();
  // a new Sultan that uses more (or other) lists fetches them once, in the background
  const lists = wantedLists();
  const listKey = JSON.stringify(lists);
  let sameLists = false;
  try { sameLists = fs.readFileSync(userFile('adblock-lists.json'), 'utf8') === listKey; } catch { /* not noted yet */ }
  if (blocker && age <= LIST_MAX_AGE && popupRulesLoaded && sameLists) return;
  const refresh = (async () => {
    try {
      // (tests point SULTAN_FILTER_LISTS at local lists: this workspace can't reach the real ones)
      // uBlock Origin's script library comes with the lists; tests use a local copy
      const baseFetch = process.env.SULTAN_RESOURCES
        ? (u, o) => (/resources\.json$/.test(String(u)) ? Promise.resolve(new Response(fs.readFileSync(process.env.SULTAN_RESOURCES))) : download(u))
        : download;
      const texts = []; let resources = '';
      const must = process.env.SULTAN_FILTER_LISTS ? process.env.SULTAN_FILTER_LISTS.split(',') : filterLists.CORE;
      let missed = false;
      const fetchFn = async (u, o) => {
        const url = String(u), isList = lists.includes(url);
        try {
          const res = await baseFetch(u, o);
          if (!res.ok) throw new Error('HTTP ' + res.status); // an error page is not a list
          const text = await res.text();
          if (!isList) resources = text;
          else if (!must.includes(url) && !filterLists.looksLikeList(text)) throw new Error('not a list');
          else texts.push([url, text]);
          return new Response(isList ? '' : text); // the lists themselves are read in list-work.js
        } catch (err) {
          if (!isList || must.includes(url)) throw err;
          missed = true; return new Response(''); // the rest still loads
        }
      };
      await ElectronBlocker.fromLists(fetchFn, lists); // fetches everything, trying each address a few times
      const { engine: made, popups } = await listWork.run('ads', { texts, resources });
      if (JSON.stringify(wantedLists()) !== listKey) return; // changed meanwhile: the newer download counts
      const fresh = ElectronBlocker.deserialize(made);
      writeFileSafe(cache, made); // before your own rules go in: those stay in the vault
      if (missed) { const t = (Date.now() - LIST_MAX_AGE) / 1000 + 86400; fs.utimesSync(cache, t, t); } // tried again tomorrow instead of next week
      useBlocker(fresh);
      writeFileSafe(userFile('adblock-lists.json'), listKey);
      listTry = 0;
      popupBlock = new Set(popups.block); popupAllow = new Set(popups.allow); popupThird = new Set(popups.third); popupRulesLoaded = true;
      writeFileSafe(userFile('adblock-popups-1.json'), JSON.stringify(popups));
    } catch (err) {
      console.error('Ad-block lists could not be refreshed' + (blocker ? ' (keeping the saved ones)' : ' (using blocklist.txt only)') + ':', err.message);
      retryLists();
    }
  })();
  if (!blocker) await refresh;
}

/* ---------- pop-up ad rules, as uBlock Origin and Brave use them ---------- */
// (read from the lists in list-work.js)
let popupBlock = new Set();
let popupAllow = new Set();
let popupThird = new Set(); // rules marked third-party: the ad site's own pages may still open its pop-ups
let popupRulesLoaded = false;
function loadPopupRules() {
  if (popupRulesLoaded) return;
  try {
    const d = JSON.parse(fs.readFileSync(userFile('adblock-popups-1.json'), 'utf8'));
    popupBlock = new Set(d.block || []); popupAllow = new Set(d.allow || []); popupThird = new Set(d.third || []); popupRulesLoaded = true;
  } catch { /* fetched with the next list refresh */ }
}
function hostRuleMatch(set, host) {
  for (let h = host; h; h = h.slice(h.indexOf('.') + 1)) { if (set.has(h)) return true; if (!h.includes('.')) break; }
  return false;
}
function isPopupAd(url, opener) {
  if (!settings.adblock || (!popupBlock.size && !popupThird.size)) return false;
  let host;
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return false; host = u.hostname.toLowerCase().replace(/\.$/, ''); } catch { return false; }
  if (hostRuleMatch(popupAllow, host)) return false;
  if (hostRuleMatch(popupBlock, host)) return true;
  return hostRuleMatch(popupThird, host) && !sameSite(opener || '', url);
}

function notify(message) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('toast', message);
}

// How many ads and trackers were stopped on each tab's current page (shown on the shield)
const blockedCount = new Map(); // tab id -> count
let blockedTimer = null;
// When an ad frame, picture or player is blocked, the empty space it would have filled is folded away too
// (the element, and wrappers around it that held nothing else). Runs in an isolated world the page can't see.
const COLLAPSE_TYPES = new Set(['subFrame', 'image', 'media', 'object']);
const collapseQueue = new Map(); // webContents id -> Set of blocked addresses
let collapseTimer = null;
const COLLAPSE_JS = (urls) => `(() => {
  const urls = new Set(${JSON.stringify(urls)});
  const fold = (el) => { el.style.setProperty('display', 'none', 'important'); el.setAttribute('data-sultan-blocked', ''); };
  const shown = (el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed';
  for (const el of document.querySelectorAll('iframe, frame, img, embed, object, video, source')) {
    let src = '';
    try { src = el.currentSrc || el.src || el.data || ''; } catch (e) { continue; }
    if (!src || !urls.has(src)) continue;
    let box = el.tagName === 'SOURCE' ? el.parentElement : el;
    if (!box) continue;
    const r = box.getBoundingClientRect();
    fold(box);
    // Climb through wrappers that only held this ad (no visible text, nothing else shown, not much bigger)
    for (let up = box.parentElement, i = 0; up && i < 4 && up !== document.body && up !== document.documentElement; up = up.parentElement, i++) {
      if ((up.innerText || '').trim().length > 0) break;
      const others = [...up.children].filter((c) => !c.hasAttribute('data-sultan-blocked') && shown(c));
      if (others.length) break;
      const ur = up.getBoundingClientRect();
      if (r.width && r.height && (ur.width > r.width * 1.6 + 40 || ur.height > r.height * 1.6 + 40)) break;
      fold(up);
    }
  }
})();`;
function queueCollapse(details) {
  if (!COLLAPSE_TYPES.has(details.resourceType) || !details.webContentsId) return;
  let set = collapseQueue.get(details.webContentsId);
  if (!set) collapseQueue.set(details.webContentsId, set = new Set());
  set.add(details.url);
  if (!collapseTimer) collapseTimer = setTimeout(runCollapse, 250);
}
function runCollapse() {
  collapseTimer = null;
  for (const [id, set] of collapseQueue) {
    const wc = webContents.fromId(id);
    if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') continue;
    const js = COLLAPSE_JS([...set].slice(-200));
    const run = () => { try { if (!wc.isDestroyed()) wc.executeJavaScriptInIsolatedWorld(1999, [{ code: js }]).catch(() => {}); } catch { /* gone */ } };
    run();
    setTimeout(run, 1200); // again once late layouts have settled
  }
  collapseQueue.clear();
}

function countBlocked(details) {
  queueCollapse(details);
  const id = details.webContentsId;
  if (!id) return;
  blockedCount.set(id, (blockedCount.get(id) || 0) + 1);
  if (!blockedTimer) blockedTimer = setTimeout(sendBlocked, 400); // a few updates a second at most
}
function sendBlocked() {
  blockedTimer = null;
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('blocked-counts', Object.fromEntries(blockedCount));
}

/* ---------- uBlock Origin's anti-ad scripts ("scriptlets"), as Brave and uBlock use them ---------- */
// The filter lists name small scripts from uBlock's own library for particular sites: they switch off
// pop-under and redirect scripts, ad loaders and anti-adblock checks before the page's own code runs.
// The page preload asks for them synchronously at the very start of every page.
ipcMain.on('sultan:scriptlets', (e, pageUrl) => {
  // A synchronous answer is sent the moment it is first assigned, so it is assigned exactly once, at the end
  let code = '';
  try {
    if (e.sender.getType() === 'webview' && settings.adblock && blocker) {
      const u = new URL(String(pageUrl));
      if (/^https?:$/.test(u.protocol) && !blockingPausedFor({ resourceType: 'mainFrame', url: u.href })) {
        let domain = u.hostname;
        try { domain = siteOf(u.href); } catch { /* keep host */ }
        const { scripts } = blocker.getCosmeticsFilters({
          url: u.href, hostname: u.hostname, domain,
          getBaseRules: false, getRulesFromDOM: false, getRulesFromHostname: true,
          getInjectionRules: true, getExtendedRules: false,
        });
        if (scripts && scripts.length) code = scripts.join('\n;\n');
      }
    }
  } catch { /* no scripts for this page */ }
  e.returnValue = code;
});

/* ---------- whole ad pages ("strict blocking", like uBlock and Brave) ---------- */
// If a click, redirect or script sends the tab to an address that the lists block as a whole site
// (e.g. ||popads.net^), the page doesn't load: Sultan shows "stopped an ad page" with Go back / Open anyway.
const strictBlocked = new Map(); // webContents id -> { url, code } stopped there last (code: see error.js)
const strictBypass = new Set();  // sites you chose "Open anyway" for (until Sultan locks)
function openedAnyway(details, u) {
  if (strictBypass.has(u.hostname)) return true;
  // "Open anyway" / "Try again" on Sultan's own notice for this very address
  try {
    const from = details.resourceType === 'mainFrame' && details.webContents ? details.webContents.getURL() : '';
    if (/^file:.*\/error\.html\?/.test(from) && new URL(from).searchParams.get('u') === details.url) { strictBypass.add(u.hostname); return true; }
  } catch { /* closing */ }
  return false;
}
// Shows the notice in the tab. Chromium stops the navigation silently, so the tab is told to do it itself.
function stopPage(details, code) {
  strictBlocked.set(details.webContentsId, { url: details.url, code });
  countBlocked(details);
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('ad-page-blocked', details.webContentsId, details.url, code);
}

/* ---------- scam sites, and ads for adult sites ---------- */
// Scam, phishing and malware sites are always stopped. Adult sites are stopped when a page brings you there (an ad,
// a pop-up, a redirect) or loads something from them, but not when you type the address or pick a search result.
const siteLists = require('./site-lists').create({ file: (kind) => userFile('sites-' + kind + '.bin'), save: writeFileSafe, make: (texts) => listWork.run('sites', texts),
  fetchText: async (url) => { const res = await download(url); if (!res.ok) throw new Error('HTTP ' + res.status); return res.text(); } });
const siteKind = (address) => { try { const u = new URL(address); return /^https?:$/.test(u.protocol) && !isSignInHost(u.hostname) ? siteLists.kind(u.hostname.toLowerCase()) : ''; } catch { return ''; } };
const isSearchPage = (address) => /^https:\/\/(www\.)?google\.[a-z.]+\//.test(address) || Object.values(SultanSearch.engines).concat(engine()).some((e) => e.home && sameSite(e.home, address));
const adultAd = (from, to) => /^https?:/.test(from) && siteKind(to) === 'adult' && siteKind(from) !== 'adult' && !isSearchPage(from);
const cameFrom = new Map(); // tab id -> the page that started the current page load ('' = you typed it)
const tabOpeners = new Map(); // address of a new tab -> the page that opened it
function harmful(details, u) {
  if (settings.blockHarmful === false) return '';
  const kind = siteKind(details.url);
  if (!kind || openedAnyway(details, u)) return '';
  if (kind === 'scam') return kind;
  if (details.resourceType === 'mainFrame') return adultAd(cameFrom.get(details.webContentsId) || '', details.url) ? kind : '';
  let page = '';
  try { page = details.webContents ? details.webContents.getURL() : ''; } catch { /* closing */ }
  return /^https?:/.test(page) && siteKind(page) !== 'adult' ? kind : '';
}

function strictAdPage(details) {
  if (!blocker || details.resourceType !== 'mainFrame') return false;
  let u;
  try { u = new URL(details.url); } catch { return false; }
  if (!/^https?:$/.test(u.protocol) || openedAnyway(details, u)) return false;
  try {
    const { Request } = require('@ghostery/adblocker');
    // Judged as the site itself (first-party, like uBlock's strict blocking): rules meant only for a site
    // when it's embedded elsewhere ($third-party) or only for certain kinds of files never block the page.
    const hit = (type) => {
      const r = blocker.match(Request.fromRawDetails({ url: details.url, sourceUrl: details.url, type }));
      const f = r && r.match && r.filter;
      return !!(f && f.isHostnameAnchor() && !f.hasFilter() && !f.isRedirect() && !f.isException());
    };
    return hit('sub_frame') && hit('image') && hit('script');
  } catch { return false; }
}
/* ---------- disguised trackers ("CNAME uncloaking", as in Brave and uBlock on Firefox) ---------- */
// Some sites hide a tracker behind an address of their own (metrics.site.com) that is really just a pointer
// (a DNS "CNAME") to the tracker's server. Sultan looks the pointer up, through the same DNS provider it uses
// for everything, and judges the request by where it really goes.
const dnsLookup = require('./dns-lookup');
let dnsInUse = '';
function applyDns() {
  if (dnsInUse === settings.dnsProvider) return;
  dnsInUse = settings.dnsProvider;
  cnameCache.clear();
  app.configureHostResolver(dnsLookup.resolver(dnsInUse));
}
// Chromium's downloader, not Node's fetch: that one can crash when a server closes the connection early, and it
// ignores the address lookup you chose
const download = (url) => net.fetch(String(url), { cache: 'no-store', credentials: 'omit' });
const cnameCache = new Map();   // host -> { targets: [...], at }
const cnamePending = new Map(); // host -> Promise
const CNAME_TTL = 60 * 60 * 1000;
const cnameTestMap = (() => { try { return process.env.SULTAN_CNAME_MAP ? JSON.parse(process.env.SULTAN_CNAME_MAP) : null; } catch { return null; } })();
async function cnameOnce(host) {
  if (cnameTestMap) return cnameTestMap[host] ? [String(cnameTestMap[host])] : []; // automated tests only
  return dnsLookup.lookup(settings.dnsProvider, host, (...args) => net.fetch(...args));
}
function cnameTargets(host) {
  const hit = cnameCache.get(host);
  if (hit && Date.now() - hit.at < CNAME_TTL) return Promise.resolve(hit.targets);
  if (cnamePending.has(host)) return cnamePending.get(host);
  const p = (async () => {
    // follow the chain a few steps (pointers can point to pointers)
    const out = [];
    let cur = host;
    for (let i = 0; i < 4; i++) {
      let next = [];
      try { next = await cnameOnce(cur); } catch { break; }
      if (!next.length || out.includes(next[0])) break;
      out.push(next[0]);
      cur = next[0];
    }
    cnameCache.set(host, { targets: out, at: Date.now() });
    if (cnameCache.size > 3000) cnameCache.delete(cnameCache.keys().next().value);
    return out;
  })().finally(() => cnamePending.delete(host));
  cnamePending.set(host, p);
  return p;
}
// Only a site's own sub-addresses can hide a tracker this way; everything else is judged as it is
function maybeCloaked(details, url) {
  if (details.resourceType === 'mainFrame' || settings.cnameUncloak === false || !blocker) return false;
  let top = '';
  try { top = details.webContents ? details.webContents.getURL() : ''; } catch { return false; }
  if (!/^https?:/.test(top)) return false;
  let topHost = '';
  try { topHost = new URL(top).hostname; } catch { return false; }
  return url.hostname !== topHost && sameSite(top, url.href);
}
async function cloakedTracker(details, url) {
  const targets = await cnameTargets(url.hostname);
  if (!targets.length) return false;
  const { Request } = require('@ghostery/adblocker');
  let top = '';
  try { top = details.webContents.getURL(); } catch { /* closing */ }
  const type = { script: 'script', image: 'image', xhr: 'xmlhttprequest', subFrame: 'sub_frame', stylesheet: 'stylesheet', ping: 'ping', media: 'media', font: 'font', webSocket: 'websocket' }[details.resourceType] || 'other';
  for (const t of targets) {
    if (sameSite('https://' + t + '/', top)) continue; // still the site itself
    if (isBlockedHost(t)) return true;
    const real = new URL(url.href); real.hostname = t;
    const r = blocker.match(Request.fromRawDetails({ url: real.href, sourceUrl: top, type }));
    if (r && r.match && !(r.filter && r.filter.isException && r.filter.isException())) return true;
  }
  return false;
}

ipcMain.handle('adblock:why', (e, wcId, url) => (fromUI(e) && strictBlocked.get(Number(wcId))?.url === url ? strictBlocked.get(Number(wcId)).code : 0));

// Blocking can be paused for single sites (kept encrypted with your other per-site settings)
function blockingPausedFor(details) {
  let pageUrl = details.resourceType === 'mainFrame' ? details.url : '';
  if (!pageUrl) { try { pageUrl = details.webContents ? details.webContents.getURL() : ''; } catch { /* closing */ } }
  let host = '';
  try { host = new URL(pageUrl).hostname; } catch { return false; }
  const p = videoPrefs[siteKey(host)];
  return !!(p && p.noBlock);
}

// Sites see an ordinary Chrome, not "Sultan" or "Electron": that would name the app in every
// site's logs, make you easy to recognise, and make some sites (Google sign-in) refuse to work
const cleanUserAgent = () => app.userAgentFallback
  .replace(/ Sultan\/\S+/gi, '').replace(/ Electron\/\S+/g, '')
  .replace(/Chrome\/(\d+)\.[\d.]+/, 'Chrome/$1.0.0.0'); // Chrome itself only shows the main version

// Google refuses to sign in "embedded" browsers built on Electron, even when they look like Chrome.
// On Google's sign-in pages only, Sultan shows itself as an up-to-date Firefox, which Google accepts.
// (Firefox ships a new version every 4 weeks; the number is worked out from today's date.)
function firefoxUserAgent(now = Date.now()) {
  const v = 128 + Math.max(0, Math.floor((now - Date.UTC(2024, 6, 9)) / (28 * 864e5)));
  const os = process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64'
    : process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10.15' : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${os}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
}
const GOOGLE_SIGNIN_HOSTS = new Set(['accounts.google.com', 'accounts.youtube.com']);
const CHROME_MAJOR = (process.versions.chrome || '0').split('.')[0];
const CHROME_PLATFORM = process.platform === 'win32' ? '"Windows"' : process.platform === 'darwin' ? '"macOS"' : '"Linux"';
function chromeBrandHeader(full) {
  const v = (n) => (full ? n + '.0.0.0' : n);
  return `"Chromium";v="${v(CHROME_MAJOR)}", "Google Chrome";v="${v(CHROME_MAJOR)}", "Not_A Brand";v="${v('24')}"`;
}
// The page preloads ask which identity to show (answered synchronously, before the page's own scripts run)
ipcMain.on('sultan:identity', (e) => { e.returnValue = { google: settings.googleIdentity === 'firefox' ? 'firefox' : 'chrome', popout: settings.videoPopout !== false }; });
function isGoogleSignIn(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && GOOGLE_SIGNIN_HOSTS.has(x.hostname.toLowerCase()); } catch { return false; }
}
// Pages read the browser name in the tab itself, so it is switched when a tab goes to or leaves Google sign-in
function matchUserAgent(wc, url) {
  try {
    const want = isGoogleSignIn(url) && settings.googleIdentity === 'firefox' ? firefoxUserAgent() : app.userAgentFallback;
    if (wc.getUserAgent() !== want) wc.setUserAgent(want);
  } catch { /* closed */ }
}

function setupSession() {
  const ses = session.fromPartition(PARTITION);
  app.userAgentFallback = cleanUserAgent();
  ses.setUserAgent(app.userAgentFallback);

  // Camera, mic, location and notifications: you're asked once per site, and your answer is kept
  // (encrypted, per site). Everything else that could identify or track you stays off.
  ses.setPermissionRequestHandler(permissionRequest);
  ses.setPermissionCheckHandler(permissionCheck);
  ses.setDevicePermissionHandler(() => false);
  asks.watchSession(ses);

  ses.webRequest.onBeforeRequest((details, cb) => {
    if (details.resourceType === 'mainFrame') noteForm(details);
    let url;
    try { url = new URL(details.url); } catch { return cb({}); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return cb({});
    if (/\.m3u8$/i.test(url.pathname)) noteStream(details.webContentsId, details.url);

    const harm = harmful(details, url); // also where ad blocking is paused
    if (harm) {
      if (details.resourceType === 'mainFrame') stopPage(details, harm === 'scam' ? 2002 : 2003); else countBlocked(details);
      return cb({ cancel: true });
    }
    const adblockOn = settings.adblock && !blockingPausedFor(details);
    if (adblockOn && isBlockedHost(url.hostname)) { countBlocked(details); return cb({ cancel: true }); }

    // Tracking tags in links (fbclid, gclid, ...) are taken off before the page opens, as Brave does
    if (adblockOn && (details.resourceType === 'mainFrame' || details.resourceType === 'subFrame') && url.search) {
      let changed = false;
      for (const k of [...url.searchParams.keys()]) if (TRACKING_PARAMS.has(k)) { url.searchParams.delete(k); changed = true; }
      if (changed) return cb({ redirectURL: url.toString() });
    }

    const upgrade = () => {
      if (url.protocol === 'http:' && settings.httpsOnly !== false && !localAddress(url.hostname) && !httpAllowed.has(url.hostname.toLowerCase())) {
        const from = url.toString();
        url.protocol = 'https:';
        // a page that only exists on http gets a "Continue to the insecure site" choice, not a dead end
        if (details.resourceType === 'mainFrame') httpsUpgraded.set(details.webContentsId, { https: url.toString(), http: from });
        return cb({ redirectURL: url.toString() });
      }
      return cb(extensions ? extensions.decide(details) : {});
    };

    if (adblockOn && blocker && strictAdPage(details)) {
      stopPage(details, 2001);
      return cb({ cancel: true });
    }
    if (adblockOn && blocker && maybeCloaked(details, url)) {
      // waits at most a moment for the answer: a slow lookup never holds the page up
      return Promise.race([cloakedTracker(details, url).catch(() => false), new Promise((r) => setTimeout(() => r(false), 350))]).then((cloaked) => {
        if (cloaked) { countBlocked(details); return cb({ cancel: true }); }
        blocker.onBeforeRequest(details, (result) => {
          if (result && result.cancel) countBlocked(details);
          if (result && (result.cancel || result.redirectURL)) return cb(result);
          upgrade();
        });
      });
    }
    if (adblockOn && blocker) {
      return blocker.onBeforeRequest(details, (result) => {
        if (result && result.cancel) countBlocked(details);
        if (result && (result.cancel || result.redirectURL)) return cb(result);
        upgrade();
      });
    }
    upgrade();
  });

  // Third-party cookies: never sent, never stored
  ses.webRequest.onBeforeSendHeaders((details, cb) => {
    if (details.resourceType === 'mainFrame' && details.method === 'POST') { const f = sentForms.get(details.webContentsId); if (f) f.type = details.requestHeaders['Content-Type'] || ''; }
    // Links can report your click to someone else on the side (<a ping>). Nothing on a page needs that.
    if (settings.adblock && details.resourceType === 'ping' && 'Ping-To' in details.requestHeaders) { countBlocked(details); return cb({ cancel: true }); }
    let headers = null;
    if (settings.blockThirdPartyCookies && isThirdParty(details)) {
      headers = { ...details.requestHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'cookie') delete headers[k];
    }
    // Every request names the browser the way Google Chrome does (the engine's own hints only say "Chromium")
    const chromeHints = settings.googleIdentity !== 'firefox' || !isGoogleSignIn(details.url);
    if (chromeHints && /^https:/i.test(details.url)) {
      // A real Chrome sends these three on every secure request; Sultan's engine leaves them out when the
      // browser name is customised, which is itself a sign of an unusual browser. So they are always set.
      headers = headers || { ...details.requestHeaders };
      for (const k of Object.keys(headers)) {
        const l = k.toLowerCase();
        if (l === 'sec-ch-ua' || l === 'sec-ch-ua-mobile' || l === 'sec-ch-ua-platform') delete headers[k];
        else if (l === 'sec-ch-ua-full-version-list') headers[k] = chromeBrandHeader(true);
      }
      headers['sec-ch-ua'] = chromeBrandHeader(false);
      headers['sec-ch-ua-mobile'] = '?0';
      headers['sec-ch-ua-platform'] = CHROME_PLATFORM;
    }
    // Optional: on Google sign-in, every request there says Firefox, and leaves out the Chrome-only hints
    if (!chromeHints) {
      headers = headers || { ...details.requestHeaders };
      for (const k of Object.keys(headers)) {
        const l = k.toLowerCase();
        if (l === 'user-agent' || l.startsWith('sec-ch-ua')) delete headers[k];
      }
      headers['User-Agent'] = firefoxUserAgent();
    }
    cb(headers ? { requestHeaders: headers } : {});
  });

  ses.webRequest.onHeadersReceived((details, cb) => {
    // Playlists that don't end in .m3u8 still say what they are in their content type
    const type = Object.entries(details.responseHeaders || {}).find(([k]) => k.toLowerCase() === 'content-type');
    if (type && /mpegurl/i.test(String(type[1]))) noteStream(details.webContentsId, details.url);
    if (settings.blockThirdPartyCookies && isThirdParty(details)) {
      const headers = { ...details.responseHeaders };
      for (const k of Object.keys(headers)) if (k.toLowerCase() === 'set-cookie') delete headers[k];
      return cb({ responseHeaders: headers });
    }
    cb({});
  });

  // Download guard: block programs and scripts (the usual "update your player" malware)
  ses.on('will-download', (_e, item, from) => {
    const name = item.getFilename(), url = item.getURL();
    // A download link that opened a new tab: nothing will ever show there, so the tab goes again
    const own = from && !from.isDestroyed() ? from.getURL() : '', empty = !own || own === 'about:blank';
    const page = empty && from ? cameFrom.get(from.id) || '' : own;
    if (from && empty && from.getType() === 'webview' && mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('tab-was-download', from.id);
    if (settings.downloadGuard && RISKY_EXT.has(path.extname(name).toLowerCase()) && !keptPrograms.has(url)) {
      item.cancel();
      // You decide. After a no, the same tab only gets to ask again when you click something.
      if (from && !from.isDestroyed() && mode === 'real' && (recentGesture(from) || !refusedPrograms.has(from.id))) {
        refusedPrograms.add(from.id);
        const id = from.id;
        asks.keepProgram(page, name).then((yes) => { if (!yes) return; refusedPrograms.delete(id); keptPrograms.add(url); downloadFrom(from, url, page); });
      } else notify('Blocked risky download: ' + name);
      return;
    }
    // Saved with the video button: suggest the page's title as the file name
    let saveName = name;
    const title = videoNames.get(item.getURL());
    if (title !== undefined) {
      videoNames.delete(item.getURL());
      const ext = path.extname(name).toLowerCase() || '.mp4';
      const clean = String(title).replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (clean) saveName = clean + ext;
      item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('downloads'), saveName) });
    }
    // Tests set SULTAN_DOWNLOAD_DIR to skip the Save dialog (it can't be driven automatically)
    if (process.env.SULTAN_DOWNLOAD_DIR) item.setSavePath(path.join(process.env.SULTAN_DOWNLOAD_DIR, saveName));
    else if (mode === 'real' && mainWin && !bossActive) downloadLocations.apply(mainWin, item, saveName);
    const id = ++downloadSeq;
    downloads.set(id, item);
    const started = Date.now();
    const report = (state, result) => {
      if (!mainWin || mainWin.isDestroyed() || !downloads.has(id)) return;
      mainWin.webContents.send('download', {
        canOpenAfter: !result && mode === 'real' && downloadActions.eligibleImage(item),
        openAfter: !result && downloadActions.requested(item),
        id, started, retryable: !!result?.retry, speed: item.getCurrentBytesPerSecond(),
        name: item.getFilename(), state: result ? state : 'progressing', paused: item.isPaused(),
        received: item.getReceivedBytes(), total: item.getTotalBytes(), path: item.getSavePath() ? path.basename(item.getSavePath()) : '',
      });
    };
    report('progressing');
    item.on('updated', (_e, state) => { report(state); taskbarProgress(); });
    item.once('done', (_e, state) => {
      if (downloads.get(id) !== item) return;
      const result = downloadActions.finished(item, state);
      downloads.set(id, result);
      report(state, result);
      taskbarProgress();
      const owner = mainWin;
      const current = () => !!owner && owner === mainWin && !owner.isDestroyed() &&
        mode === 'real' && !bossActive && downloads.get(id) === result;
      downloadActions.openCompletedImage(item, state, current, file => shell.openPath(file))
        .catch(() => { if (current()) notify(T('Not available.')); });
      if (state === 'completed') notify('Saved: ' + name);
      else if (state === 'interrupted') notify('Download failed: ' + name);
    });
  });
}

// Sultan's button in the taskbar fills up while something downloads
function taskbarProgress() {
  if (!mainWin || mainWin.isDestroyed()) return;
  let got = 0, all = 0;
  for (const d of downloads.values()) if (typeof d.getState === 'function' && d.getState() === 'progressing' && d.getTotalBytes() > 0) { got += d.getReceivedBytes(); all += d.getTotalBytes(); }
  mainWin.setProgressBar(all ? Math.min(1, got / all) : -1);
}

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

/* ====================== hiding ad boxes (cosmetic filtering) ====================== */
// Blocking the ad itself can leave an empty box. The filter lists also say which page elements are
// ads, so Sultan hides those too: it reads the page's class and id names (read only) and adds the
// matching "hide this" styles. Pages with blocking paused are left alone.
const cosmeticsKey = new Map(); // tab id -> the style sheet added to its current page
async function applyCosmetics(wc) {
  if (!settings.adblock || !blocker || wc.isDestroyed()) return;
  let u;
  try { u = new URL(wc.getURL()); } catch { return; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
  const pref = videoPrefs[siteKey(u.hostname)];
  if (pref && pref.noBlock) return;
  let dom;
  try {
    dom = await wc.executeJavaScript(`(() => {
      const c = new Set(), i = new Set(), h = new Set();
      for (const e of document.querySelectorAll('[class], [id], a[href]')) {
        if (c.size > 4000) break;
        if (e.id) i.add(e.id);
        for (const x of e.classList) c.add(x);
        if (e.tagName === 'A' && h.size < 500) h.add(e.href);
      }
      return { classes: [...c], ids: [...i], hrefs: [...h] };
    })()`);
  } catch { return; }
  let styles = '';
  let extended = [];
  try {
    let domain = u.hostname;
    try { domain = siteOf(u.href); } catch { /* keep host */ }
    ({ styles, extended } = blocker.getCosmeticsFilters({
      url: u.href, hostname: u.hostname, domain, classes: dom.classes, ids: dom.ids, hrefs: dom.hrefs,
      getInjectionRules: false, getExtendedRules: true, // scripts are handled separately, before the page runs
    }));
  } catch { return; }
  if (extended && extended.length && !wc.isDestroyed()) applyExtended(wc, extended);
  if (!styles || wc.isDestroyed()) return;
  try {
    const old = cosmeticsKey.get(wc.id);
    if (old && old.url === u.href) await wc.removeInsertedCSS(old.key).catch(() => {});
    const key = await wc.insertCSS(styles, { cssOrigin: 'user' });
    cosmeticsKey.set(wc.id, { key, url: u.href });
  } catch { /* page went away */ }
}

/* ---------- extended hiding rules (":has-text(...)", ":upward(...)" etc., as Brave and uBlock support) ---------- */
// The lists' rules that plain CSS can't express are matched by Ghostery's selector engine, run in Sultan's
// own isolated world (the page can't see it): matching elements get the marker the hiding style already
// targets, again whenever the page changes (at most twice a second).
let extendedLib = null;
function extendedLibrary() {
  if (extendedLib === null) {
    try {
      // the package's main file sits in dist/commonjs/; its ready-made browser bundle is next to that folder
      const main = require.resolve('@ghostery/adblocker-extended-selectors');
      let dir = path.dirname(main);
      while (dir && path.basename(dir) !== 'dist' && path.dirname(dir) !== dir) dir = path.dirname(dir);
      extendedLib = fs.readFileSync(path.join(dir, 'adblocker.umd.min.js'), 'utf8');
    } catch { extendedLib = ''; }
  }
  return extendedLib;
}
function applyExtended(wc, rules) {
  const lib = extendedLibrary();
  if (!lib) return;
  const list = rules.slice(0, 500).map((r) => ({ ast: r.ast, attribute: r.attribute, remove: !!r.remove }));
  const code = `(() => {
    if (!globalThis.__sultanSX) { ${lib}\n; globalThis.__sultanSX = globalThis.adblocker; }
    const sx = globalThis.__sultanSX;
    if (!sx || !sx.querySelectorAll) return;
    globalThis.__sultanSXRules = ${JSON.stringify(list)};
    const run = () => {
      for (const r of globalThis.__sultanSXRules) {
        let found = [];
        try { found = sx.querySelectorAll(document.documentElement, r.ast); } catch (e) { continue; }
        for (const el of found) { if (r.remove) el.remove(); else if (r.attribute && !el.hasAttribute(r.attribute)) el.setAttribute(r.attribute, ''); }
      }
    };
    run();
    if (!globalThis.__sultanSXObs) {
      let pending = null;
      globalThis.__sultanSXObs = new MutationObserver(() => { if (pending) return; pending = setTimeout(() => { pending = null; run(); }, 500); });
      globalThis.__sultanSXObs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    }
  })();`;
  try { wc.executeJavaScriptInIsolatedWorld(1999, [{ code }]).catch(() => {}); } catch { /* page gone */ }
}

/* ====================== saving streamed videos (HLS) ====================== */
// Many sites send video as a playlist of small pieces. Sultan notes the playlists each tab loads,
// then fetches the pieces in order and joins them into one file. Encrypted streams, live streams
// and streams with separate sound are left alone.
const streamsSeen = new Map(); // tab id -> [{ url, at }] (memory only)
function noteStream(wcId, url) {
  if (!wcId) return;
  const list = (streamsSeen.get(wcId) || []).filter((s) => s.url !== url);
  list.push({ url, at: Date.now() });
  streamsSeen.set(wcId, list.slice(-12));
}
// The engine holds back every script Sultan runs in a page until the whole page has loaded, and one picture that never
// arrives makes that forever. Sultan's scripts only need the page's content, so from then on they run at once.
app.on('web-contents-created', (_e, wc) => {
  if (wc.getType() !== 'webview') return;
  let ready = false;
  wc.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) ready = false; });
  wc.on('dom-ready', () => { ready = true; });
  for (const name of ['executeJavaScript', 'executeJavaScriptInIsolatedWorld']) {
    const run = wc[name];
    wc[name] = function (...args) {
      if (!ready) return run.apply(wc, args);
      wc.isLoadingMainFrame = () => false; // what the engine asks, right at the start of the call
      try { return run.apply(wc, args); } finally { delete wc.isLoadingMainFrame; }
    };
  }
});
app.on('web-contents-created', (_e, wc) => {
  wc.once('destroyed', () => { streamsSeen.delete(wc.id); cosmeticsKey.delete(wc.id); blockedCount.delete(wc.id); });
  if (wc.getType() === 'webview') {
    wc.on('dom-ready', () => applyCosmetics(wc));
    wc.on('did-finish-load', () => applyCosmetics(wc)); // again once ads that load late are in
  }
  // A new page forgets the old page's streams
  wc.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument) return;
    streamsSeen.delete(wc.id);
    if (blockedCount.has(wc.id)) { blockedCount.delete(wc.id); sendBlocked(); } // a new page starts at 0
  });
});

function parsePlaylist(text, base) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines[0] !== '#EXTM3U') return null;
  const abs = (u) => new URL(u, base).href;
  const attrs = (line) => {
    const out = {};
    for (const m of line.replace(/^#[^:]*:/, '').matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) out[m[1]] = m[2].replace(/^"|"$/g, '');
    return out;
  };
  const pl = { variants: [], audio: [], segments: [], keyed: false, ended: false, map: null, byteRange: false, duration: 0 };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('#EXT-X-STREAM-INF')) {
      const a = attrs(l);
      const uri = lines[i + 1] && !lines[i + 1].startsWith('#') ? lines[++i] : null;
      if (uri) pl.variants.push({ url: abs(uri), bandwidth: Number(a.BANDWIDTH) || 0, height: Number((a.RESOLUTION || '').split('x')[1]) || 0, audio: a.AUDIO || '' });
    } else if (l.startsWith('#EXT-X-MEDIA') && /TYPE=AUDIO/.test(l)) {
      const a = attrs(l);
      if (a.URI) pl.audio.push({ group: a['GROUP-ID'] || '', url: abs(a.URI), def: a.DEFAULT === 'YES' });
    } else if (l.startsWith('#EXT-X-KEY') || l.startsWith('#EXT-X-SESSION-KEY')) {
      if (!/METHOD=NONE/.test(l)) pl.keyed = true;
    } else if (l.startsWith('#EXT-X-MAP')) {
      const a = attrs(l);
      if (a.URI) pl.map = abs(a.URI);
    } else if (l.startsWith('#EXT-X-BYTERANGE')) {
      pl.byteRange = true;
    } else if (l.startsWith('#EXTINF:')) {
      const d = parseFloat(l.slice(8)) || 0;
      pl.duration += d;
      (pl.durations = pl.durations || []).push(d);
    } else if (l === '#EXT-X-ENDLIST') {
      pl.ended = true;
    } else if (!l.startsWith('#')) {
      pl.segments.push(abs(l));
    }
  }
  return pl;
}

async function fetchStreamPart(ses, url, referrer, asText, signal) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal && signal.aborted) throw new Error('cancelled');
    try {
      // Sent like the page's own player would: with the page as referrer and origin
      let origin = '';
      try { origin = new URL(referrer).origin; } catch { /* no page */ }
      const headers = referrer ? { Referer: referrer, ...(origin && origin !== new URL(url).origin ? { Origin: origin } : {}) } : {};
      const r = await ses.fetch(url, { credentials: 'include', headers, referrer: referrer || undefined, signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return asText ? await r.text() : Buffer.from(await r.arrayBuffer());
    } catch (err) {
      if (signal && signal.aborted) throw new Error('cancelled');
      lastErr = err; await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// Works out which stream the tab is playing and checks it can be saved. A page can load several
// (hover previews, ads), so the longest one is taken to be the video you're watching.
async function pickStream(ses, wcId, pageUrl, allowSeparate) {
  const seen = (streamsSeen.get(wcId) || []).slice().reverse().slice(0, 8);
  if (!seen.length) return { error: 'No streamed video found. Start the video playing, then try again.' };
  const read = async (url) => { try { return parsePlaylist(await fetchStreamPart(ses, url, pageUrl, true), url); } catch { return null; } };
  const lists = new Map(); // url -> parsed playlist
  for (const s of seen) if (!lists.has(s.url)) { const pl = await read(s.url); if (pl) lists.set(s.url, pl); }
  // Quality of each variant, from the master playlists that list them
  const heightOf = new Map();
  const soundOf = new Map();   // picture-only variant -> its separate sound playlist
  const notMain = new Set();   // sound playlists, and picture-only ones we can't use
  let problem = null;
  for (const pl of [...lists.values()].filter((p) => p.variants.length)) {
    if (pl.keyed) { problem = problem || 'encrypted'; continue; }
    const best = pl.variants.slice().sort((a, b) => (b.height - a.height) || (b.bandwidth - a.bandwidth))[0];
    for (const a of pl.audio) notMain.add(a.url);
    const group = best.audio ? pl.audio.filter((a) => a.group === best.audio) : [];
    if (group.length) {
      if (!allowSeparate) { for (const v of pl.variants) notMain.add(v.url); problem = problem || 'audio'; continue; }
      const sound = group.find((a) => a.def) || group[0];
      soundOf.set(best.url, sound.url);
      if (!lists.has(sound.url)) { const m = await read(sound.url); if (m) lists.set(sound.url, m); }
    }
    for (const v of pl.variants) heightOf.set(v.url, { height: v.height, bandwidth: v.bandwidth, best: v === best });
    if (!lists.has(best.url)) { const m = await read(best.url); if (m) lists.set(best.url, m); }
  }
  const candidates = [...lists.entries()].filter(([url, pl]) => pl.segments.length && !notMain.has(url))
    .map(([url, pl]) => ({ url, pl, height: (heightOf.get(url) || {}).height || 0, bandwidth: (heightOf.get(url) || {}).bandwidth || 0,
      sound: soundOf.has(url) && lists.get(soundOf.get(url)) ? { url: soundOf.get(url), pl: lists.get(soundOf.get(url)) } : null }));
  // Longest first (rounded, so two qualities of the same video tie), then the best quality
  candidates.sort((a, b) => (Math.round(b.pl.duration) - Math.round(a.pl.duration)) || (b.height - a.height) || (b.bandwidth - a.bandwidth));
  const media = candidates[0];
  if (!media) {
    if (problem === 'encrypted') return { error: 'This video is encrypted, so it can’t be saved.' };
    if (problem === 'audio') return { error: 'This site sends the sound separately from the picture. Save it to Private videos instead: Sultan plays both together there.' };
    return { error: 'The video couldn’t be read. Try again while it plays.' };
  }
  if (media.pl.keyed) return { error: 'This video is encrypted, so it can’t be saved.' };
  if (media.pl.byteRange) return { error: 'This video is stored in a way Sultan can’t save yet.' };
  if (!media.pl.ended) return { error: 'This is a live stream, so it can\u2019t be saved.' };
  if (media.sound && (media.sound.pl.keyed || !media.sound.pl.ended || media.sound.pl.byteRange)) return { error: 'The sound of this video can\u2019t be saved.' };
  return { media };
}

// A download in the Downloads panel, with the same controls as a normal one
class StreamDownload {
  constructor(ses, media, savePath, referrer, sink, name) {
    Object.assign(this, { ses, media, savePath, referrer, name });
    this.sink = sink || new FileSink(savePath);
    this.state = 'progressing'; this.paused = false; this.cancelled = false;
    this.received = 0; this.total = 0; this.done = 0; this.waiters = [];
    this.listeners = [];
    this.abort = new AbortController();
  }
  getFilename() { return this.name || path.basename(this.savePath); }
  getSavePath() { return this.savePath; }
  getState() { return this.state; }
  isPaused() { return this.paused; }
  canResume() { return this.paused && this.state === 'progressing'; }
  getReceivedBytes() { return this.received; }
  getTotalBytes() { return this.total; }
  pause() { this.paused = true; this.emit(); }
  resume() { this.paused = false; this.waiters.splice(0).forEach((w) => w()); this.emit(); }
  cancel() {
    if (this.state !== 'progressing') return;
    this.cancelled = true;
    this.abort.abort(); // stop the pieces already on their way
    this.resume();
  }
  on(fn) { this.listeners.push(fn); }
  emit() { this.listeners.forEach((fn) => fn(this.state)); }
  async waitIfPaused() { while (this.paused && !this.cancelled) await new Promise((r) => this.waiters.push(r)); }
  async run() {
    const parts = (this.media.pl.map ? [this.media.pl.map] : []).concat(this.media.pl.segments);
    this.partLens = [];          // size of each piece, in order (lets Sultan play a private copy piece by piece)
    const results = new Map();   // pieces fetched but not written yet
    let next = 0;                // next piece to fetch
    let written = 0;             // pieces written to the file, in order
    let failed = null;
    const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    const worker = async () => {
      while (!this.cancelled && !failed) {
        await this.waitIfPaused();
        if (this.cancelled || failed || next >= parts.length) return;
        if (next - written > 24) { await nap(50); continue; } // don't run far ahead (keeps memory low)
        const i = next++;
        try {
          const buf = await fetchStreamPart(this.ses, parts[i], this.referrer, false, this.abort.signal);
          results.set(i, buf);
          this.received += buf.length;
          this.done++;
          this.total = Math.round((this.received / this.done) * parts.length);
          this.emit();
        } catch (err) { failed = err; }
      }
    };
    const writer = async () => {
      while (written < parts.length) {
        if (this.cancelled || failed) return;
        const buf = results.get(written);
        if (!buf) { await nap(30); continue; }
        results.delete(written);
        await this.sink.append(buf);
        this.partLens.push(buf.length);
        written++;
      }
    };
    try {
      await Promise.all([writer(), worker(), worker(), worker(), worker()]);
      if (this.cancelled) throw new Error('cancelled');
      if (failed) throw failed;
      await this.sink.close();
      this.total = this.received;
      this.state = 'completed';
    } catch {
      this.sink.abort();
      this.state = this.cancelled ? 'cancelled' : 'interrupted';
    }
    this.emit();
    return this.state;
  }
}

ipcMain.handle('stream:save', async (e, wcId) => {
  if (!fromUI(e) || mode !== 'real') return { error: 'Not available.' };
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.getType() !== 'webview') return { error: 'No video found.' };
  const ses = session.fromPartition(PARTITION);
  const pageUrl = wc.getURL();
  const found = await pickStream(ses, wc.id, pageUrl);
  if (found.error) return found;
  const ext = found.media.pl.map ? '.mp4' : '.ts';
  const title = (wc.getTitle() || 'video').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'video';
  let savePath;
  if (process.env.SULTAN_DOWNLOAD_DIR) savePath = path.join(process.env.SULTAN_DOWNLOAD_DIR, title + ext);
  else {
    const r = await dialog.showSaveDialog(mainWin, {
      title: T('Save video'), defaultPath: path.join(app.getPath('downloads'), title + ext),
      filters: [{ name: T(ext === '.mp4' ? 'MP4 video' : 'MPEG-TS video (plays in VLC and most players)'), extensions: [ext.slice(1)] }],
    });
    if (r.canceled || !r.filePath) return { cancelled: true };
    savePath = r.filePath;
  }
  const item = new StreamDownload(ses, found.media, savePath, pageUrl);
  trackDownload(item);
  return { ok: true, name: item.getFilename(), height: found.media.height || 0 };
});

/* ====================== private videos (encrypted, only playable in Sultan) ====================== */
// Each video is stored in pieces of 1 MB, every piece encrypted on its own (AES-256-GCM, with a key
// made from your vault key and the video's id), so any part can be decrypted for seeking without the
// rest. Nothing is ever written to disk unencrypted. The list of videos lives in the encrypted vault.
const PIECE = 1024 * 1024;
const PIECE_STORED = PIECE + 28; // 12-byte IV + data + 16-byte tag
const videoDir = () => userFile('videos');
const videoFile = (id) => path.join(videoDir(), id + '.svid');
const videoKey = (id) => Buffer.from(crypto.hkdfSync('sha256', vaultKey, Buffer.from(id), Buffer.from('sultan-video'), 32));
const pieceAad = (id, n) => Buffer.from(id + ':' + n);

class VaultSink {
  constructor(id) { // id: the video's id, or id + '-a' for its separate sound
    this.id = id; this.key = videoKey(id); this.buf = []; this.bufLen = 0; this.n = 0; this.size = 0;
    fs.mkdirSync(videoDir(), { recursive: true });
    this.tmp = videoFile(id) + '.part';
    fs.writeFileSync(this.tmp, Buffer.alloc(0));
  }
  async writePiece(plain) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(pieceAad(this.id, this.n++));
    const enc = Buffer.concat([c.update(plain), c.final()]);
    await fs.promises.appendFile(this.tmp, Buffer.concat([iv, enc, c.getAuthTag()]));
  }
  async append(data) {
    this.buf.push(data); this.bufLen += data.length; this.size += data.length;
    if (this.bufLen < PIECE) return;
    let all = Buffer.concat(this.buf);
    while (all.length >= PIECE) { await this.writePiece(all.subarray(0, PIECE)); all = all.subarray(PIECE); }
    this.buf = all.length ? [Buffer.from(all)] : []; this.bufLen = all.length;
  }
  async close() {
    if (this.bufLen) await this.writePiece(Buffer.concat(this.buf));
    this.buf = []; this.bufLen = 0;
    fs.renameSync(this.tmp, videoFile(this.id));
  }
  abort() { try { fs.unlinkSync(this.tmp); } catch { /* not there */ } }
}
class FileSink {
  constructor(file) { this.file = file; this.tmp = file + '.part'; fs.writeFileSync(this.tmp, Buffer.alloc(0)); }
  async append(data) { await fs.promises.appendFile(this.tmp, data); }
  async close() { fs.renameSync(this.tmp, this.file); }
  abort() { try { fs.unlinkSync(this.tmp); } catch { /* not there */ } }
}

// Reads bytes [start, end] of a private video, decrypting only the pieces needed
async function readVideoRange(entry, start, end, fd, key) { // entry: { id, size } of one stored file
  const out = [];
  for (let n = Math.floor(start / PIECE); n * PIECE <= end; n++) {
    const plainLen = Math.min(PIECE, entry.size - n * PIECE);
    const stored = Buffer.alloc(plainLen + 28);
    await fd.read(stored, 0, stored.length, n * PIECE_STORED);
    const d = crypto.createDecipheriv('aes-256-gcm', key, stored.subarray(0, 12));
    d.setAAD(pieceAad(entry.id, n));
    d.setAuthTag(stored.subarray(12 + plainLen));
    const plain = Buffer.concat([d.update(stored.subarray(12, 12 + plainLen)), d.final()]);
    const from = Math.max(0, start - n * PIECE);
    const to = Math.min(plainLen, end - n * PIECE + 1);
    out.push(plain.subarray(from, to));
  }
  return Buffer.concat(out);
}

const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ts': 'video/mp2t', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska' };
function registerVideoProtocol() {
  const ses = session.fromPartition(PARTITION);
  ses.protocol.handle('sultan-video', async (req) => {
    const notFound = () => new Response('Not available', { status: 404 });
    if (mode !== 'real' || !vaultKey) return notFound(); // locked or decoy: nothing plays
    if (/^https?:/i.test(req.referrer || '')) return notFound(); // a web page can't embed your videos
    let id; let what;
    try { [, id, what] = new URL(req.url).pathname.split('/'); } catch { return notFound(); }
    const entry = privateVideos.find((v) => v.id === id);
    if (!entry) return notFound();
    const page = (body, type) => new Response(body, { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
    if (what === 'play') return page(playerPage(entry), 'text/html; charset=utf-8');
    if (what === 'player.js') {
      try { return page(await fs.promises.readFile(require.resolve('hls.js/dist/hls.min.js')), 'text/javascript'); } catch { return notFound(); }
    }
    if (what === 'master.m3u8' && entry.sound) {
      return page('#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Sound",DEFAULT=YES,AUTOSELECT=YES,URI="audio.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,AUDIO="a"\nindex.m3u8\n', 'application/vnd.apple.mpegurl');
    }
    if (what === 'index.m3u8' || (what === 'audio.m3u8' && entry.sound)) {
      if (!entry.hls) return notFound();
      const lay = what === 'audio.m3u8' ? entry.sound : entry.hls;
      const dataName = what === 'audio.m3u8' ? 'adata' : 'data';
      // A playlist of the original pieces, as byte ranges of the one stored file
      const lines = ['#EXTM3U', '#EXT-X-VERSION:6', '#EXT-X-PLAYLIST-TYPE:VOD',
        '#EXT-X-TARGETDURATION:' + Math.ceil(Math.max(1, ...lay.parts.map((x) => x[0])))];
      let off = 0;
      if (lay.init) { lines.push('#EXT-X-MAP:URI="' + dataName + '",BYTERANGE="' + lay.init + '@0"'); off = lay.init; }
      for (const [dur, len] of lay.parts) { lines.push('#EXTINF:' + dur.toFixed(3) + ',', '#EXT-X-BYTERANGE:' + len + '@' + off, dataName); off += len; }
      lines.push('#EXT-X-ENDLIST');
      return page(lines.join('\n') + '\n', 'application/vnd.apple.mpegurl');
    }
    const file = what === 'adata' && entry.sound ? { id: entry.id + '-a', size: entry.sound.size } : { id: entry.id, size: entry.size };
    const size = file.size;
    let start = 0; let end = size - 1; let partial = false;
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
    if (m) {
      partial = true;
      if (m[1]) start = Number(m[1]);
      if (m[2]) end = Math.min(size - 1, Number(m[2]));
      if (!m[1] && m[2]) { start = Math.max(0, size - Number(m[2])); end = size - 1; }
      if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
      end = Math.min(end, start + 8 * PIECE - 1); // answer in pieces of up to 8 MB; the player asks for more
    }
    let fd;
    try {
      fd = await fs.promises.open(videoFile(file.id), 'r');
      const body = await readVideoRange(file, start, end, fd, videoKey(file.id));
      const headers = { 'Content-Type': what === 'adata' ? 'audio/mp4' : entry.mime || 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(body.length), 'Cache-Control': 'no-store' };
      if (partial) headers['Content-Range'] = 'bytes ' + start + '-' + (start + body.length - 1) + '/' + size;
      return new Response(body, { status: partial ? 206 : 200, headers });
    } catch { return notFound(); } finally { if (fd) await fd.close().catch(() => {}); }
  });
}

// The page a private video plays in (served from the same private address, so nothing else can read it)
function playerPage(entry) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(entry.title)}</title>
<style>html,body{margin:0;height:100%;background:#000}video{width:100%;height:100%;object-fit:contain;background:#000;outline:none}</style></head>
<body><video id="v" controls autoplay></video>
${entry.hls ? '<script src="player.js"></script>' : ''}
<script>
const v = document.getElementById('v');
${entry.hls
    ? "if (window.Hls && Hls.isSupported()) { const h = new Hls({ enableWorker: false }); h.loadSource('" + (entry.sound ? 'master' : 'index') + ".m3u8'); h.attachMedia(v); } else { v.src = 'index.m3u8'; }"
    : "v.src = 'data';"}
// Carry on where you stopped last time
const resumeAt = ${Number(entry.pos) || 0};
if (resumeAt > 0) v.addEventListener('loadedmetadata', () => { if (resumeAt < v.duration - 15) v.currentTime = resumeAt; }, { once: true });
</script></body></html>`;
}

function addPrivateVideo(entry) {
  privateVideos.unshift(entry);
  saveVault();
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('videos-changed', privateVideos);
}
const cleanTitle = (t) => String(t || 'video').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'video';

// A direct video file, fetched straight into the vault (never written to disk in the clear)
class DirectToVault {
  constructor(ses, url, referrer, sink, name) {
    Object.assign(this, { ses, url, referrer, sink, name });
    this.state = 'progressing'; this.paused = false; this.cancelled = false; this.received = 0; this.total = 0;
    this.listeners = []; this.waiters = []; this.abort = new AbortController();
  }
  getFilename() { return this.name; } getSavePath() { return ''; } getState() { return this.state; } isPaused() { return this.paused; }
  canResume() { return this.paused && this.state === 'progressing'; } getReceivedBytes() { return this.received; } getTotalBytes() { return this.total; }
  pause() { this.paused = true; this.emit(); }
  resume() { this.paused = false; this.waiters.splice(0).forEach((w) => w()); this.emit(); }
  cancel() { if (this.state !== 'progressing') return; this.cancelled = true; this.abort.abort(); this.resume(); }
  on(fn) { this.listeners.push(fn); } emit() { this.listeners.forEach((fn) => fn(this.state)); }
  async run() {
    try {
      let origin = '';
      try { origin = new URL(this.referrer).origin; } catch { /* none */ }
      const r = await this.ses.fetch(this.url, { credentials: 'include', signal: this.abort.signal, headers: this.referrer ? { Referer: this.referrer, ...(origin && origin !== new URL(this.url).origin ? { Origin: origin } : {}) } : {} });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      this.total = Number(r.headers.get('content-length')) || 0;
      this.mime = (r.headers.get('content-type') || '').split(';')[0];
      const reader = r.body.getReader();
      let last = 0;
      for (;;) {
        while (this.paused && !this.cancelled) await new Promise((res) => this.waiters.push(res));
        if (this.cancelled) throw new Error('cancelled');
        const { done, value } = await reader.read();
        if (done) break;
        await this.sink.append(Buffer.from(value));
        this.received += value.length;
        if (Date.now() - last > 250) { last = Date.now(); this.emit(); }
      }
      await this.sink.close();
      this.total = this.received;
      this.state = 'completed';
    } catch {
      this.sink.abort();
      this.state = this.cancelled ? 'cancelled' : 'interrupted';
    }
    this.emit();
    return this.state;
  }
}

function trackDownload(item, onDone) {
  const id = ++downloadSeq;
  downloads.set(id, item);
  const started = Date.now();
  const report = (state) => {
    if (!mainWin || mainWin.isDestroyed() || downloads.get(id) !== item) return;
    mainWin.webContents.send('download', {
      id, started, name: item.getFilename(), state, paused: item.isPaused(), received: item.getReceivedBytes(), total: item.getTotalBytes(),
      path: item.getSavePath() ? path.basename(item.getSavePath()) : 'Private videos', private: !item.getSavePath(),
    });
  };
  item.on(report);
  report('progressing');
  item.run().then((state) => {
    if (state === 'completed') { if (onDone) onDone(); notify((item.getSavePath() ? 'Saved: ' : 'Saved to Private videos: ') + item.getFilename()); }
    else if (state === 'interrupted') notify('Saving the video failed: ' + item.getFilename());
  });
  return id;
}

// Save to the private vault (encrypted), for both streamed and direct videos
ipcMain.handle('video:save-private', async (e, wcId, directUrl, peopleIn) => {
  const people = Array.isArray(peopleIn) ? peopleIn.map((n) => String(n).replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 8) : [];
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { error: 'Not available.' };
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.getType() !== 'webview') return { error: 'No video found.' };
  const ses = session.fromPartition(PARTITION);
  const pageUrl = wc.getURL();
  const title = cleanTitle(wc.getTitle());
  const id = crypto.randomBytes(12).toString('hex');
  if (directUrl) {
    if (!originOf(directUrl)) return { error: 'This video can’t be saved.' };
    const sink = new VaultSink(id);
    const ext = (path.extname(new URL(directUrl).pathname).toLowerCase() || '.mp4').slice(0, 6);
    const item = new DirectToVault(ses, directUrl, pageUrl, sink, title + ext);
    trackDownload(item, () => {
      // Odd addresses (".php?id=…") get a proper video extension from what the server said it is
      const mime = VIDEO_TYPES[ext] || (item.mime && item.mime.startsWith('video/') ? item.mime : 'video/mp4');
      const finalExt = VIDEO_TYPES[ext] ? ext : (Object.keys(VIDEO_TYPES).find((k) => VIDEO_TYPES[k] === mime) || '.mp4');
      addPrivateVideo({ id, title, people, ext: finalExt, mime, size: sink.size, added: Date.now() });
    });
    return { ok: true };
  }
  const found = await pickStream(ses, wc.id, pageUrl, true);
  if (found.error) return found;
  if (mode !== 'real' || !vaultKey) return { error: 'Sultan was locked.' }; // locked while looking for the stream
  const ext = found.media.pl.map ? '.mp4' : '.ts';
  const layout = (item, pl) => {
    const lens = item.partLens.slice();
    const init = pl.map ? lens.shift() : 0;
    const durs = pl.durations || [];
    return { init, parts: lens.map((len, i) => [durs[i] || 0, len]) };
  };
  const sink = new VaultSink(id);
  const item = new StreamDownload(ses, found.media, '', pageUrl, sink, title + ext);
  if (!found.media.sound) {
    trackDownload(item, () => addPrivateVideo({ id, title, people, ext, mime: VIDEO_TYPES[ext], size: sink.size, added: Date.now(), hls: layout(item, found.media.pl) }));
    return { ok: true, height: found.media.height || 0 };
  }
  // Picture and sound come separately: save both, encrypted, and play them together
  const aSink = new VaultSink(id + '-a');
  const aItem = new StreamDownload(ses, found.media.sound, '', pageUrl, aSink, title + ' (sound)');
  let finished = 0;
  const both = () => {
    if (++finished < 2) return;
    addPrivateVideo({ id, title, people, ext, mime: VIDEO_TYPES[ext], size: sink.size, added: Date.now(), hls: layout(item, found.media.pl),
      sound: { size: aSink.size, ...layout(aItem, found.media.sound.pl) } });
  };
  const watchFail = (a, b) => a.on((state) => { if (state === 'interrupted' || state === 'cancelled') { b.cancel(); try { fs.unlinkSync(videoFile(id)); } catch { /* not there */ } try { fs.unlinkSync(videoFile(id + '-a')); } catch { /* not there */ } } });
  watchFail(item, aItem); watchFail(aItem, item);
  trackDownload(item, both);
  trackDownload(aItem, both);
  return { ok: true, height: found.media.height || 0 };
});

ipcMain.handle('videos:list', (e) => (fromUI(e) && mode === 'real' ? privateVideos : []));
// Where you stopped watching (saved a few seconds after it changes, encrypted with the list)
let positionTimer = null;
ipcMain.handle('videos:position', (e, p) => {
  if (!fromUI(e) || mode !== 'real' || !p) return;
  const v = privateVideos.find((x) => x.id === p.id);
  const t = Number(p.t);
  if (!v || !Number.isFinite(t) || t < 0) return;
  v.pos = t;
  clearTimeout(positionTimer);
  positionTimer = setTimeout(saveVault, 3000);
});
// Add a video file from your PC (it's copied in encrypted; the original stays where it is)
const IMPORTABLE = ['.mp4', '.m4v', '.webm', '.mov'];
ipcMain.handle('videos:import', async (e) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { error: 'Not available.' };
  let files;
  if (process.env.SULTAN_DIALOG_PATH) files = [process.env.SULTAN_DIALOG_PATH];
  else {
    const r = await dialog.showOpenDialog(mainWin, { title: T('Add videos to Private videos'), properties: ['openFile', 'multiSelections'], filters: [{ name: T('Videos that play in Sultan'), extensions: IMPORTABLE.map((x) => x.slice(1)) }] });
    if (r.canceled || !r.filePaths.length) return { cancelled: true };
    files = r.filePaths;
  }
  let added = 0;
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (!IMPORTABLE.includes(ext)) continue;
    const id = crypto.randomBytes(12).toString('hex');
    const sink = new VaultSink(id);
    try {
      for await (const chunk of fs.createReadStream(file, { highWaterMark: PIECE })) await sink.append(chunk);
      await sink.close();
      addPrivateVideo({ id, title: cleanTitle(path.basename(file, ext)), ext, mime: VIDEO_TYPES[ext] || 'video/mp4', size: sink.size, added: Date.now() });
      added++;
    } catch { sink.abort(); }
  }
  return added ? { ok: true, added } : { error: 'Only MP4, M4V, WebM and MOV videos can be added (those are the ones Sultan can play).' };
});
ipcMain.handle('videos:remove', (e, id) => {
  if (!fromUI(e) || mode !== 'real') return privateVideos;
  privateVideos = privateVideos.filter((v) => v.id !== id);
  const clean = String(id).replace(/[^a-f0-9]/g, '');
  try { fs.unlinkSync(videoFile(clean)); } catch { /* already gone */ }
  try { fs.unlinkSync(videoFile(clean + '-a')); } catch { /* had no separate sound */ }
  saveVault();
  return privateVideos;
});
ipcMain.handle('videos:rename', (e, id, title) => {
  if (!fromUI(e) || mode !== 'real') return privateVideos;
  const v = privateVideos.find((x) => x.id === id);
  const clean = cleanTitle(title);
  if (v && clean) { v.title = clean; saveVault(); }
  return privateVideos;
});
// Export: decrypt a copy to a normal file you choose (for example to keep on a USB stick)
ipcMain.handle('videos:export', async (e, id) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { error: 'Not available.' };
  const v = privateVideos.find((x) => x.id === id);
  if (!v) return { error: 'That video is gone.' };
  let file;
  if (process.env.SULTAN_DOWNLOAD_DIR) file = path.join(process.env.SULTAN_DOWNLOAD_DIR, v.title + v.ext);
  else {
    const r = await dialog.showSaveDialog(mainWin, { title: T('Export video'), defaultPath: path.join(app.getPath('downloads'), v.title + v.ext) });
    if (r.canceled || !r.filePath) return { cancelled: true };
    file = r.filePath;
  }
  const copyOut = async (stored, out) => {
    let fd;
    try {
      fd = await fs.promises.open(videoFile(stored.id), 'r');
      const key = videoKey(stored.id);
      const sink = new FileSink(out);
      for (let pos = 0; pos < stored.size; pos += 8 * PIECE) await sink.append(await readVideoRange(stored, pos, Math.min(stored.size, pos + 8 * PIECE) - 1, fd, key));
      await sink.close();
    } finally { if (fd) await fd.close().catch(() => {}); }
  };
  try {
    await copyOut({ id: v.id, size: v.size }, file);
    if (v.sound) {
      // Separate sound goes next to it (open both in a player like VLC, or join them with a tool like ffmpeg)
      const soundFile = file.replace(/\.[^.\\/]+$/, '') + ' (sound).m4a';
      await copyOut({ id: v.id + '-a', size: v.sound.size }, soundFile);
      return { ok: true, name: path.basename(file) + ' + ' + path.basename(soundFile) };
    }
    return { ok: true, name: path.basename(file) };
  } catch { return { error: 'The video couldn\u2019t be exported.' }; }
});

// The video button asks where to save: privately inside Sultan, or as a normal file
ipcMain.handle('video:save-menu', (e) => new Promise((resolve) => {
  if (!fromUI(e)) { resolve(null); return; }
  const pick = (a) => () => resolve(a);
  buildMenu([
    { label: 'Save to Private videos (encrypted, only plays in Sultan)', click: pick('private') },
    { label: 'Save as a normal file…', click: pick('file') },
  ]).popup({ window: mainWin, callback: () => resolve(null) });
}));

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
    if (k === 'p') return 'pip';
    if (k === 't') return 'theater';
    if (k === 'o') return 'open-blocked';
    if (k === 'w') return 'watch-later';
    if (k === 'j') return 'skip-back';
    if (k === 'l') return 'skip-forward';
    if (k === 'k') return 'play-pause';
    if (k === 'd') return 'save-video';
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
    width: 420,
    height: 540,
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
    },
  });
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
  return visible ? b : null;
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
  shellLook = look === 'light' ? 'light' : 'dark';
  try { mainWin.setTitleBarOverlay(windowButtons()); } catch { /* not on this system */ }
  lightFollows = follow === true;
  followCursor();
});

function createMainWindow() {
  const bounds = savedBounds();
  mainWin = new BrowserWindow({
    width: bounds ? bounds.width : 1280,
    height: bounds ? bounds.height : 800,
    ...(bounds ? { x: bounds.x, y: bounds.y } : {}),
    minWidth: 860,
    minHeight: 520,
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
    createMainWindow();
    remindIfEngineOld();
    tellUpdateReady();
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
  exportSession = null; // Stop exports before the first await, including during sign-in persistence.
  // the panic key hides Sultan at once, before anything else happens
  if (opts.panic && mainWin && !mainWin.isDestroyed()) { try { mainWin.hide(); } catch { /* closing */ } }
  closeSignInWindows();
  clearTimeout(keepSoonTimer); keepSoonTimer = null;
  if (storageSaveTimer) { clearTimeout(storageSaveTimer); storageSaveTimer = null; try { saveVault(); } catch { /* best effort */ } }
  await Promise.race([keepSignIns().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]); // before the key is forgotten and the session wiped (never holds up a panic lock)
  strictBypass.clear(); strictBlocked.clear(); asks.forget(); mayChange.clear(); wantsChange.clear(); keptPrograms.clear(); refusedPrograms.clear();
  httpAllowed.clear(); certAllowed.clear(); certSeen.clear(); httpsUpgraded.clear(); fpSecret = crypto.randomBytes(32);
  for (const [id, p] of pendingPerms) { pendingPerms.delete(id); clearTimeout(p.timer); try { p.cb(false); } catch { /* gone */ } }
  clearTimeout(tabSaveTimer); tabSaveTimer = null;
  flushVideoPrefs(); // save a just-changed speed/volume before the key is forgotten
  rememberTabs(!!opts.panic);
  openTabs = [];
  // Private videos still being saved stop now: their key is about to be forgotten
  for (const item of downloads.values()) { if ((item instanceof StreamDownload || item instanceof DirectToVault) && !item.getSavePath() && item.getState() === 'progressing') try { item.cancel(); } catch { /* done */ } }
  try { app.clearRecentDocuments(); } catch { /* not on this system */ } // Windows jump list: no recent files
  clearSultanClipboard();
  // Open the lock window first so the app never has zero windows (which would quit it)
  bossActive = false;
  mode = 'real';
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
  if (mainWin) { saveBounds(); mainWin.destroy(); mainWin = null; }
  faviconCache.clear();
  downloads.clear();
  applyIdentity(lockWin);
  await wipeSession();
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
    mainWin.webContents.send('toast', 'Saved to Watch later');
  }
  return true;
}

/* ====================== right-click menus ====================== */

const isWebUrl = (u) => /^https?:\/\//i.test(String(u || ''));

/* ---------- "Hide this element": your own hiding rules, like Brave's and uBlock's element blocker ---------- */
// Right-click an ad that got through > Hide this element. Sultan works out a rule for it, hides it, and hides it
// again on every later visit to that site. Kept per site with your other encrypted site settings.
const PICK_JS = (x, y) => `(() => {
  let el = document.elementFromPoint(${Number(x) || 0}, ${Number(y) || 0});
  const ok = (e) => e && e !== document.body && e !== document.documentElement;
  if (!ok(el)) return { err: 'page' };
  let r = el.getBoundingClientRect();
  // take the box around it as long as that box holds little else (ads sit in wrappers)
  for (let p = el.parentElement; ok(p); p = p.parentElement) {
    const q = p.getBoundingClientRect();
    if (q.width * q.height > r.width * r.height * 1.6 + 2500) break;
    el = p; r = q;
  }
  if (r.width * r.height > innerWidth * innerHeight * 0.8) return { err: 'big' };
  const esc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : v);
  const steady = (c) => /^[A-Za-z_-][\w-]{1,40}$/.test(c) && !/\d{3,}/.test(c) && !/^(active|hover|focus|show|open|visible|hidden|selected)$/i.test(c);
  const part = (e) => {
    if (e.id && steady(e.id)) return '#' + esc(e.id);
    const cls = [...e.classList].filter(steady).slice(0, 3).map((c) => '.' + esc(c)).join('');
    let s = e.tagName.toLowerCase() + cls;
    if (!cls && e.parentElement) { const same = [...e.parentElement.children].filter((c) => c.tagName === e.tagName); if (same.length > 1) s += ':nth-of-type(' + (same.indexOf(e) + 1) + ')'; }
    return s;
  };
  let sel = part(el);
  for (let p = el.parentElement, i = 0; p && i < 4 && document.querySelectorAll(sel).length !== 1 && !sel.startsWith('#'); p = p.parentElement, i++) {
    if (p === document.body) { sel = 'body > ' + sel; break; }
    sel = part(p) + ' > ' + sel;
  }
  el.style.setProperty('display', 'none', 'important');
  return { sel };
})()`;
function hiddenFor(url) {
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return []; const p = videoPrefs[siteKey(u.hostname)]; return p && Array.isArray(p.hide) ? p.hide : []; } catch { return []; }
}
function applyUserHides(contents) {
  const list = hiddenFor(contents.getURL());
  if (list.length) contents.insertCSS(list.join(',\n') + ' { display: none !important; }', { cssOrigin: 'user' }).catch(() => {});
}
async function hideElementAt(contents, x, y) {
  if (mode !== 'real' || !vaultKey) return;
  let host;
  try { host = new URL(contents.getURL()).hostname; } catch { return; }
  let res = null;
  try { res = await contents.executeJavaScriptInIsolatedWorld(1999, [{ code: PICK_JS(x, y) }]); } catch { /* page gone */ }
  if (!res || !res.sel) { notify(res && res.err === 'big' ? 'That\u2019s most of the page, so Sultan left it alone' : 'Nothing to hide there'); return; }
  const k = siteKey(host);
  const cur = { ...(videoPrefs[k] || {}) };
  const list = Array.isArray(cur.hide) ? cur.hide.slice() : [];
  if (!list.includes(res.sel)) list.push(res.sel);
  cur.hide = list.slice(-40);
  videoPrefs[k] = cur;
  saveVault();
  applyUserHides(contents);
  notify('Hidden on ' + k + '. The shield menu can show it again.');
}

// Sultan's own error and sleep pages must not get in the way of Back: without this, Back on an error page
// opened the address that had just failed, which led straight to the same error page again.
function tidyHistory(contents) {
  const nav = contents.navigationHistory;
  const own = (url) => /^file:.*\/(error|sleep)\.html(\?|#|$)/.exec(url || '')?.[1];
  const bare = (url) => String(url).replace(/^https?:/, '');
  try {
    const at = nav.getActiveIndex(), now = nav.getEntryAtIndex(at).url;
    let about = now;
    if (own(now) === 'error') about = new URL(now).searchParams.get('u') || '';
    else if (own(now)) return;
    // [page, failed address, error page] and [page, sleep page, page]: only one of them is a place you visited
    let replaced = !!own(now);
    for (let i = at - 1; i >= 0; i--) {
      const url = nav.getEntryAtIndex(i).url;
      if (own(url)) { nav.removeEntryAtIndex(i); replaced = true; continue; }
      if (replaced && bare(url) === bare(about)) nav.removeEntryAtIndex(i);
      break;
    }
  } catch { /* the tab is closing */ }
}
function showPageMenu(contents, params) {
  if (!mainWin || mainWin.isDestroyed()) return;
  const send = (channel, ...args) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(channel, ...args); };
  const nav = contents.navigationHistory;
  const canBack = nav ? nav.canGoBack() : contents.canGoBack();
  const canForward = nav ? nav.canGoForward() : contents.canGoForward();
  const sep = { type: 'separator' };
  const items = [];

  // spelling: suggestions for the word under the mouse
  if (params.isEditable && params.misspelledWord) {
    const sugg = (params.dictionarySuggestions || []).slice(0, 5);
    for (const w of sugg) items.push({ label: w, click: () => contents.replaceMisspelling(w) });
    if (!sugg.length) items.push({ label: 'No spelling suggestions', enabled: false });
    items.push({ label: 'Add to dictionary', click: () => { try { contents.session.addWordToSpellCheckerDictionary(params.misspelledWord); } catch { /* ignore */ } } });
    items.push(sep);
  }
  if (isWebUrl(params.linkURL)) {
    items.push({ label: 'Open link in new tab', click: () => send('open-tab-behind', params.linkURL, contents.id) });
    items.push({ label: 'Save link to Watch later', click: () => addWatchLater(params.linkURL, params.linkText || params.titleText) });
    items.push({ label: 'Save link\u2026', click: () => downloadFrom(contents, params.linkURL) });
    items.push({ label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) });
    items.push(sep);
  }
  if (params.mediaType === 'image') {
    if (/^(https?|data|blob):/i.test(params.srcURL)) items.push({ label: 'Save image\u2026', click: () => downloadFrom(contents, params.srcURL) });
    items.push({ label: 'Copy image', click: () => contents.copyImageAt(params.x, params.y) });
    if (isWebUrl(params.srcURL)) items.push({ label: 'Copy image address', click: () => clipboard.writeText(params.srcURL) });
    // Google Lens: sends the image's address to Google (only when you choose this)
    if (isWebUrl(params.srcURL)) items.push({ label: 'Search image with Google Lens', click: () => send('open-tab-behind', 'https://lens.google.com/uploadbyurl?url=' + encodeURIComponent(params.srcURL), contents.id) });
    items.push(sep);
  }
  if (params.mediaType === 'video' || params.mediaType === 'audio') {
    if (mode === 'real') items.push({ label: 'Save video\u2026', click: () => send('hotkey', 'save-video') });
    if (isWebUrl(params.srcURL)) items.push({ label: 'Copy video address', click: () => clipboard.writeText(params.srcURL) });
    items.push(sep);
  }
  if (params.isEditable) {
    items.push({ role: 'undo' }, { role: 'redo' }, sep, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { label: 'Paste as plain text', accelerator: 'CmdOrCtrl+Shift+V', registerAccelerator: false, enabled: params.editFlags.canPaste, click: () => contents.pasteAndMatchStyle() }, { role: 'selectAll' });
  } else if (params.selectionText) {
    const text = params.selectionText.trim();
    items.push({ role: 'copy' });
    items.push({
      label: 'Search ' + engine().name + ' for \u201c' + (text.length > 30 ? text.slice(0, 30) + '\u2026' : text) + '\u201d',
      click: () => send('open-tab-behind', SultanSearch.url(engine(), text), contents.id),
    });
  } else {
    items.push({ label: 'Save page to Watch later', enabled: isWebUrl(contents.getURL()), click: () => addWatchLater(contents.getURL(), contents.getTitle()) });
    items.push(sep);
    items.push({ label: 'Back', enabled: canBack, click: () => (nav ? nav.goBack() : contents.goBack()) });
    items.push({ label: 'Forward', enabled: canForward, click: () => (nav ? nav.goForward() : contents.goForward()) });
    items.push({ label: 'Reload', click: () => (shownForms.has(contents.id) ? send('hotkey', 'reload') : contents.reload()) });
    items.push(sep, { role: 'selectAll' });
    if (isWebUrl(contents.getURL())) {
      const tl = (i18n.LANGUAGES.find((l) => l[0] === translateTarget()) || [])[1] || translateTarget();
      items.push(sep,
        { label: T('Translate to') + ' ' + tl, click: () => send('hotkey', 'translate') },
        { label: 'Reader mode', click: () => send('hotkey', 'reader') },
        { label: 'Print\u2026', accelerator: 'CmdOrCtrl+P', click: () => send('hotkey', 'print') });
    }
  }
  if (mode === 'real' && isWebUrl(contents.getURL()) && !params.isEditable) {
    items.push(sep, { label: 'Hide this element (an ad that got through)', click: () => { hideElementAt(contents, params.x, params.y); } });
  }
  while (items.length && items[items.length - 1].type === 'separator') items.pop();
  const menu = buildMenu(items);
  // Extensions name their own entries, so those are not translated
  const more = extensions ? extensions.menuFor(contents, params) : [];
  if (more.length) for (const item of Menu.buildFromTemplate([{ type: 'separator' }, ...more]).items) menu.append(item);
  menu.popup({ window: mainWin });
}

/* ====================== per-page protections ====================== */

/* ====================== redirect guard ====================== */

// What you just clicked (links) or submitted (forms), per tab, for a few seconds.
// A page may only take you to another site, or open one in a new tab, if it matches one of these.
const navIntents = new Map(); // webContents id -> [{ site, at }]
const INTENT_MS = 4000;

function addIntent(wc, url) {
  try {
    const site = siteOf(url);
    const list = (navIntents.get(wc.id) || []).filter((x) => Date.now() - x.at < INTENT_MS);
    list.push({ site, at: Date.now() });
    navIntents.set(wc.id, list.slice(-8));
  } catch { /* not a URL */ }
}
function hasIntent(wc, url) {
  try {
    const site = siteOf(url);
    return (navIntents.get(wc.id) || []).some((x) => x.site === site && Date.now() - x.at < INTENT_MS);
  } catch { return false; }
}

/* ---------- "Sign in with Google" and similar: sign-in windows are allowed ---------- */
// These pages only ever ask you to log in. They open as a small popup window that must stay
// linked to the site that opened it, or the site never learns that you signed in.
const SIGNIN_HOSTS = ['accounts.google.com', 'appleid.apple.com', 'login.microsoftonline.com', 'login.live.com', 'account.live.com'];
const SIGNIN_PATHS = [
  [/(^|\.)facebook\.com$/, /\/dialog\/oauth/],
  [/^(www\.)?discord\.com$/, /^\/(api\/)?oauth2\//],
  [/^(www\.|api\.)?(x|twitter)\.com$/, /^\/(i\/)?oauth/],
  [/^github\.com$/, /^\/login(\/oauth)?/],
  // Paying: these open a small window from a shop and report back to it
  [/(^|\.)(paypal\.com|klarna\.com|klarna\.net|sofort\.com|giropay\.de|paydirekt\.de|wero-wallet\.eu|twint\.ch|mollie\.com|adyen\.com|stripe\.com|stripe\.network|afterpay\.com|clearpay\.co\.uk|affirm\.com|trustly\.com|trustly\.one|shop\.app|squareup\.com|braintreegateway\.com|cardinalcommerce\.com|sumup\.com|revolut\.com)$/, /^\//],
  [/^(pay|payments|wallet)\.(google|amazon|apple)\.(com|[a-z]{2}|com?\.[a-z]{2})$/, /^\//],
];
const isSignInHost = (host) => SIGNIN_HOSTS.includes(host.toLowerCase());
// Any other sign-in: hosts that companies and email providers use for it, and the standard OAuth and SAML requests
const SIGNIN_NAMES = /^(login|signin|sign-in|auth|sso|idp|account|accounts|passport|oauth|identity)\.|\.(okta|auth0|onelogin|b2clogin|amazoncognito)\.com$/;
function isSignIn(u) {
  try {
    const { protocol, hostname, pathname, searchParams } = new URL(u);
    if (protocol !== 'https:') return false;
    const host = hostname.toLowerCase();
    if (SIGNIN_HOSTS.includes(host)) return true;
    if (siteKind(u) || isPopupAd(u, '')) return false; // an ad that only dresses up as one
    if (SIGNIN_NAMES.test(host) || (searchParams.has('client_id') && (searchParams.has('redirect_uri') || searchParams.has('response_type'))) || searchParams.has('SAMLRequest')) return true;
    if (/^(www\.)?amazon\./.test(host) && pathname.startsWith('/ap/')) return true;
    return SIGNIN_PATHS.some(([h, p]) => h.test(host) && p.test(pathname));
  } catch { return false; }
}
const signInWins = new Set();
function closeSignInWindows() {
  for (const w of signInWins) { try { if (!w.isDestroyed()) w.destroy(); } catch { /* gone */ } }
  signInWins.clear();
}

// Pure decision (easy to test): should a page-made navigation from `from` to `to` be stopped?
function redirectBlocked({ from, to, intended, enabled }) {
  if (!enabled || intended) return false;
  // Going to a sign-in page, and the sign-in page sending you back to the site, are never hijacks
  if (isSignIn(to) || isSignIn(from)) return false;
  if (!/^https?:/i.test(String(from)) || !/^https?:/i.test(String(to))) return false; // our own pages, about:blank etc.
  return !sameSite(from, to);
}

// The page script reports clicks and form submits synchronously, so they always arrive before the navigation
ipcMain.on('nav-intent', (e, url, link) => {
  // The page waits for this answer, so it must always be sent, whatever happens
  try { if (e.sender.getType() === 'webview' && typeof url === 'string') { addIntent(e.sender, url); if (link) lastLinks.set(e.sender.id, { url, at: Date.now() }); } } catch { /* ignore */ }
  e.returnValue = true;
});

// One click or key press lets a page open one pop-up, for a few seconds (as in Chrome). Sultan's page script
// reports it from every frame, so a site can't open windows by itself or several at once.
const GESTURE_MS = 5000;
const gestures = new Map(); // tab id -> { at, used }
ipcMain.on('nav-gesture', (e) => {
  try { if (!e.sender.isDestroyed()) gestures.set(e.sender.id, { at: Date.now(), used: false }); } catch { /* closing */ }
  e.returnValue = true;
});
const lastLink = (wc) => { const l = lastLinks.get(wc.id); return l && Date.now() - l.at < 2000 ? l.url : ''; };
const lastLinks = new Map(); // tab id -> the link you clicked last
const recentGesture = (wc) => { const g = gestures.get(wc.id); return !!g && Date.now() - g.at < GESTURE_MS; };
function takeGesture(wc) {
  if (!recentGesture(wc) || gestures.get(wc.id).used) return false;
  gestures.get(wc.id).used = true;
  return true;
}
// Reloading a page that answers a form means sending the form again. The engine would want to ask, has no way to, and
// does nothing at all. So the last form of each tab is remembered, in memory, as long as its answer is on screen.
const sentForms = new Map(), shownForms = new Map(); // tab id -> { url, data, type }
function noteForm({ webContentsId: id, method, url, uploadData }) {
  if (method !== 'POST') return sentForms.delete(id);
  const data = (uploadData || []).map((d) => (d.file ? { type: 'file', filePath: d.file, offset: 0, length: -1, modificationTime: 0 } : { type: 'rawData', bytes: d.bytes }));
  sentForms.set(id, { url, data, type: '' });
}
ipcMain.handle('tab:form-reload', async (e, wcId) => { // true: this page came from a form, and the question has been put
  const wc = fromUI(e) && webContents.fromId(Number(wcId)), form = wc && shownForms.get(wc.id);
  if (!form) return false;
  if (await asks.sendAgain() && !wc.isDestroyed() && shownForms.get(wc.id) === form) wc.loadURL(form.url, { postData: form.data, extraHeaders: form.type ? 'Content-Type: ' + form.type : '' }).catch(() => {});
  return true;
});
// A form that answers in a new tab (invoices, tickets): what was filled in is sent once that tab exists
const formPosts = new Map();
ipcMain.on('tab:send-form', (e, form, wcId) => {
  const wc = fromUI(e) && webContents.fromId(Number(wcId)), post = formPosts.get(form);
  if (!wc || !post || wc.getType() !== 'webview') return;
  formPosts.delete(form);
  const { contentType, boundary, data } = post.postBody;
  wc.once('did-navigate', () => { const nav = wc.navigationHistory; if (nav.length() > 1 && nav.getEntryAtIndex(0).url === 'about:blank') nav.removeEntryAtIndex(0); });
  wc.loadURL(post.url, { postData: data, httpReferrer: post.referrer, extraHeaders: 'Content-Type: ' + contentType + (boundary ? '; boundary=' + boundary : '') }).catch(() => {});
});
// Addresses pages opened in a new tab without a link you clicked: these tabs may not be passed on to another site
const scriptTabs = new Map(); // address -> when

// Calls (Meet, Discord, WhatsApp) need direct connections. They may use the way every site already sees you, but learn
// no address of your home network; where Windows goes through a proxy, nothing goes past it.
function callConnections(wc) {
  const strict = 'disable_non_proxied_udp';
  const set = async () => {
    let direct = false;
    try { direct = (await wc.session.resolveProxy(/^https?:/.test(wc.getURL()) ? wc.getURL() : 'https://example.com')).trim() === 'DIRECT'; } catch { /* unknown: stay strict */ }
    if (!wc.isDestroyed()) wc.setWebRTCIPHandlingPolicy(direct ? 'default_public_interface_only' : strict);
  };
  wc.setWebRTCIPHandlingPolicy(strict);
  set();
  wc.on('did-navigate', set);
}

const asks = require('./page-asks.js')({ app, win: () => mainWin, fromUI: (e) => fromUI(e), recentGesture, lastLink, sameSite, isLocal: localAddress, T: (text) => T(text), notify });
let plainWindow = false; // the window being created now is an ordinary one, not a sign-in
function watchPlainWindow(win, opener) {
  signInWins.add(win);
  win.once('closed', () => signInWins.delete(win));
  try { win.setContentProtection(!!settings.captureProtection); win.removeMenu(); } catch { /* closing */ }
  const wc = win.webContents;
  callConnections(wc);
  asks.watchTab(wc);
  // There is no address bar here, so the title says which site it is
  const name = () => { let host = ''; try { host = new URL(wc.getURL()).hostname; } catch { /* a page written by its opener */ } win.setTitle([host || (() => { try { return new URL(opener).hostname; } catch { return ''; } })(), wc.getTitle()].filter(Boolean).join(' \u2013 ')); };
  win.on('page-title-updated', (e) => { e.preventDefault(); name(); });
  wc.on('did-navigate', name);
  wc.on('context-menu', (_e, params) => showPageMenu(wc, params));
  wc.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && (input.control || input.meta) && input.key.toLowerCase() === 'w') { e.preventDefault(); win.close(); } });
  // The usual trick is to open an empty window and send it to an ad: such a window may not leave the site by itself
  const guard = (e) => {
    if (e.isMainFrame === false) return;
    const at = /^https?:/.test(wc.getURL()) ? wc.getURL() : opener;
    if (e.url.startsWith('file:')) return e.preventDefault();
    if ((settings.blockHarmful === false || !(siteKind(e.url) === 'scam' || adultAd(at, e.url))) && !isPopupAd(e.url, at)
      && (recentGesture(wc) || !redirectBlocked({ from: at, to: e.url, intended: false, enabled: settings.redirectGuard }))) return;
    e.preventDefault();
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('popup-blocked', e.url);
    if (!/^https?:/.test(wc.getURL())) setImmediate(() => { if (!win.isDestroyed()) win.destroy(); });
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  wc.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url) && takeGesture(wc) && !isPopupAd(url, wc.getURL()) && mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('open-tab', url); return { action: 'deny' }; });
}

app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;
  contents.once('destroyed', () => { navIntents.delete(contents.id); gestures.delete(contents.id); cameFrom.delete(contents.id); lastLinks.delete(contents.id); });
  asks.watchTab(contents);
  // Where the current page load began, when nobody asked for it to leave the site (null = you did)
  let guarded = null, opened = false;
  contents.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument) return;
    const opener = tabOpeners.get(e.url);
    tabOpeners.delete(e.url);
    cameFrom.set(contents.id, opener && Date.now() - opener.at < 15000 ? opener.from : ''); // will-navigate comes after this
  });
  contents.on('did-start-navigation', (e) => {
    if (!e.isMainFrame || e.isSameDocument || !scriptTabs.has(e.url)) return;
    if (Date.now() - scriptTabs.get(e.url) < 15000) { guarded = e.url; opened = true; }
    scriptTabs.delete(e.url);
  });
  contents.on('did-navigate', () => { guarded = null; opened = false; });
  contents.on('will-navigate', (e) => { if (e.isMainFrame !== false) { cameFrom.set(contents.id, contents.getURL()); guarded = hasIntent(contents, e.url) || recentGesture(contents) ? null : e.url; opened = false; } });
  contents.on('will-redirect', (e) => {
    if (!e.isMainFrame || !guarded || !redirectBlocked({ from: guarded, to: e.url, intended: hasIntent(contents, e.url), enabled: settings.redirectGuard })) return;
    e.preventDefault();
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(opened ? 'popup-blocked' : 'redirect-blocked', e.url, opened ? contents.id : 0);
    guarded = null; opened = false;
  });

  callConnections(contents);
  watchMedia(contents);

  contents.once('dom-ready', () => throttleContents(contents));
  contents.on('dom-ready', () => { if (mode === 'real') applyUserHides(contents); filterKeys.delete(contents.id); applyPageFilter(contents); });
  contents.once('destroyed', () => filterKeys.delete(contents.id));
  contents.on('context-menu', (_e, params) => showPageMenu(contents, params));
  contents.on('before-input-event', (e, input) => pageKeyHandler(contents, e, input));
  contents.on('zoom-changed', (_e, way) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('wheel-zoom', contents.id, way === 'in' ? 1 : -1); }); // Ctrl and the mouse wheel
  // Esc stops a page that is still loading; the page gets the key as well
  contents.on('before-input-event', (_e, input) => { if (input.type === 'keyDown' && input.key === 'Escape' && contents.isLoadingMainFrame()) contents.stop(); });

  // Popups: new tabs are allowed on the same site, or to a site you just clicked a link to
  contents.setWindowOpenHandler(({ url, disposition, features, referrer, postBody }) => {
    if (settings.blockHarmful !== false && (siteKind(url) === 'scam' || adultAd(contents.getURL(), url))) {
      countBlocked({ webContentsId: contents.id, resourceType: 'popup', url });
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('popup-blocked', url);
      return { action: 'deny' };
    }
    const link = hasIntent(contents, url);
    const allowed = takeGesture(contents) || link; // a clicked link uses up the click too
    if (isSignIn(url) && allowed && mainWin && !mainWin.isDestroyed()) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520, height: 680, parent: mainWin, modal: false, show: true,
          autoHideMenuBar: true, backgroundColor: '#ffffff', icon: iconNow(),
          title: 'Sign in',
          webPreferences: { session: session.fromPartition(PARTITION), preload: path.join(__dirname, 'signin-preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
        },
      };
    }
    // A pop-up ad on the lists stays shut, even after a real click (Brave and uBlock do the same)
    if (isPopupAd(url, contents.getURL()) && !blockingPausedFor({ resourceType: 'popup', webContents: contents })) { countBlocked({ webContentsId: contents.id, resourceType: 'popup', url }); return { action: 'deny' }; }
    // Pages that keep working with the window they opened (an invoice written into it, a chat, a payment step) get a
    // real one. Everything else opens as a tab.
    const own = /^(about:blank|blob:|$)/.test(url);
    if (allowed && !link && mainWin && !mainWin.isDestroyed() && (own || (disposition === 'new-window' && sameSite(contents.getURL(), url)))) {
      const size = (name, d, min, max) => Math.min(max, Math.max(min, Number((new RegExp('(?:^|,)\\s*' + name + '\\s*=\\s*(\\d+)').exec(features || '') || [])[1]) || d));
      plainWindow = true;
      return { action: 'allow', overrideBrowserWindowOptions: { width: size('width', 1000, 320, 1600), height: size('height', 720, 240, 1100), parent: mainWin, modal: false, show: true, autoHideMenuBar: true, backgroundColor: '#ffffff', icon: iconNow(),
        webPreferences: { session: session.fromPartition(PARTITION), preload: path.join(__dirname, 'guest-preload.js'), nodeIntegrationInSubFrames: true, sandbox: true, contextIsolation: true, nodeIntegration: false, plugins: true, spellcheck: false } } };
    }
    if (mainWin && !mainWin.isDestroyed()) {
      if (link || (allowed && sameSite(contents.getURL(), url))) {
        tabOpeners.set(new URL(url).href, { from: contents.getURL(), at: Date.now() });
        if (!link && settings.redirectGuard) scriptTabs.set(new URL(url).href, Date.now());
        const form = postBody ? crypto.randomUUID() : '';
        if (form) { formPosts.set(form, { url, postBody, referrer }); setTimeout(() => formPosts.delete(form), 30000); }
        mainWin.webContents.send('open-tab-behind', url, contents.id, { form, referrer: (referrer && referrer.url) || '' }); // you stay on the page you were reading
      }
      else mainWin.webContents.send('popup-blocked', url);
    }
    return { action: 'deny' };
  });

  contents.on('did-navigate', () => tidyHistory(contents));
  contents.on('did-navigate', () => { const f = sentForms.get(contents.id); sentForms.delete(contents.id); if (f) shownForms.set(contents.id, f); else shownForms.delete(contents.id); });
  contents.once('destroyed', () => { sentForms.delete(contents.id); shownForms.delete(contents.id); });
  contents.on('did-start-navigation', (ev, legacyUrl, _inPage, isMain) => {
    const main = ev && typeof ev.isMainFrame === 'boolean' ? ev.isMainFrame : isMain;
    if (main) matchUserAgent(contents, (ev && ev.url) || legacyUrl);
  });
  contents.on('will-redirect', (ev, legacyUrl, _inPage, isMain) => {
    const main = ev && typeof ev.isMainFrame === 'boolean' ? ev.isMainFrame : isMain;
    if (main) matchUserAgent(contents, (ev && ev.url) || legacyUrl);
  });

  // A page whose script is stuck: tell the window so it can offer "Wait" or "Reload page"
  contents.on('unresponsive', () => { if (!asks.talking(contents) && mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('tab-hung', contents.id, true); });
  contents.on('responsive', () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('tab-hung', contents.id, false); });

  contents.on('did-create-window', (win) => {
    if (plainWindow) { plainWindow = false; watchPlainWindow(win, contents.getURL()); return; }
    signInWins.add(win);
    win.once('closed', () => signInWins.delete(win));
    try { win.setContentProtection(!!settings.captureProtection); } catch { /* ignore */ }
    try { win.removeMenu(); } catch { /* ignore */ }
    const wc = win.webContents;
    callConnections(wc);
    matchUserAgent(wc, wc.getURL());
    wc.on('did-start-navigation', (ev) => { if (ev && ev.isMainFrame) matchUserAgent(wc, ev.url); });
    wc.on('will-redirect', (ev) => { if (ev && ev.isMainFrame) matchUserAgent(wc, ev.url); });
    // The sign-in window can't open more windows or wander off to unrelated sites
    wc.setWindowOpenHandler(({ url }) => {
      if (isSignIn(url)) { setImmediate(() => { try { wc.loadURL(url); } catch { /* closed */ } }); }
      return { action: 'deny' };
    });
    wc.on('will-navigate', (ev) => { if (ev.url && !/^https:/i.test(ev.url) && !/^about:blank/.test(ev.url)) ev.preventDefault(); });
    // Leaving the sign-in pages: a site's own sign-in finish page closes itself within moments. If the
    // window instead stays on an ordinary page (e.g. Gmail after signing in to Google), that page
    // moves into a normal Sultan tab and the small window closes.
    let moveTimer = null;
    const checkMove = () => {
      clearTimeout(moveTimer);
      let url = '';
      try { url = wc.getURL(); } catch { return; }
      if (!/^https?:/i.test(url) || isSignIn(url)) return;
      moveTimer = setTimeout(() => {
        if (win.isDestroyed()) return;
        let now = '';
        try { now = wc.getURL(); } catch { return; }
        if (!/^https?:/i.test(now) || isSignIn(now)) return;
        if (mainWin && !mainWin.isDestroyed()) { mainWin.webContents.send('open-tab', now); mainWin.focus(); }
        win.destroy();
      }, 2500);
    };
    wc.on('did-navigate', checkMove);
    wc.on('did-navigate-in-page', checkMove);
    win.once('closed', () => clearTimeout(moveTimer));
  });

  contents.on('will-navigate', (e, legacyUrl) => {
    const url = (e && e.url) || legacyUrl;
    if (e && e.isMainFrame === false) return;
    // Pages can't send you to local files (except our own start pages)
    if (url.startsWith('file:') && !/\/start(-decoy)?\.html(#.*)?$/.test(url)) { e.preventDefault(); return; }
    // Redirect guard: stop scripts and ads hijacking the tab to another site
    if (redirectBlocked({ from: contents.getURL(), to: url, intended: hasIntent(contents, url), enabled: settings.redirectGuard })) {
      e.preventDefault();
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('redirect-blocked', url);
    }
  });
});

/* ====================== IPC ====================== */

// Every call is checked against the window it came from: pages inside tabs can never reach these
const fromUI = (e) => !!mainWin && !mainWin.isDestroyed() && e.sender === mainWin.webContents;
const fromLock = (e) => !!lockWin && !lockWin.isDestroyed() && e.sender === lockWin.webContents;
const loginsAllowed = (e) => fromUI(e) && mode === 'real' && !!vaultKey;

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
      key = unwrapKey(auth.wrap, ahead.key || deriveVaultKey(pw, auth));
      if (!key) return { ok: false, error: 'Sultan\'s key file is damaged, so your favorites and logins can\'t be opened.' };
      // Same vault key, locked again with the current cost. If this can't be saved, the old record still works.
      if (auth.n !== KDF_N) { try { writeAuth({ ...auth, ...passwordRecord(pw, key) }); } catch { /* next unlock */ } }
    } else {
      // Older Sultan: the vault was locked straight with the password. Keep that key and store it locked.
      if (!auth.vaultSalt) auth.vaultSalt = crypto.randomBytes(16).toString('hex');
      key = deriveVaultKey(pw, auth);
      writeAuth({ ...auth, ...passwordRecord(pw, key) });
    }
    noteIntrusion();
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
  return { mode, version: app.getVersion(), partition: PARTITION, extensionsOn: !!extensions && mode === 'real', settings, favorites, restoreTabs, pinned, panels, workspaces: mode === 'real' ? workspaceList : [], wallpaper: mode === 'real' ? myWallpaper : '', history: keptHist, vaultProblem: mode === 'real' && vaultBroken, intrusion, skipTour, duressSet: !!(auth && auth.duress), recoverySet: !!(auth && auth.recovery) };
});

ipcMain.handle('settings:set', (e, patch) => {
  if (!fromUI(e)) return settings;
  if (mode !== 'real' || !patch || typeof patch !== 'object') return settings;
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

/* ---- import bookmarks from another browser ---- */
// Reads Chrome / Edge / Brave / Opera GX bookmark files (JSON) and exported bookmark pages (HTML)
function bookmarkSources() {
  const roam = process.env.APPDATA || app.getPath('appData');
  const local = process.env.LOCALAPPDATA || path.join(path.dirname(roam), 'Local');
  return [
    ['Opera GX', path.join(roam, 'Opera Software', 'Opera GX Stable', 'Bookmarks')],
    ['Opera', path.join(roam, 'Opera Software', 'Opera Stable', 'Bookmarks')],
    ['Chrome', path.join(local, 'Google', 'Chrome', 'User Data', 'Default', 'Bookmarks')],
    ['Edge', path.join(local, 'Microsoft', 'Edge', 'User Data', 'Default', 'Bookmarks')],
    ['Brave', path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Bookmarks')],
  ].filter(([, f]) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
}
const bookmarks = require('./bookmarks.js');
const canManageBookmarks = e => fromUI(e) && mode === 'real' && !!vaultKey && !vaultBroken;
function storeBookmarks(next) {
  const previous = favorites;
  favorites = next;
  try { saveVault(); }
  catch { favorites = previous; return { error: T('Could not save') }; }
  return { ok: true, favorites };
}
ipcMain.handle('bookmarks:change', (e, action) => {
  if (!canManageBookmarks(e) || !action) return { error: T('Not available.') };
  const next = bookmarks.change(favorites, action);
  return next ? storeBookmarks(next) : { error: T('Could not save') };
});
ipcMain.handle('bookmarks:export', async (e) => {
  if (!canManageBookmarks(e)) return { error: T('Not available.') };
  try {
    const result = await dialog.showSaveDialog(mainWin, {
      title: T('Export bookmarks'), defaultPath: 'bookmarks.html',
      filters: [{ name: T('Bookmarks'), extensions: ['html', 'htm'] }],
    });
    if (result.canceled || !result.filePath || !canManageBookmarks(e)) return { cancelled: true };
    if (!/\.html?$/i.test(result.filePath)) return { error: T('Could not save') };
    await fs.promises.writeFile(result.filePath, bookmarks.html(favorites, T('Bookmarks')), 'utf8');
    return { ok: true };
  } catch { return { error: T('Could not save') }; }
});
ipcMain.handle('bookmarks:sources', (e) => (fromUI(e) && mode === 'real' ? bookmarkSources().map(([name]) => name) : []));
ipcMain.handle('bookmarks:import', async (e, from) => {
  if (!canManageBookmarks(e)) return { error: T('Not available.') };
  let file;
  if (from === 'file') {
    if (process.env.SULTAN_DIALOG_PATH) file = process.env.SULTAN_DIALOG_PATH;
    else {
      const r = await dialog.showOpenDialog(mainWin, { title: T('Import bookmarks'), properties: ['openFile'], filters: [{ name: T('Bookmarks'), extensions: ['html', 'htm', 'json', '*'] }] });
      if (r.canceled || !r.filePaths.length) return { cancelled: true };
      file = r.filePaths[0];
    }
  } else {
    const src = bookmarkSources().find(([name]) => name === from);
    if (!src) return { error: T('That file couldn’t be read.') };
    file = src[1];
  }
  try {
    if (!canManageBookmarks(e)) return { cancelled: true };
    const stat = await fs.promises.stat(file);
    if (!stat.isFile() || stat.size > 64 * 1024 * 1024) return { error: T('That file couldn’t be read.') };
    const text = await fs.promises.readFile(file, 'utf8');
    if (!canManageBookmarks(e)) return { cancelled: true };
    const result = bookmarks.merge(favorites, bookmarks.read(text), T('Imported'));
    if (!result.added) return { ok: true, added: 0, favorites };
    return { ...storeBookmarks(result.items), added: result.added, root: result.root };
  } catch (error) {
    if (error instanceof bookmarks.ImportError) {
      return { error: error.code === 'format' ? T("That isn't a bookmarks file.") : T('That file is damaged.') };
    }
    return { error: T('That file couldn’t be read.') };
  }
});

ipcMain.handle('vault:rename', (e, url, title) => {
  if (!fromUI(e)) return favorites;
  const clean = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const fav = favorites.find((f) => f.url && f.url === url);
  if (fav && clean) { fav.title = clean; saveVault(); }
  return favorites;
});
// New order from dragging in the Favorites panel (the first 10 are the start page speed dials)
ipcMain.handle('vault:order', (e, urls) => {
  if (!fromUI(e) || !Array.isArray(urls)) return favorites;
  const rank = new Map(urls.map((u, i) => [u, i]));
  favorites = [...favorites].sort((a, b) => (rank.has(a.url) ? rank.get(a.url) : 1e6) - (rank.has(b.url) ? rank.get(b.url) : 1e6));
  saveVault();
  return favorites;
});

// Snapshot of a tab, used for the blurred "window lost focus" cover
ipcMain.handle('capture', async (e, id) => {
  if (!fromUI(e)) return null;
  try {
    const wc = webContents.fromId(id);
    if (!wc || wc.getType() !== 'webview') return null;
    const img = await wc.capturePage();
    return img.resize({ width: 480 }).toDataURL();
  } catch {
    return null;
  }
});

/* ---- saved logins (encrypted vault; only the browser window can ask for them) ---- */

// Sultan Control: live CPU / memory for the whole app and for each tab
ipcMain.handle('control:stats', (e) => {
  if (!fromUI(e)) return null;
  const metrics = app.getAppMetrics();
  const byPid = new Map(metrics.map((m) => [m.pid, m]));
  let cpu = 0;
  let memKB = 0;
  for (const m of metrics) { cpu += m.cpu.percentCPUUsage || 0; memKB += (m.memory && m.memory.workingSetSize) || 0; }
  const tabs = [];
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed() || wc.getType() !== 'webview') continue;
    const m = byPid.get(wc.getOSProcessId());
    tabs.push({ id: wc.id, memMB: m ? Math.round(m.memory.workingSetSize / 1024) : 0, cpu: m ? Math.round(m.cpu.percentCPUUsage * 10) / 10 : 0 });
  }
  return { cpu: Math.round(cpu * 10) / 10, memMB: Math.round(memKB / 1024), totalMemMB: Math.round(os.totalmem() / 1048576), cores: os.cpus().length, tabs };
});
// Right-click menu for a tab; resolves with the chosen action (or null)
const { savedGroup } = require('./tab-restore');
ipcMain.handle('tab-menu', (e, info) => new Promise((resolve) => {
  if (!fromUI(e) || !info) { resolve(null); return; }
  const pick = (action) => () => resolve(action);
  const groups = Array.isArray(info.groups) ? info.groups.filter(g => g && Number.isInteger(g.id) && typeof g.name === 'string') : [];
  buildMenu([
    { label: 'Reload', click: pick('reload') },
    { label: 'Duplicate tab', click: pick('duplicate') },
    { label: info.siteMuted ? 'Unmute site' : 'Mute site', enabled: !!info.isWeb,
      click: pick(info.siteMuted ? 'unmute-site' : 'mute-site') },
    { label: info.pinned ? 'Unpin tab' : 'Pin tab', enabled: !!(info.isWeb || info.pinned), click: pick('pin') },
    ...(!info.pinned ? [
      { label: 'Add to new group', click: pick('group-new') },
      ...(groups.length ? [{ label: 'Add to existing group', submenu: groups.map((g, i) => ({
        label: (i + 1) + '. ' + g.name.slice(0, 40).replace(/&/g, '&&'), click: pick('group-' + g.id),
      })) }] : []),
      ...(info.grouped ? [
        { label: 'Remove from group', click: pick('group-remove') },
        { label: 'Close group', enabled: !!info.canCloseGroup, click: pick('close-group') },
      ] : []),
    ] : []),
    info.split === 'in' ? { label: 'Exit split screen', click: pick('unsplit') } : { label: 'Split screen with this tab', enabled: !!info.canSplit, click: pick('split') },
    ...(info.island ? [info.island === 'collapsed' ? { label: 'Unfold tab island', click: pick('island-unfold') } : { label: 'Fold tab island into one tab', click: pick('island-fold') }] : []),
    { label: 'Put tab to sleep', enabled: !!info.canSleep, click: pick('sleep') },
    { label: 'Save to Watch later', enabled: !!info.isWeb, click: pick('later') },
    { label: 'Add to favorites', enabled: !!info.isWeb, click: pick('favorite') },
    { type: 'separator' },
    { label: 'Close tab', click: pick('close') },
    { label: 'Close other tabs', enabled: !!info.hasOthers, click: pick('close-others') },
    { label: 'Close duplicate tabs', enabled: !!info.hasDuplicates, click: pick('close-duplicates') },
    { label: 'Close tabs to the left', enabled: !!info.hasLeft, click: pick('close-left') },
    { label: 'Close tabs to the right', enabled: !!info.hasRight, click: pick('close-right') },
  ]).popup({ window: mainWin, callback: () => resolve(null) });
}));

// Tab icons are fetched here, through the private session (never from the window itself)
const faviconCache = new Map();
ipcMain.handle('favicon', async (e, url) => {
  if (!fromUI(e) || !isWebUrl(url)) return null;
  if (faviconCache.has(url)) return faviconCache.get(url);
  try {
    const res = await session.fromPartition(PARTITION).fetch(url, { credentials: 'omit' });
    if (!res.ok) return null;
    let type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\//.test(type)) { if (/\.ico(\?|$)/i.test(url)) type = 'image/x-icon'; else return null; }
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 200 * 1024) return null;
    const data = 'data:' + type + ';base64,' + buf.toString('base64');
    if (faviconCache.size > 300) faviconCache.clear();
    faviconCache.set(url, data);
    return data;
  } catch { return null; }
});


function originOf(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch { return null; }
}

const loginSummary = () => logins
  .map(({ origin, username, updated }) => ({ origin, username, updated }))
  .sort((a, b) => a.origin.localeCompare(b.origin) || a.username.localeCompare(b.username));

ipcMain.handle('logins:for', (e, origin) => {
  if (!loginsAllowed(e)) return [];
  return logins
    .filter((l) => l.origin === origin)
    .sort((a, b) => b.updated - a.updated)
    .map(({ username, password }) => ({ username, password }));
});

ipcMain.handle('logins:list', (e) => (loginsAllowed(e) ? loginSummary() : []));

ipcMain.handle('logins:save', (e, login) => {
  if (!loginsAllowed(e) || !login) return [];
  const origin = originOf(login.origin || login.url);
  const username = String(login.username || '').slice(0, 200);
  const password = String(login.password || '').slice(0, 500);
  if (!origin || !username || !password) return loginSummary();
  logins = logins.filter((l) => !(l.origin === origin && l.username === username));
  logins.push({ origin, username, password, updated: Date.now() });
  saveVault();
  return loginSummary();
});

// Import logins exported from Chrome, Edge, Opera GX, Brave or Firefox as a CSV file
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  text = String(text).replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
let lastImportedCsv = null;
ipcMain.handle('logins:import', async (e) => {
  if (!loginsAllowed(e)) return { error: 'Not available.' };
  let file;
  if (process.env.SULTAN_DIALOG_PATH) file = process.env.SULTAN_DIALOG_PATH;
  else {
    const r = await dialog.showOpenDialog(mainWin, { title: T('Import logins (CSV)'), properties: ['openFile'], filters: [{ name: T('Exported passwords'), extensions: ['csv'] }] });
    if (r.canceled || !r.filePaths.length) return { cancelled: true };
    file = r.filePaths[0];
  }
  let rows;
  try { rows = parseCsv(await fs.promises.readFile(file, 'utf8')); } catch { return { error: 'That file couldn’t be read.' }; }
  const head = (rows.shift() || []).map((h) => h.trim().toLowerCase());
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const iUrl = col('url', 'login_uri', 'website', 'origin');
  const iUser = col('username', 'login_username', 'user', 'email');
  const iPass = col('password', 'login_password');
  if (iUrl < 0 || iUser < 0 || iPass < 0) return { error: 'That doesn’t look like a passwords file (it needs url, username and password columns).' };
  let added = 0;
  for (const r of rows) {
    const origin = originOf(r[iUrl]);
    const username = String(r[iUser] || '').slice(0, 200);
    const password = String(r[iPass] || '').slice(0, 500);
    if (!origin || !username || !password) continue;
    if (logins.some((l) => l.origin === origin && l.username === username)) continue;
    logins.push({ origin, username, password, updated: Date.now() });
    added++;
  }
  if (added) saveVault();
  lastImportedCsv = file;
  return { ok: true, added, list: loginSummary() };
});
// The exported file holds your passwords in plain text: offer to delete it
ipcMain.handle('logins:delete-csv', (e) => {
  if (!loginsAllowed(e) || !lastImportedCsv) return false;
  try { fs.unlinkSync(lastImportedCsv); lastImportedCsv = null; return true; } catch { return false; }
});

ipcMain.handle('logins:reveal', (e, { origin, username }) => {
  if (!loginsAllowed(e)) return '';
  const found = logins.find((l) => l.origin === origin && l.username === username);
  return found ? found.password : '';
});

ipcMain.handle('logins:remove', (e, { origin, username }) => {
  if (!loginsAllowed(e)) return [];
  logins = logins.filter((l) => !(l.origin === origin && l.username === username));
  saveVault();
  return loginSummary();
});

ipcMain.handle('auth:change', (e, { current: oldPw, next: newPw } = {}) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { ok: false, error: 'Not available.' };
  const auth = readAuth();
  if (!auth || !matches(auth, String(oldPw || ''))) return { ok: false, error: 'Your current password is wrong.' };
  if (typeof newPw !== 'string' || newPw.length < MIN_PASSWORD) return { ok: false, error: 'Use at least 10 characters.' };
  if (auth.duress && matches(auth.duress, newPw)) return { ok: false, error: 'That is your decoy password. Choose a different one.' };
  // Favorites and logins keep their key; only the copy locked with your password changes (one crash-safe write)
  try { writeAuth({ ...auth, ...passwordRecord(newPw, vaultKey) }); } catch { return { ok: false, error: 'The password could not be changed. Your old password still works.' }; }
  return { ok: true };
});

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
    pinned: false, group: savedGroup(t.group), ws: Number.isInteger(t.ws) ? t.ws : 0,
  }));
  // Kept while you browse too, so a power cut or a crash can't lose them
  if (settings.restoreTabs && !tabSaveTimer) tabSaveTimer = setTimeout(() => { tabSaveTimer = null; rememberTabs(false); }, TAB_SAVE_MS);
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
    return settings.tabPreviews ? img.resize({ width: 288, quality: 'good' }).toDataURL() : null;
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
    if (e.sender.getURL().split('#')[0] !== pathToFileURL(path.join(__dirname, 'start.html')).href) return [];
  } catch { return []; }
  return favorites.filter(f => f.url).slice(0, 12).filter((f) => typeof f.pic === 'string' && f.pic.startsWith('data:image/jpeg;base64,')).map((f) => ({ url: f.url, pic: f.pic }));
});
ipcMain.handle('start:wallpaper', (e) => {
  try {
    if (e.sender.getType() !== 'webview' || mode !== 'real' || settings.wallpaper !== 'mine') return '';
    if (e.sender.getURL().split('#')[0] !== pathToFileURL(path.join(__dirname, 'start.html')).href) return '';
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
function registerGlobalKeys() {
  globalShortcut.unregisterAll();
  const panic = validKey(settings.panicKey) ? settings.panicKey : LOCK_KEY;
  const boss = validKey(settings.bossKey) ? settings.bossKey : BOSS_KEY;
  let okPanic = false; let okBoss = false;
  try { okPanic = globalShortcut.register(panic, () => lockNow({ panic: true })); } catch { /* bad key */ } // panic: wipe and lock (and forget open tabs)
  try { okBoss = globalShortcut.register(boss, () => toggleBoss()); } catch { /* bad key */ }             // boss key: decoy page + mute
  mediaKeys();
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
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('settings', settings);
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
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.allowDowngrade = false;
  updater.logger = null;
  updater.on('update-downloaded', (info) => { updateReady = info && info.version; tellUpdateReady(); });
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

/* ---- encrypted backup ---- */
// One file holding favorites, logins, Watch later, remembered video settings and your own ad-block rules and lists, encrypted
// with your Sultan password (AES-256-GCM, key from scrypt). Nothing else (no history, no settings).
// Merges a backup into what you have: nothing you already saved is overwritten
function mergeBackup(data) {
  const n = { favorites: 0, logins: 0, watchLater: 0 };
  const okUrl = (u) => typeof u === 'string' && isWebUrl(u);
  if (Array.isArray(data.favorites)) {
    const restored = bookmarks.merge(favorites, bookmarks.tree(data.favorites.filter(Boolean)));
    favorites = restored.items;
    n.favorites = restored.added;
  }
  for (const l of Array.isArray(data.logins) ? data.logins : []) {
    if (!l || typeof l.origin !== 'string' || !/^https?:\/\//.test(l.origin) || typeof l.password !== 'string') continue;
    const username = String(l.username || '');
    if (logins.some((x) => x.origin === l.origin && x.username === username)) continue;
    logins.push({ origin: l.origin, username, password: l.password, updated: Number(l.updated) || Date.now() }); n.logins++;
  }
  for (const w of Array.isArray(data.watchLater) ? data.watchLater : []) {
    if (!w || !okUrl(w.url) || watchLater.some((x) => x.url === w.url)) continue;
    watchLater.push({ title: String(w.title || w.url).slice(0, 140), url: w.url, added: Number(w.added) || Date.now() }); n.watchLater++;
  }
  watchLater = watchLater.slice(0, 500);
  if (data.videoPrefs && typeof data.videoPrefs === 'object') {
    for (const [k, v] of Object.entries(data.videoPrefs)) if (!videoPrefs[k] && v && typeof v === 'object') videoPrefs[k] = v;
  }
  const lists = filterLists.addresses(settings.filterLists), had = ownRules.length + lists.length;
  takeFilters([...ownRules, ...(Array.isArray(data.ownRules) ? data.ownRules : [])], [...lists, ...(Array.isArray(data.ownLists) ? data.ownLists : [])]);
  n.rules = ownRules.length + settings.filterLists.length - had;
  return n;
}
// Tests can set SULTAN_DIALOG_PATH to skip the file picker (the picker can't be driven automatically)
async function pickFile(save) {
  if (process.env.SULTAN_DIALOG_PATH) return process.env.SULTAN_DIALOG_PATH;
  const day = new Date().toISOString().slice(0, 10);
  const filters = [{ name: T('Sultan backup'), extensions: ['sultanbackup'] }];
  const r = save
    ? await dialog.showSaveDialog(mainWin, { title: T('Save Sultan backup'), defaultPath: path.join(app.getPath('documents'), T('Sultan backup') + ' ' + day + '.sultanbackup'), filters })
    : await dialog.showOpenDialog(mainWin, { title: T('Restore Sultan backup'), properties: ['openFile'], filters });
  if (r.canceled) return null;
  return save ? r.filePath : r.filePaths[0];
}
ipcMain.handle('backup:export', async (e, password) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { ok: false, error: 'Not available.' };
  const auth = readAuth();
  if (!auth || !matches(auth, String(password || ''))) return { ok: false, error: 'That isn\u2019t your Sultan password.' };
  const file = await pickFile(true);
  if (!file) return { ok: false, cancelled: true };
  try {
    writeFileSafe(file, sealBackup(String(password), { app: 'Sultan', version: 1, created: Date.now(), favorites, logins, watchLater, videoPrefs, ownRules, ownLists: filterLists.addresses(settings.filterLists) }));
  } catch { return { ok: false, error: 'The backup couldn\u2019t be saved there. Try another folder.' }; }
  return { ok: true, counts: { favorites: favorites.filter(f => f.url).length, logins: logins.length, watchLater: watchLater.length } };
});
ipcMain.handle('backup:import', async (e, password) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { ok: false, error: 'Not available.' };
  const file = await pickFile(false);
  if (!file) return { ok: false, cancelled: true };
  let raw;
  try { raw = fs.readFileSync(file); } catch { return { ok: false, error: 'That file couldn\u2019t be opened.' }; }
  if (raw.length > 50 * 1024 * 1024) return { ok: false, error: 'That isn\u2019t a Sultan backup.' };
  let data;
  try { data = openBackup(String(password || ''), raw); } catch (err) {
    return { ok: false, error: err.message === 'format' ? 'That isn\u2019t a Sultan backup.' : 'Wrong password for this backup.' };
  }
  const added = mergeBackup(data || {});
  saveVault();
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('later-changed', watchLater);
  return { ok: true, added, favorites };
});

/* ---- Chrome extensions (off by default) ---- */
let extensions = null;
function startExtensions() {
  const createExtensions = require('./extensions.js');
  const partition = 'persist:sultan-extensions';
  const host = createExtensions({ app, ipcMain, BrowserWindow, dialog, partition, session: () => session.fromPartition(PARTITION), win: () => mainWin, real: () => mode === 'real' && !!vaultKey, T, notify, icon: iconNow,
    openTab: (url, focus) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(focus ? 'open-tab' : 'open-tab-behind', url); },
    adopt: (w) => { signInWins.add(w); w.once('closed', () => signInWins.delete(w)); },
    protect: (w) => { try { w.setContentProtection(!!settings.captureProtection); w.removeMenu(); w.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); } catch { /* closing */ } },
    sameSite, isInternal: (url) => !/^(https?|chrome-extension):/.test(url) });
  host.cleanDisk(); // also after they were switched off
  if (!settings.extensions) return;
  PARTITION = partition;
  extensions = host;
}
const extensionsOpen = (e) => !!extensions && fromUI(e) && mode === 'real' && !!vaultKey;
ipcMain.handle('ext:list', (e) => (extensionsOpen(e) ? extensions.overview() : []));
ipcMain.handle('ext:install', (e) => (extensionsOpen(e) ? extensions.install() : { ok: false, error: 'Not available.' }));
ipcMain.handle('ext:set', (e, dir, action) => (extensionsOpen(e) ? extensions.set(String(dir), action) : []));
ipcMain.handle('ext:buttons', (e) => (extensionsOpen(e) ? extensions.buttons() : []));
ipcMain.on('ext:press', (e, id, at) => { if (extensionsOpen(e)) extensions.press(String(id), at && { right: Number(at.right) || 0, bottom: Number(at.bottom) || 0 }); });
ipcMain.on('ext:active', (e, wcId) => { if (extensionsOpen(e) && Number.isInteger(wcId)) extensions.activated(wcId); });

/* ---- sync between PCs, through a folder you choose ---- */
const sync = require('./sync.js');
const SYNC_FILE = /\.sultansync$/;
let syncTimer = null;
let syncRunning = false;
let syncNote = { at: 0, error: '' };
let syncSeen = new Map(); // file name -> size and time when last read
let syncWritten = '';
const syncReady = () => mode === 'real' && !!vaultKey && !vaultBroken && !!syncData;
const syncStatus = () => (syncReady() ? { on: true, folder: syncData.folder, ...syncNote } : { on: false });
const syncOwnFile = (s) => path.join(s.folder, 'sultan-' + s.id + '.sultansync');
function syncSoon(ms = 3000) {
  if (syncTimer || !syncReady()) return;
  syncTimer = setTimeout(() => { syncTimer = null; syncNow(); }, ms);
}
setInterval(() => syncSoon(0), 60 * 1000);
async function syncRead(folder, code, own, seen) {
  const peers = [];
  let refused = 0;
  for (const name of (await fs.promises.readdir(folder)).filter((n) => SYNC_FILE.test(n) && n !== own)) {
    const file = path.join(folder, name);
    try {
      const st = await fs.promises.stat(file);
      const mark = st.size + ':' + st.mtimeMs;
      if (seen.get(name) === mark || st.size > 50 * 1024 * 1024) continue;
      peers.push(sync.open(code, await fs.promises.readFile(file)));
      seen.set(name, mark);
    } catch { refused++; } // still being copied by the cloud app, or from another sync: tried again next time
  }
  return { peers, refused };
}
async function syncNow() {
  if (syncRunning || !syncReady()) return;
  syncRunning = true;
  const s = syncData;
  try {
    const seen = new Map(syncSeen);
    const { peers } = await syncRead(s.folder, s.code, path.basename(syncOwnFile(s)), seen);
    if (syncData !== s || !syncReady()) return; // locked or switched off meanwhile
    const joining = !Object.keys(s.state).length;
    const before = JSON.stringify(s.state);
    const ownLists = filterLists.addresses(settings.filterLists);
    s.state = sync.stamp(s.state, { favorites, logins, watchLater, ownRules, ownLists }, Date.now());
    const mine = JSON.stringify(s.state);
    for (const peer of peers) s.state = sync.merge(s.state, peer, joining);
    const after = JSON.stringify(s.state);
    if (after !== mine) {
      const got = sync.apply(s.state, { favorites, logins, watchLater, ownRules, ownLists });
      ({ favorites, logins, watchLater } = got);
      if (JSON.stringify([got.ownRules, got.ownLists]) !== JSON.stringify([ownRules, ownLists])) takeFilters(got.ownRules, got.ownLists);
      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.send('favorites-changed', favorites);
        mainWin.webContents.send('later-changed', watchLater);
      }
    }
    if (after !== before) saveVault();
    syncSeen = seen;
    const file = syncOwnFile(s);
    if (after !== syncWritten || !fs.existsSync(file)) {
      await fs.promises.writeFile(file + '.tmp', sync.seal(s.code, s.state));
      if (syncData !== s) { await fs.promises.rm(file + '.tmp', { force: true }); return; }
      await fs.promises.rename(file + '.tmp', file);
      syncWritten = after;
    }
    syncNote = { at: Date.now(), error: '' };
  } catch {
    syncNote = { ...syncNote, error: 'The sync folder can\u2019t be reached right now. Sultan tries again every minute.' };
  } finally { syncRunning = false; }
}
ipcMain.handle('sync:start', async (e, code) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey || vaultBroken || syncData) return { ok: false, error: 'Not available.' };
  const typed = normalizeRecoveryKey(code);
  if (code !== undefined && typed.length !== 32) return { ok: false, error: 'A sync code is 32 letters and numbers. Check you typed all of it.' };
  const key = vaultKey;
  let folder = process.env.SULTAN_DIALOG_PATH;
  if (!folder) {
    const r = await dialog.showOpenDialog(mainWin, { title: T('Choose your sync folder'), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return { ok: false, cancelled: true };
    folder = r.filePaths[0];
  }
  try {
    const { peers, refused } = await syncRead(folder, typed, '', new Map());
    if (!typed && refused) return { ok: false, error: 'This folder already has a Sultan sync. Enter the code from your other PC.' };
    if (typed && !peers.length) return { ok: false, error: 'No sync with this code was found in that folder. Check the code, or wait until your cloud app has copied the files.' };
  } catch { return { ok: false, error: 'That folder can\u2019t be opened.' }; }
  if (vaultKey !== key || syncData) return { ok: false, error: 'Not available.' };
  syncData = { folder, code: typed || base32Encode(crypto.randomBytes(20)), id: crypto.randomBytes(8).toString('hex'), state: {} };
  syncSeen = new Map(); syncWritten = ''; syncNote = { at: 0, error: '' };
  await syncNow();
  return { ok: true, status: syncStatus() };
});
ipcMain.handle('sync:status', (e) => (fromUI(e) ? syncStatus() : { on: false }));
ipcMain.handle('sync:code', (e) => (fromUI(e) && syncReady() ? syncData.code.match(/.{4}/g).join('-') : ''));
ipcMain.handle('sync:stop', async (e) => {
  if (!fromUI(e) || !syncReady()) return;
  const file = syncOwnFile(syncData);
  syncData = null;
  saveVault();
  await fs.promises.rm(file, { force: true }).catch(() => {});
});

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
  if (opts?.pip && bossActive) return null;
  if (opts && opts.skipMain && frame === wc.mainFrame) return { found: true, result: null, frame: 'main' };
  try {
    const result = await unlessPageLeaves(wc, frame.executeJavaScript(code, true));
    // The boss key may have hidden the window while Chromium was opening PiP.
    if (opts?.pip && bossActive && result === 'on') {
      await frame.executeJavaScript('document.pictureInPictureElement && document.exitPictureInPicture()', false);
      return null;
    }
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
    return await downloadLocations.change(owner, command, () => dialog.showOpenDialog(owner, {
      title: T('Downloads'), properties: ['openDirectory', 'createDirectory']
    }), current);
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
      drag: file => e.sender.startDrag({ file, icon: icon('sultan.png') }),
    });
  } catch { return false; }
});

// "Save video": same as a browser's Save video as... for plain video files
ipcMain.handle('video:download', (e, id, url) => {
  if (!fromUI(e) || !originOf(url)) return false;
  const wc = webContents.fromId(id);
  if (!wc || wc.getType() !== 'webview') return false;
  videoNames.set(url, wc.getTitle()); // name the file after the page, not the video's address
  wc.downloadURL(url);
  return true;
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
const ownPage = (u) => { try { return u.startsWith(pathToFileURL(__dirname).href + '/'); } catch { return false; } };
ipcMain.on('sultan:i18n', (e) => {
  const fromOwn = (mainWin && e.sender === mainWin.webContents) || (lockWin && e.sender === lockWin.webContents) || ownPage(e.sender.getURL());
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

/* ====================== spell check ====================== */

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
  add(tLang);
  add('en-US');
  return want.slice(0, 3);
}
function applySpellcheck() {
  try {
    const ses = session.fromPartition(PARTITION);
    ses.setSpellCheckerEnabled(!!settings.spellcheck);
    if (settings.spellcheck && process.platform !== 'darwin') ses.setSpellCheckerLanguages(spellLanguages(ses));
  } catch { /* no dictionaries here */ }
}

/* ====================== printing ====================== */

const tabContents = (e, wcId) => {
  if (!fromUI(e)) return null;
  const wc = webContents.fromId(Number(wcId));
  return wc && !wc.isDestroyed() && wc.hostWebContents === mainWin.webContents ? wc : null;
};
// A page that is replaced never answers a script Sultan ran in it. Then this gives up instead of waiting for good.
function unlessPageLeaves(wc, answer) {
  let leave;
  const gone = new Promise((_, reject) => { leave = () => reject(new Error('page left')); });
  const events = ['did-navigate', 'render-process-gone', 'destroyed'];
  for (const name of events) wc.once(name, leave);
  return Promise.race([answer, gone]).finally(() => { for (const name of events) wc.removeListener(name, leave); });
}
require('./snapshot').install({
  ipcMain, dialog, nativeImage,
  window: () => mainWin,
  allowed: e => fromUI(e) && e.senderFrame === e.sender.mainFrame && mode === 'real' && !!vaultKey && !bossActive,
  tabContents,
});
ipcMain.handle('page:find-ranges', (e, id, options) => {
  if (!fromUI(e) || e.senderFrame !== e.sender.mainFrame || (bossActive && options?.query)) return null;
  const wc = tabContents(e, id);
  if (!wc || wc.getType() !== 'webview' || !/^https?:/.test(wc.getURL())) return null;
  return require('./find-page').searchGuest(wc, options);
});
ipcMain.handle('page:print', (e, wcId, request = {}) => {
  if (!fromUI(e) || e.senderFrame !== e.sender.mainFrame || bossActive ||
      !Number.isSafeInteger(wcId) || !request || typeof request !== 'object' || Array.isArray(request)) return false;
  const wc = tabContents(e, wcId);
  if (!wc || wc.getType() !== 'webview') return false;
  const options = require('./print-options').options(request);
  if (!options) return false;
  try { wc.print(options, (ok, why) => { if (!ok && why && why !== 'cancelled' && why !== 'Print job canceled') notify('Printing didn\u2019t work: ' + why); }); } catch { return false; }
  return true;
});

require('./page-export').install({
  session:() => exportSession,
  ipcMain, dialog, owner:() => mainWin, tabContents,
  allowed:e => fromUI(e) && e.senderFrame === e.sender.mainFrame &&
    mode === 'real' && !!vaultKey && !bossActive,
});

/* ====================== translating pages ====================== */

// Text from the page is sent to Google Translate only when you ask for a translation (button or menu)
const TRANSLATE_URL = process.env.SULTAN_TRANSLATE_URL || 'https://translate.googleapis.com/translate_a/single';
const GOOGLE_LANG = { 'en-GB': 'en', 'en-US': 'en', 'es-419': 'es', 'pt-BR': 'pt', 'pt-PT': 'pt-PT', fil: 'tl', he: 'iw', nb: 'no', 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW' };
const translateTarget = () => (settings.translateTo && i18n.CODES.includes(settings.translateTo) ? settings.translateTo : tLang);
const trCache = new Map(); // memory only, emptied when Sultan locks
async function gtxRequest(text, tl) {
  const url = TRANSLATE_URL + '?client=gtx&sl=auto&tl=' + encodeURIComponent(tl) + '&dt=t&q=' + encodeURIComponent(text);
  const res = await net.fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('translate ' + res.status);
  const data = await res.json();
  const parts = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  return { text: parts.map((p) => (Array.isArray(p) && typeof p[0] === 'string' ? p[0] : '')).join(''), from: typeof data[2] === 'string' ? data[2] : '' };
}
async function translateTexts(texts, to) {
  const tl = GOOGLE_LANG[to] || to;
  const out = new Array(texts.length);
  let from = '';
  const todo = [];
  texts.forEach((t, i) => { const hit = trCache.get(tl + '\u0000' + t); if (hit !== undefined) out[i] = hit; else todo.push(i); });
  // several texts per request, one per line; if the lines don't come back one for one, each text is sent alone
  const chunks = [];
  let cur = [], len = 0;
  for (const i of todo) {
    const t = texts[i];
    if (cur.length && (len + t.length > 1400 || cur.length >= 40)) { chunks.push(cur); cur = []; len = 0; }
    cur.push(i); len += t.length + 1;
  }
  if (cur.length) chunks.push(cur);
  const keep = (i, v) => { out[i] = v; if (trCache.size > 8000) trCache.clear(); trCache.set(tl + '\u0000' + texts[i], v); };
  const one = async (chunk) => {
    try {
      const r = await gtxRequest(chunk.map((i) => texts[i]).join('\n'), tl);
      from = from || r.from;
      const lines = r.text.split('\n');
      if (lines.length === chunk.length) { chunk.forEach((i, k) => keep(i, lines[k])); return; }
    } catch (err) { if (chunk.length === 1) throw err; }
    if (chunk.length === 1) return;
    for (const i of chunk) { const r = await gtxRequest(texts[i], tl); from = from || r.from; keep(i, r.text); }
  };
  let next = 0;
  const worker = async () => { while (next < chunks.length) await one(chunks[next++]); };
  await Promise.all([worker(), worker(), worker()]);
  return { out: out.map((v, i) => (typeof v === 'string' ? v : texts[i])), from };
}
const guestFrom = (e) => {
  try { return e.sender.session === session.fromPartition(PARTITION) && e.sender.hostWebContents === (mainWin && mainWin.webContents); } catch { return false; }
};
ipcMain.handle('sultan:translate-text', async (e, req) => {
  if (!guestFrom(e) || !req || !Array.isArray(req.texts)) return { ok: false };
  const texts = req.texts.filter((t) => typeof t === 'string').slice(0, 300).map((t) => t.replace(/\s+/g, ' ').slice(0, 2000));
  const to = i18n.CODES.includes(req.to) ? req.to : translateTarget();
  try { const r = await translateTexts(texts, to); return { ok: true, out: r.out, from: r.from }; } catch { return { ok: false }; }
});
ipcMain.on('sultan:translate-target', (e) => { e.returnValue = guestFrom(e) ? translateTarget() : null; });
ipcMain.handle('translate:info', (e) => (fromUI(e) ? { to: translateTarget(), name: (i18n.LANGUAGES.find((l) => l[0] === translateTarget()) || [])[1] || translateTarget() } : null));

/* ====================== reader mode ====================== */

let readabilitySrc = null;
const reader = require('./reader');
let readerSequence = 0;
// Update only existing readers in owned guest tabs, in their original isolated world.
// No page-visible bridge, no polling and no new permission or IPC endpoint.
function updateReaderMotion() {
  const value = mode === 'real' && settings.animations === 'full' ? 'full' : 'off';
  const code = 'window.__sultanReader?.setMotion(' + JSON.stringify(value) + ')';
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed() || wc.getType() !== 'webview' || wc.hostWebContents !== mainWin?.webContents || !isWebUrl(wc.getURL())) continue;
    wc.executeJavaScriptInIsolatedWorld(1997, [{ code }]).catch(() => {});
  }
}
ipcMain.handle('reader:toggle', async (e, wcId) => {
  const wc = tabContents(e, wcId);
  if (!wc || !isWebUrl(wc.getURL())) return { none: true };
  if (readabilitySrc === null) {
    try { readabilitySrc = fs.readFileSync(require.resolve('@mozilla/readability/Readability.js'), 'utf8'); } catch { readabilitySrc = ''; }
  }
  if (!readabilitySrc) return { none: true };
  const id = ++readerSequence;
  const url = wc.getURL();
  const key = siteKey(new URL(url).hostname);
  const remember = () => mode === 'real' && settings.rememberVideo !== false && !!key;
  const saved = remember() ? videoPrefs[key]?.reader : null;
  const execute = code => wc.executeJavaScriptInIsolatedWorld(1997, [{ code }]);
  try {
    const result = await unlessPageLeaves(wc, execute(readabilitySrc + '\n;' + reader.script(id, url, tLang, T, saved, mode === 'real' ? settings.animations : 'off')));
    if (result?.opened && remember()) {
      reader.follow(id, execute, prefs => {
        if (!remember() || wc.isDestroyed() || tabContents(e, wcId) !== wc ||
            siteKey(new URL(wc.getURL()).hostname) !== key) return false;
        storeSitePreferences(key, { ...videoPrefs[key], reader: prefs });
        return true;
      }).catch(() => { /* the document or tab is gone */ });
    }
    return result || { none: true };
  } catch { return { none: !wc.isDestroyed() && wc.getURL() === url }; } // no message about a page you already left
});

/* ====================== autofill: addresses and cards ====================== */

const AF_ADDRESS = ['name', 'org', 'street', 'zip', 'city', 'state', 'country', 'email', 'phone'];
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
function luhn(num) {
  let sum = 0;
  for (let i = 0; i < num.length; i++) {
    let d = Number(num[num.length - 1 - i]);
    if (i % 2) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return num.length >= 12 && sum % 10 === 0;
}
const cardBrand = (n) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : /^6/.test(n) ? 'Discover' : /^35/.test(n) ? 'JCB' : 'Card');
function cleanAutofill(kind, rec) {
  if (!rec || typeof rec !== 'object') return null;
  const id = typeof rec.id === 'string' && /^[a-z0-9]{6,24}$/.test(rec.id) ? rec.id : crypto.randomBytes(6).toString('hex');
  if (kind === 'address') {
    const out = { id };
    for (const k of AF_ADDRESS) out[k] = clip(rec[k], k === 'street' ? 300 : 120);
    if (!out.name && !out.street && !out.email && !out.phone) return null;
    return out;
  }
  if (kind === 'card') {
    const number = String(rec.number || '').replace(/[\s-]/g, '');
    if (!/^\d{12,19}$/.test(number) || !luhn(number)) return null;
    const m = Number(rec.expMonth), y = Number(rec.expYear);
    return { id, name: clip(rec.name, 120), number, expMonth: m >= 1 && m <= 12 ? m : 0, expYear: y >= 2000 && y <= 2100 ? y : y >= 0 && y < 100 ? 2000 + y : 0 };
  }
  return null;
}
const autofillView = () => ({
  addresses: autofillData.addresses,
  cards: autofillData.cards.map((c) => ({ id: c.id, name: c.name, brand: cardBrand(c.number), last4: c.number.slice(-4), expMonth: c.expMonth, expYear: c.expYear })),
});
ipcMain.handle('autofill:list', (e) => (fromUI(e) && mode === 'real' && vaultKey ? autofillView() : { addresses: [], cards: [] }));
ipcMain.handle('autofill:save', (e, kind, rec) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return { ok: false };
  const old = kind === 'card' && rec && rec.id ? autofillData.cards.find((c) => c.id === rec.id) : null;
  // editing a card without retyping the number keeps the number
  if (old && !rec.number) rec = { ...rec, number: old.number };
  const clean = cleanAutofill(kind, rec);
  if (!clean) return { ok: false, error: kind === 'card' ? 'That card number doesn\u2019t look right.' : 'Fill in at least a name, street, email or phone.' };
  const list = kind === 'card' ? autofillData.cards : autofillData.addresses;
  const dupe = kind === 'card' ? list.findIndex((c) => c.id === clean.id || c.number === clean.number) : list.findIndex((a) => a.id === clean.id);
  if (dupe >= 0) { clean.id = list[dupe].id; list[dupe] = clean; } else list.unshift(clean);
  if (list.length > 30) list.length = 30;
  saveVault();
  return { ok: true, ...autofillView() };
});
ipcMain.handle('autofill:remove', (e, kind, id) => {
  if (!fromUI(e) || mode !== 'real' || !vaultKey) return autofillView();
  if (kind === 'card') autofillData.cards = autofillData.cards.filter((c) => c.id !== id);
  else autofillData.addresses = autofillData.addresses.filter((a) => a.id !== id);
  saveVault();
  return autofillView();
});
// The page script asks for the choices to show under a form field (only Sultan's own script, in the top frame of a secure page)
const autofillAllowed = (e) => {
  if (!guestFrom(e) || mode !== 'real' || !vaultKey || !settings.autofill) return false;
  if (e.senderFrame && e.senderFrame !== e.sender.mainFrame) return false;
  try { const u = new URL(e.sender.getURL()); return u.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname) || u.hostname.endsWith('.localhost'); } catch { return false; }
};
ipcMain.handle('sultan:autofill-list', (e, kind) => {
  if (!autofillAllowed(e)) return [];
  if (kind === 'card') return autofillData.cards.map((c) => ({ id: c.id, label: cardBrand(c.number) + ' \u2022\u2022\u2022\u2022 ' + c.number.slice(-4), sub: [c.name, c.expMonth ? String(c.expMonth).padStart(2, '0') + '/' + String(c.expYear).slice(-2) : ''].filter(Boolean).join(' \u00b7 ') }));
  return autofillData.addresses.map((a) => ({ id: a.id, label: a.name || a.email || a.street, sub: [a.street, [a.zip, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') }));
});
ipcMain.handle('sultan:autofill-get', (e, kind, id) => {
  if (!autofillAllowed(e)) return null;
  const rec = (kind === 'card' ? autofillData.cards : autofillData.addresses).find((x) => x.id === id);
  return rec ? { ...rec } : null;
});
ipcMain.on('sultan:autofill-labels', (e) => {
  e.returnValue = guestFrom(e) ? { manage: T('Manage addresses and cards\u2026'), saved: T('Saved in Sultan') } : null;
});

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

module.exports = { firefoxUserAgent, isGoogleSignIn, isSignIn, parsePlaylist, engineAgeDays, idleShouldLock, sameSite, redirectBlocked, initBlocker, getBlocker: () => blocker, normalizeRecoveryKey, sealBackup, openBackup };
