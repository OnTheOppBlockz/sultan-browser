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
const PARTITION = 'sultan-private';
const LOCK_KEY = 'CommandOrControl+Shift+X';
const BOSS_KEY = 'CommandOrControl+Shift+B';

const FILTER_LISTS = [
  'https://easylist.to/easylist/easylist.txt',
  'https://easylist.to/easylist/easyprivacy.txt',
  'https://ublockorigin.github.io/uAssets/filters/filters.txt',
  'https://ublockorigin.github.io/uAssets/filters/badware.txt',
  'https://ublockorigin.github.io/uAssets/filters/privacy.txt',
  'https://ublockorigin.github.io/uAssets/filters/unbreak.txt',
  'https://ublockorigin.github.io/uAssets/filters/quick-fixes.txt',
  'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=1&mimetype=plaintext',
  'https://secure.fanboy.co.nz/fanboy-cookiemonster.txt', // EasyList Cookie: hides cookie banners (Brave does this by default too)
];

const RISKY_EXT = new Set([
  '.exe', '.msi', '.scr', '.bat', '.cmd', '.com', '.pif', '.vbs', '.vbe', '.js', '.jse', '.wsf', '.wsh',
  '.ps1', '.jar', '.apk', '.dll', '.hta', '.lnk', '.reg', '.cpl', '.msp', '.appx', '.msix',
]);

const toolbar = require('./toolbar');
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
  bookmarksBar: false,
  cornerStyle: 'sharp',
  uiDensity: 'normal',
  sidebarPosition: 'left',
  settingsCategory: 'look',
  animations: 'full',    // full, reduced or off
  uiSoundVolume: 35,     // percent, separate from the video volume limit
  rememberVideo: true,    // remember video speed and volume per site
  pauseOnUnplug: true,    // pause + mute when headphones disconnect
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
  autofill: true,         // fill in saved addresses and cards on forms (kept in your encrypted vault)
};
const BOOLEAN_SETTINGS = [
  'blurOnFocusLoss', 'captureProtection', 'disguise', 'adblock', 'downloadGuard', 'blockThirdPartyCookies', 'saveLogins', 'uiSounds', 'bookmarksBar', 'redirectGuard', 'lockOnSleep', 'wipeOnFailures', 'rememberVideo', 'clearClipboard', 'lockOnMinimize', 'pauseOnUnplug', 'restoreTabs', 'recoveryNagOff', 'autoUpdate', 'tourDone', 'startClock', 'darkSites', 'tabPreviews', 'compactTabs', 'widevine', 'cnameUncloak', 'panelPinned', 'keepSignedIn', 'keepHistory', 'dialPictures', 'videoPopout', 'translateOffer', 'spellcheck', 'autofill', 'httpsOnly', 'fingerprintGuard',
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
let watchLater = [];          // videos saved to watch later (encrypted with the vault)
let videoPrefs = {};          // remembered speed/volume per site (encrypted with the vault)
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

// Domain factories have no side effects until called; accessors keep current shared state.
const { createLockWindow, savedBounds, saveBounds, createMainWindow, openAfterAuth, clipSig, clipEnter, clipLeave, clearSultanClipboard, toggleBoss } = require('./main-windows.js')({
  get BrowserWindow() { return BrowserWindow; },
  get PARTITION() { return PARTITION; },
  get applyIdentity() { return applyIdentity; },
  get blockerReady() { return blockerReady; },
  get bossActive() { return bossActive; },
  set bossActive(value) { bossActive = value; },
  beginExportSession() { exportSession = mode === 'real' && vaultKey ? Symbol() : null; },
  invalidateBossExports() { if (exportSession) exportSession = Symbol(); },
  get clipOnEnter() { return clipOnEnter; },
  set clipOnEnter(value) { clipOnEnter = value; },
  get clipOnLeave() { return clipOnLeave; },
  set clipOnLeave(value) { clipOnLeave = value; },
  get clipQueue() { return clipQueue; },
  get clipboard() { return clipboard; },
  get hotkeyHandler() { return hotkeyHandler; },
  get iconNow() { return iconNow; },
  get lockNow() { return lockNow; },
  get lockWin() { return lockWin; },
  set lockWin(value) { lockWin = value; },
  get mainWin() { return mainWin; },
  set mainWin(value) { mainWin = value; },
  get mode() { return mode; },
  get opening() { return opening; },
  set opening(value) { opening = value; },
  get path() { return path; },
  get remindIfEngineOld() { return remindIfEngineOld; },
  get restoreSignIns() { return restoreSignIns; },
  get saveSettings() { return saveSettings; },
  get screen() { return screen; },
  get settings() { return settings; },
  get signInWins() { return signInWins; },
  get startKeepTimer() { return startKeepTimer; },
  get tellUpdateReady() { return tellUpdateReady; },
  get titleNow() { return titleNow; },
  get widevineReady() { return widevineReady; },
});

const { throttleContents, applyNetworkLimit, applyPageFilter, setupSession, forgetSite, keepSignIns, restoreSignIns, startKeepTimer, wipeSession } = require('./main-session.js')({
  get CHROME_PLATFORM() { return CHROME_PLATFORM; },
  get PAGE_FILTERS() { return PAGE_FILTERS; },
  get PARTITION() { return PARTITION; },
  get T() { return T; },
  get TRACKING_PARAMS() { return TRACKING_PARAMS; },
  get app() { return app; },
  get blocker() { return blocker; },
  get blockingPausedFor() { return blockingPausedFor; },
  get chromeBrandHeader() { return chromeBrandHeader; },
  get cleanUserAgent() { return cleanUserAgent; },
  get cloakedTracker() { return cloakedTracker; },
  get cookieWatch() { return cookieWatch; },
  set cookieWatch(value) { cookieWatch = value; },
  get countBlocked() { return countBlocked; },
  get filterKeys() { return filterKeys; },
  get firefoxUserAgent() { return firefoxUserAgent; },
  get httpAllowed() { return httpAllowed; },
  get httpsUpgraded() { return httpsUpgraded; },
  get isBlockedHost() { return isBlockedHost; },
  get isGoogleSignIn() { return isGoogleSignIn; },
  get isThirdParty() { return isThirdParty; },
  get keepSoonTimer() { return keepSoonTimer; },
  set keepSoonTimer(value) { keepSoonTimer = value; },
  get keepTimer() { return keepTimer; },
  set keepTimer(value) { keepTimer = value; },
  get lastKeep() { return lastKeep; },
  set lastKeep(value) { lastKeep = value; },
  get localAddress() { return localAddress; },
  get mainWin() { return mainWin; },
  get maybeCloaked() { return maybeCloaked; },
  get mode() { return mode; },
  get noteStream() { return noteStream; },
  get permissionCheck() { return permissionCheck; },
  get permissionRequest() { return permissionRequest; },
  get saveVault() { return saveVault; },
  get session() { return session; },
  get settings() { return settings; },
  get siteCookies() { return siteCookies; },
  set siteCookies(value) { siteCookies = value; },
  get siteKey() { return siteKey; },
  get siteStorage() { return siteStorage; },
  set siteStorage(value) { siteStorage = value; },
  get strictAdPage() { return strictAdPage; },
  get strictBlocked() { return strictBlocked; },
  get vaultKey() { return vaultKey; },
  get videoPrefs() { return videoPrefs; },
  get webContents() { return webContents; },
  get installDownloadListener() { return installDownloadListener; },
});

const { loadBlocklist, isBlockedHost, siteOf, sameSite, localAddress, permKinds, sitePerm, setSitePerm, permissionRequest, permissionCheck, isThirdParty, initBlocker, parsePopupRules, loadPopupRules, hostRuleMatch, isPopupAd, notify, queueCollapse, runCollapse, countBlocked, sendBlocked, strictAdPage, cnameOnce, cnameTargets, maybeCloaked, cloakedTracker, blockingPausedFor, firefoxUserAgent, chromeBrandHeader, isGoogleSignIn, matchUserAgent, applyCosmetics, extendedLibrary, applyExtended } = require('./main-blocking.js')({
  get ALWAYS() { return ALWAYS; },
  get ASKABLE() { return ASKABLE; },
  get CHROME_MAJOR() { return CHROME_MAJOR; },
  get CNAME_TTL() { return CNAME_TTL; },
  get COLLAPSE_JS() { return COLLAPSE_JS; },
  get COLLAPSE_TYPES() { return COLLAPSE_TYPES; },
  get ElectronBlocker() { return ElectronBlocker; },
  get FILTER_LISTS() { return FILTER_LISTS; },
  get GOOGLE_SIGNIN_HOSTS() { return GOOGLE_SIGNIN_HOSTS; },
  get LIST_MAX_AGE() { return LIST_MAX_AGE; },
  get app() { return app; },
  get blockedCount() { return blockedCount; },
  get blockedTimer() { return blockedTimer; },
  set blockedTimer(value) { blockedTimer = value; },
  get blocker() { return blocker; },
  set blocker(value) { blocker = value; },
  get blocklist() { return blocklist; },
  set blocklist(value) { blocklist = value; },
  get cnameCache() { return cnameCache; },
  get cnamePending() { return cnamePending; },
  get cnameTestMap() { return cnameTestMap; },
  get collapseQueue() { return collapseQueue; },
  get collapseTimer() { return collapseTimer; },
  set collapseTimer(value) { collapseTimer = value; },
  get cosmeticsKey() { return cosmeticsKey; },
  get extendedLib() { return extendedLib; },
  set extendedLib(value) { extendedLib = value; },
  get fs() { return fs; },
  get mainWin() { return mainWin; },
  get mode() { return mode; },
  get net() { return net; },
  get path() { return path; },
  get pendingPerms() { return pendingPerms; },
  get permSeq() { return permSeq; },
  set permSeq(value) { permSeq = value; },
  get popupAllow() { return popupAllow; },
  set popupAllow(value) { popupAllow = value; },
  get popupBlock() { return popupBlock; },
  set popupBlock(value) { popupBlock = value; },
  get popupRulesLoaded() { return popupRulesLoaded; },
  set popupRulesLoaded(value) { popupRulesLoaded = value; },
  get popupThird() { return popupThird; },
  set popupThird(value) { popupThird = value; },
  get saveVault() { return saveVault; },
  get settings() { return settings; },
  get siteKey() { return siteKey; },
  get strictBypass() { return strictBypass; },
  get tld() { return tld; },
  get userFile() { return userFile; },
  get videoPrefs() { return videoPrefs; },
  get webContents() { return webContents; },
  get writeFileSafe() { return writeFileSafe; },
});

const { hiddenFor, applyUserHides, hideElementAt, showPageMenu, addIntent, hasIntent, isSignIn, closeSignInWindows, redirectBlocked } = require('./main-navigation.js')({
  get INTENT_MS() { return INTENT_MS; },
  get PICK_JS() { return PICK_JS; },
  get SIGNIN_HOSTS() { return SIGNIN_HOSTS; },
  get SIGNIN_PATHS() { return SIGNIN_PATHS; },
  get SultanSearch() { return SultanSearch; },
  get T() { return T; },
  get addWatchLater() { return addWatchLater; },
  get buildMenu() { return buildMenu; },
  get clipboard() { return clipboard; },
  get engine() { return engine; },
  get i18n() { return i18n; },
  get isWebUrl() { return isWebUrl; },
  get mainWin() { return mainWin; },
  get mode() { return mode; },
  get navIntents() { return navIntents; },
  get notify() { return notify; },
  get sameSite() { return sameSite; },
  get saveVault() { return saveVault; },
  get signInWins() { return signInWins; },
  get siteKey() { return siteKey; },
  get siteOf() { return siteOf; },
  get translateTarget() { return translateTarget; },
  get vaultKey() { return vaultKey; },
  get videoPrefs() { return videoPrefs; },
});

const { loadSettings, saveSettings, titleNow, iconNow, applyIdentity, applySettings, registerGlobalKeys, setupUpdater, tellUpdateReady, remindIfEngineOld, uiLang, dictFor, refreshTranslator, trMenu, spellLanguages, applySpellcheck } = require('./main-preferences.js')({
  get BOSS_KEY() { return BOSS_KEY; },
  get DEFAULT_SETTINGS() { return DEFAULT_SETTINGS; },
  get ENGINE_OLD_DAYS() { return ENGINE_OLD_DAYS; },
  get LOCK_KEY() { return LOCK_KEY; },
  get PARTITION() { return PARTITION; },
  get ROLE_LABELS() { return ROLE_LABELS; },
  get T() { return T; },
  set T(value) { T = value; },
  get app() { return app; },
  get applyNetworkLimit() { return applyNetworkLimit; },
  get applyPageFilter() { return applyPageFilter; },
  get bossActive() { return bossActive; },
  get dictFiles() { return dictFiles; },
  get engineAgeDays() { return engineAgeDays; },
  get fs() { return fs; },
  get globalShortcut() { return globalShortcut; },
  get i18n() { return i18n; },
  get icon() { return icon; },
  get lockNow() { return lockNow; },
  get lockWin() { return lockWin; },
  get mainWin() { return mainWin; },
  get mode() { return mode; },
  get nativeTheme() { return nativeTheme; },
  get notify() { return notify; },
  get path() { return path; },
  get session() { return session; },
  get settings() { return settings; },
  set settings(value) { settings = value; },
  get tLang() { return tLang; },
  set tLang(value) { tLang = value; },
  get toggleBoss() { return toggleBoss; },
  get toolbar() { return toolbar; },
  get updateReady() { return updateReady; },
  set updateReady(value) { updateReady = value; },
  get updater() { return updater; },
  set updater(value) { updater = value; },
  get userFile() { return userFile; },
  get validKey() { return validKey; },
  get vaultKey() { return vaultKey; },
  get webContents() { return webContents; },
  get writeFileSafe() { return writeFileSafe; },
});

const { gtxRequest, translateTexts, luhn, cleanAutofill } = require('./main-page-tools.js')({
  get AF_ADDRESS() { return AF_ADDRESS; },
  get GOOGLE_LANG() { return GOOGLE_LANG; },
  get TRANSLATE_URL() { return TRANSLATE_URL; },
  get clip() { return clip; },
  get crypto() { return crypto; },
  get net() { return net; },
  get trCache() { return trCache; },
});

const { installDownloadListener, noteStream, parsePlaylist, fetchStreamPart, pickStream, readVideoRange, registerVideoProtocol, playerPage, addPrivateVideo, trackDownload } = require('./main-downloads.js')({
  get PARTITION() { return PARTITION; },
  get PIECE() { return PIECE; },
  get PIECE_STORED() { return PIECE_STORED; },
  get crypto() { return crypto; },
  get downloadSeq() { return downloadSeq; },
  set downloadSeq(value) { downloadSeq = value; },
  get downloads() { return downloads; },
  get fs() { return fs; },
  get mainWin() { return mainWin; },
  get mode() { return mode; },
  get notify() { return notify; },
  get path() { return path; },
  get pieceAad() { return pieceAad; },
  get privateVideos() { return privateVideos; },
  get saveVault() { return saveVault; },
  get session() { return session; },
  get streamsSeen() { return streamsSeen; },
  get vaultKey() { return vaultKey; },
  get videoFile() { return videoFile; },
  get videoKey() { return videoKey; },
  get RISKY_EXT() { return RISKY_EXT; },
  get T() { return T; },
  get app() { return app; },
  get bossActive() { return bossActive; },
  get downloadActions() { return downloadActions; },
  get downloadLocations() { return downloadLocations; },
  get settings() { return settings; },
  get shell() { return shell; },
  get videoNames() { return videoNames; },
});


// Write to a temporary file, then swap it in: a crash or power cut mid-save can't leave a half-written file
function writeFileSafe(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

/* ====================== settings ====================== */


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


/* ====================== password + vault ====================== */

const hashPassword = (password, salt) => crypto.scryptSync(password, salt, 64);

function readAuth() {
  try { return JSON.parse(fs.readFileSync(userFile('auth.json'), 'utf8')); } catch { return null; }
}
function writeAuth(auth) { writeFileSafe(userFile('auth.json'), JSON.stringify(auth)); }

function makeRecord(password) {
  const salt = crypto.randomBytes(16);
  return { salt: salt.toString('hex'), hash: hashPassword(password, salt).toString('hex') };
}

function matches(record, password) {
  try {
    const attempt = hashPassword(password, Buffer.from(record.salt, 'hex'));
    return crypto.timingSafeEqual(attempt, Buffer.from(record.hash, 'hex'));
  } catch {
    return false;
  }
}

function deriveVaultKey(password, auth) {
  return crypto.scryptSync(password, Buffer.from(auth.vaultSalt, 'hex'), 32);
}

// Favorites and logins are encrypted with their own random key. That key is stored twice, each copy
// locked (AES-256-GCM): once with your password and, if you create one, once with your recovery key.
function wrapKey(key, kek) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', kek, iv);
  const enc = Buffer.concat([c.update(key), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('hex');
}
function unwrapKey(hex, kek) {
  try {
    const buf = Buffer.from(String(hex), 'hex');
    const d = crypto.createDecipheriv('aes-256-gcm', kek, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  } catch { return null; }
}
// Password record + the vault key locked with that password
function passwordRecord(password, key) {
  const rec = { ...makeRecord(password), vaultSalt: crypto.randomBytes(16).toString('hex') };
  rec.wrap = wrapKey(key, deriveVaultKey(password, rec));
  return rec;
}

/* ---- recovery key: 32 random characters, shown once, never stored by Sultan ---- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
// Forgiving input: any case, any spaces or dashes, and 0/1/8 read as O/I/B (they never appear in a key)
const normalizeRecoveryKey = (text) => String(text || '').toUpperCase().replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B').replace(/[^A-Z2-7]/g, '');
const recoveryKek = (key, salt) => crypto.scryptSync(normalizeRecoveryKey(key), Buffer.from(salt, 'hex'), 32);
function newRecovery(vaultKeyToLock) {
  const key = base32Encode(crypto.randomBytes(20)); // 160 bits
  const salt = crypto.randomBytes(16).toString('hex');
  return { key, record: { salt, wrap: wrapKey(vaultKeyToLock, recoveryKek(key, salt)) } };
}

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
  vaultKey = null; favorites = []; logins = []; watchLater = []; videoPrefs = {}; lastTabs = []; pinnedTabs = []; sidePanels = []; myWallpaper = ''; workspaceList = []; siteCookies = []; keptHistory = []; siteStorage = {}; openTabs = []; privateVideos = []; autofillData = { addresses: [], cards: [] };
  try { fs.rmSync(userFile('videos'), { recursive: true, force: true }); } catch { /* none saved */ }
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
  favorites = [];
  logins = [];
  watchLater = [];
  videoPrefs = {};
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
  lastTabs = Array.isArray(data.lastTabs) ? data.lastTabs : [];
  pinnedTabs = Array.isArray(data.pinnedTabs) ? data.pinnedTabs : [];
  sidePanels = Array.isArray(data.sidePanels) ? data.sidePanels : [];
  workspaceList = Array.isArray(data.workspaces) ? data.workspaces : [];
  myWallpaper = typeof data.wallpaper === 'string' && data.wallpaper.startsWith('data:image/jpeg;base64,') ? data.wallpaper : '';
  siteCookies = Array.isArray(data.siteCookies) ? data.siteCookies : [];
  keptHistory = Array.isArray(data.history) ? data.history : [];
  siteStorage = data.siteStorage && typeof data.siteStorage === 'object' && !Array.isArray(data.siteStorage) ? data.siteStorage : {};
  privateVideos = Array.isArray(data.privateVideos) ? data.privateVideos : [];
  const af = data.autofill && typeof data.autofill === 'object' ? data.autofill : {};
  autofillData = { addresses: Array.isArray(af.addresses) ? af.addresses : [], cards: Array.isArray(af.cards) ? af.cards : [] };
}

function encryptVault(key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify({ favorites, logins, watchLater, videoPrefs, lastTabs, pinnedTabs, sidePanels, siteCookies, history: keptHistory, siteStorage, wallpaper: myWallpaper, workspaces: workspaceList, privateVideos, autofill: autofillData }), 'utf8'), cipher.final()]);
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
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { if (fs.existsSync(file)) fs.renameSync(file, userFile('vault.prev.bin')); } catch { /* keep going */ }
  fs.renameSync(tmp, file); // (a crash right between the two leaves the previous copy, which opens instead)
}

/* ====================== blocking ====================== */


/* ---------- secure connections: http is upgraded to https, with a way out for sites that have none ---------- */
const httpAllowed = new Set();      // hosts you chose "Continue to the insecure site" for (until Sultan locks)
const httpsUpgraded = new Map();    // webContents id -> { https, http } of the page last upgraded there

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
const ALWAYS = { fullscreen: 1, 'clipboard-sanitized-write': 1, pointerLock: 1 };
const pendingPerms = new Map(); // id -> { cb, timer }
let permSeq = 0;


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


const LIST_MAX_AGE = 7 * 24 * 3600 * 1000;
// The tracking tags Brave takes off links (its "query filter" list)
const TRACKING_PARAMS = new Set(['__hsfp', '__hssc', '__hstc', '__s', '_hsenc', '_openstat', 'dclid', 'fbclid', 'gbraid', 'gclid', 'hsCtaTracking',
  'igshid', 'mc_eid', 'ml_subscriber', 'ml_subscriber_hash', 'msclkid', 'oft_c', 'oft_ck', 'oft_d', 'oft_id', 'oft_ids', 'oft_k', 'oft_lk', 'oft_sk',
  'oly_anon_id', 'oly_enc_id', 'rb_clickid', 's_cid', 'ss_email_id', 'twclid', 'vero_conv', 'vero_id', 'wbraid', 'wickedid', 'yclid']);


/* ---------- pop-up ad rules, as uBlock Origin and Brave use them ---------- */
// "||ads.example^$popup": a new tab or window to that site is an ad, even after a real click
// (the see-through link laid over a video player is the classic one). Only site-wide rules are used.
let popupBlock = new Set();
let popupAllow = new Set();
let popupThird = new Set(); // rules marked third-party: the ad site's own pages may still open its pop-ups
let popupRulesLoaded = false;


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
const strictBlocked = new Map(); // webContents id -> address stopped there last
const strictBypass = new Set();  // sites you chose "Open anyway" for (until Sultan locks)

/* ---------- disguised trackers ("CNAME uncloaking", as in Brave and uBlock on Firefox) ---------- */
// Some sites hide a tracker behind an address of their own (metrics.site.com) that is really just a pointer
// (a DNS "CNAME") to the tracker's server. Sultan looks the pointer up, over the same encrypted DNS it uses
// for everything, and judges the request by where it really goes.
const cnameCache = new Map();   // host -> { targets: [...], at }
const cnamePending = new Map(); // host -> Promise
const CNAME_TTL = 60 * 60 * 1000;
const cnameTestMap = (() => { try { return process.env.SULTAN_CNAME_MAP ? JSON.parse(process.env.SULTAN_CNAME_MAP) : null; } catch { return null; } })();


ipcMain.handle('adblock:why', (e, wcId, url) => (fromUI(e) && strictBlocked.get(Number(wcId)) === url ? 'adpage' : ''));


// Sites see an ordinary Chrome, not "Sultan" or "Electron": that would name the app in every
// site's logs, make you easy to recognise, and make some sites (Google sign-in) refuse to work
const cleanUserAgent = () => app.userAgentFallback
  .replace(/ Sultan\/\S+/gi, '').replace(/ Electron\/\S+/g, '')
  .replace(/Chrome\/(\d+)\.[\d.]+/, 'Chrome/$1.0.0.0'); // Chrome itself only shows the main version


const GOOGLE_SIGNIN_HOSTS = new Set(['accounts.google.com', 'accounts.youtube.com']);
const CHROME_MAJOR = (process.versions.chrome || '0').split('.')[0];
const CHROME_PLATFORM = process.platform === 'win32' ? '"Windows"' : process.platform === 'darwin' ? '"macOS"' : '"Linux"';

// The page preloads ask which identity to show (answered synchronously, before the page's own scripts run)
ipcMain.on('sultan:identity', (e) => { e.returnValue = { google: settings.googleIdentity === 'firefox' ? 'firefox' : 'chrome', popout: settings.videoPopout !== false }; });


/* ---------- staying signed in (all sites), kept encrypted in your vault ---------- */
// The browsing session itself lives only in memory. So you don't have to sign in again after every
// lock, the sites' cookies are copied into your encrypted vault when Sultan locks or closes (and every
// couple of minutes, in case the PC crashes), and put back when you unlock. Never in the decoy browser.
let keepTimer = null;

let lastKeep = 0;


let keepSoonTimer = null;
let cookieWatch = false;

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


/* ====================== hiding ad boxes (cosmetic filtering) ====================== */
// Blocking the ad itself can leave an empty box. The filter lists also say which page elements are
// ads, so Sultan hides those too: it reads the page's class and id names (read only) and adds the
// matching "hide this" styles. Pages with blocking paused are left alone.
const cosmeticsKey = new Map(); // tab id -> the style sheet added to its current page


/* ---------- extended hiding rules (":has-text(...)", ":upward(...)" etc., as Brave and uBlock support) ---------- */
// The lists' rules that plain CSS can't express are matched by Ghostery's selector engine, run in Sultan's
// own isolated world (the page can't see it): matching elements get the marker the hiding style already
// targets, again whenever the page changes (at most twice a second).
let extendedLib = null;


/* ====================== saving streamed videos (HLS) ====================== */
// Many sites send video as a playlist of small pieces. Sultan notes the playlists each tab loads,
// then fetches the pieces in order and joins them into one file. Encrypted streams, live streams
// and streams with separate sound are left alone.
const streamsSeen = new Map(); // tab id -> [{ url, at }] (memory only)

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


const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ts': 'video/mp2t', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska' };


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
  const k = String(input.key).toLowerCase();
  if (k === 'f5' && !input.alt) return 'reload';
  if (k === 'f11') return 'fullscreen';
  if (input.control && !input.alt) {
    if (k === '=' || k === '+') return 'zoom-in';
    if (k === '-' || k === '_') return 'zoom-out';
    if (!input.shift) {
      if (k === 't') return 'new-tab';
      if (k === 'w') return 'close-tab';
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
      if (k === 'delete') return 'fresh-start';
    }
  }
  if (input.alt && !input.control && !input.shift) {
    if (k === 'p') return 'pip';
    if (k === 't') return 'theater';
    if (k === '[') return 'slower';
    if (k === ']') return 'faster';
    if (k === 'm') return 'mute';
    if (k === 'o') return 'open-blocked';
    if (k === 'w') return 'watch-later';
    if (k === 'j') return 'skip-back';
    if (k === 'l') return 'skip-forward';
    if (k === 'k') return 'play-pause';
    if (k === 'r') return 'ab-loop';
    if (k === 'd') return 'save-video';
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

/* ====================== windows ====================== */


/* ---- clipboard: forget what you copied in Sultan when it locks ---- */

// Clipboard checks run one after another, in the order they happened
let clipChain = Promise.resolve();
const clipQueue = (fn) => { clipChain = clipChain.then(fn).catch(() => {}); return clipChain; };
let clipOnEnter = null;   // clipboard when Sultan came to the front
let clipOnLeave = null;   // clipboard when Sultan went to the background, if Sultan changed it


function flushVideoPrefs() {
  if (videoPrefsTimer) { clearTimeout(videoPrefsTimer); videoPrefsTimer = null; saveVault(); }
  if (positionTimer) { clearTimeout(positionTimer); positionTimer = null; saveVault(); } // private video positions
}

// Remembers your tabs for next time (only with the switch on; the panic key never does)
function rememberTabs(panic) {
  if (mode !== 'real' || !vaultKey) return;
  const next = !panic && settings.restoreTabs ? openTabs.slice(0, 40) : [];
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
  strictBypass.clear(); strictBlocked.clear();
  httpAllowed.clear(); httpsUpgraded.clear(); fpSecret = crypto.randomBytes(32);
  for (const [id, p] of pendingPerms) { pendingPerms.delete(id); clearTimeout(p.timer); try { p.cb(false); } catch { /* gone */ } }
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
  dialPicTaken.clear();
  favorites = [];
  logins = [];
  watchLater = [];
  videoPrefs = {};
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
  if (!lockWin) createLockWindow();
  if (mainWin) { saveBounds(); mainWin.destroy(); mainWin = null; }
  faviconCache.clear();
  downloads.clear();
  applyIdentity(lockWin);
  await wipeSession();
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


/* ====================== per-page protections ====================== */

/* ====================== redirect guard ====================== */

// What you just clicked (links) or submitted (forms), per tab, for a few seconds.
// A page may only take you to another site, or open one in a new tab, if it matches one of these.
const navIntents = new Map(); // webContents id -> [{ site, at }]
const INTENT_MS = 4000;


/* ---------- "Sign in with Google" and similar: sign-in windows are allowed ---------- */
// These pages only ever ask you to log in. They open as a small popup window that must stay
// linked to the site that opened it, or the site never learns that you signed in.
const SIGNIN_HOSTS = ['accounts.google.com', 'appleid.apple.com', 'login.microsoftonline.com', 'login.live.com', 'account.live.com'];
const SIGNIN_PATHS = [
  [/(^|\.)facebook\.com$/, /\/dialog\/oauth/],
  [/^(www\.)?discord\.com$/, /^\/(api\/)?oauth2\//],
  [/^(www\.|api\.)?(x|twitter)\.com$/, /^\/(i\/)?oauth/],
  [/^github\.com$/, /^\/login(\/oauth)?/],
  [/(^|\.)paypal\.com$/, /^\/(checkoutnow|webapps\/hermes|signin|connect|agreements|pay)/], // PayPal checkout windows
];

const signInWins = new Set();


// The page script reports clicks and form submits synchronously, so they always arrive before the navigation
ipcMain.on('nav-intent', (e, url) => {
  // The page waits for this answer, so it must always be sent, whatever happens
  try { if (e.sender.getType() === 'webview' && typeof url === 'string') addIntent(e.sender, url); } catch { /* ignore */ }
  e.returnValue = true;
});

app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;
  contents.once('destroyed', () => navIntents.delete(contents.id));

  // Stop sites from discovering your real IP through WebRTC
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');

  contents.once('dom-ready', () => throttleContents(contents));
  contents.on('dom-ready', () => { if (mode === 'real') applyUserHides(contents); filterKeys.delete(contents.id); applyPageFilter(contents); });
  contents.once('destroyed', () => filterKeys.delete(contents.id));
  contents.on('context-menu', (_e, params) => showPageMenu(contents, params));
  contents.on('before-input-event', hotkeyHandler);

  // Popups: new tabs are allowed on the same site, or to a site you just clicked a link to
  contents.setWindowOpenHandler(({ url }) => {
    if (isSignIn(url) && mainWin && !mainWin.isDestroyed()) {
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
    if (mainWin && !mainWin.isDestroyed()) {
      if (sameSite(contents.getURL(), url) || hasIntent(contents, url)) mainWin.webContents.send('open-tab', url);
      else mainWin.webContents.send('popup-blocked', url);
    }
    return { action: 'deny' };
  });

  contents.on('did-start-navigation', (ev, legacyUrl, _inPage, isMain) => {
    const main = ev && typeof ev.isMainFrame === 'boolean' ? ev.isMainFrame : isMain;
    if (main) matchUserAgent(contents, (ev && ev.url) || legacyUrl);
  });
  contents.on('will-redirect', (ev, legacyUrl, _inPage, isMain) => {
    const main = ev && typeof ev.isMainFrame === 'boolean' ? ev.isMainFrame : isMain;
    if (main) matchUserAgent(contents, (ev && ev.url) || legacyUrl);
  });

  // A page whose script is stuck: tell the window so it can offer "Wait" or "Reload page"
  contents.on('unresponsive', () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('tab-hung', contents.id, true); });
  contents.on('responsive', () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('tab-hung', contents.id, false); });

  contents.on('did-create-window', (win) => {
    signInWins.add(win);
    win.once('closed', () => signInWins.delete(win));
    try { win.setContentProtection(!!settings.captureProtection); } catch { /* ignore */ }
    try { win.removeMenu(); } catch { /* ignore */ }
    const wc = win.webContents;
    wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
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
  if (typeof password !== 'string' || password.length < 6) return { ok: false, error: 'Use at least 6 characters.' };
  const key = crypto.randomBytes(32);
  writeAuth(passwordRecord(password, key));
  writeFailures(0);
  mode = 'real';
  vaultKey = key;
  loadVault();
  openAfterAuth();
  return { ok: true };
});

ipcMain.handle('auth:verify', async (e, password) => {
  if (!fromLock(e) || opening) return { ok: false, error: '' };
  const pw = String(password);
  await attemptDelay();
  const auth = readAuth();
  if (!auth) return { ok: false, error: 'No password set.' };

  if (matches(auth, pw)) {
    let key;
    if (auth.wrap) {
      key = unwrapKey(auth.wrap, deriveVaultKey(pw, auth));
      if (!key) return { ok: false, error: 'Sultan\'s key file is damaged, so your favorites and logins can\'t be opened.' };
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

  if (auth.duress && matches(auth.duress, pw)) {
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
});

// Forgotten password: your recovery key lets you choose a new one
ipcMain.handle('auth:recover', async (e, { key, password } = {}) => {
  if (!fromLock(e) || opening) return { ok: false, error: '' };
  const auth = readAuth();
  if (!auth || !auth.recovery) return { ok: false, error: 'No recovery key has been created.' };
  if (typeof password !== 'string' || password.length < 6) return { ok: false, error: 'Use at least 6 characters for the new password.' };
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
  return { mode, version: app.getVersion(), settings, favorites, restoreTabs, pinned, panels, workspaces: mode === 'real' ? workspaceList : [], wallpaper: mode === 'real' ? myWallpaper : '', history: keptHist, vaultProblem: mode === 'real' && vaultBroken, intrusion, skipTour, duressSet: !!(auth && auth.duress), recoverySet: !!(auth && auth.recovery) };
});

ipcMain.handle('settings:set', (e, patch) => {
  if (!fromUI(e)) return settings;
  if (mode !== 'real' || !patch || typeof patch !== 'object') return settings;
  const beforeLang = settings.language;
  settings = { ...settings, ...sanitizeSettings(patch) };
  saveSettings();
  if (settings.language !== beforeLang) refreshTranslator();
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
  if (typeof password !== 'string' || password.length < 6) return { ok: false, error: 'Use at least 6 characters.' };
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
  if (typeof newPw !== 'string' || newPw.length < 6) return { ok: false, error: 'Use at least 6 characters.' };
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
  const kept = regular.slice(0, 40);
  if (selected >= kept.length) kept[kept.length - 1] = regular[selected];
  openTabs = kept.map(t => ({
    url: String(t.url), title: String(t.title || '').slice(0, 140), active: !!t.active,
    pinned: false, group: savedGroup(t.group), ws: Number.isInteger(t.ws) ? t.ws : 0,
  }));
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


// "Reload page" on a frozen tab: end its stuck page process; the window then loads the page again
ipcMain.handle('tab:end-hung', (e, wcId) => {
  if (!fromUI(e)) return false;
  const wc = webContents.fromId(Number(wcId));
  if (!wc || wc.isDestroyed() || wc.getType() !== 'webview') return false;
  try { wc.forcefullyCrashRenderer(); return true; } catch { return false; }
});
ipcMain.handle('update:state', (e) => (fromUI(e) && mode === 'real' && vaultKey ? updateReady : null));
ipcMain.handle('update:install', (e) => {
  if (!fromUI(e) || !updater || !updateReady) return false;
  setImmediate(() => { try { updater.quitAndInstall(true, true); } catch { /* ignore */ } });
  return true;
});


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
// One file holding favorites, logins, Watch later and remembered video settings, encrypted
// with your Sultan password (AES-256-GCM, key from scrypt). Nothing else (no history, no settings).
const BACKUP_MAGIC = Buffer.from('SULTANBK1');
const BACKUP_KDF = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function sealBackup(password, payload) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(password, salt, 32, BACKUP_KDF);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(BACKUP_MAGIC);
  const body = Buffer.concat([c.update(JSON.stringify(payload), 'utf8'), c.final()]);
  return Buffer.concat([BACKUP_MAGIC, salt, iv, c.getAuthTag(), body]);
}
function openBackup(password, file) {
  const m = BACKUP_MAGIC.length;
  if (file.length < m + 44 || !file.subarray(0, m).equals(BACKUP_MAGIC)) throw new Error('format');
  const salt = file.subarray(m, m + 16);
  const iv = file.subarray(m + 16, m + 28);
  const tag = file.subarray(m + 28, m + 44);
  const key = crypto.scryptSync(password, salt, 32, BACKUP_KDF);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(BACKUP_MAGIC);
  d.setAuthTag(tag);
  const text = Buffer.concat([d.update(file.subarray(m + 44)), d.final()]).toString('utf8'); // throws on a wrong password
  return JSON.parse(text);
}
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
    writeFileSafe(file, sealBackup(String(password), { app: 'Sultan', version: 1, created: Date.now(), favorites, logins, watchLater, videoPrefs }));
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
    const result = await frame.executeJavaScript(code, true);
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


const dictFiles = new Map();

let T = (s) => s;
let tLang = 'en-US';

// Sultan's own pages ask for their texts (the browser window and lock screen, and the Sultan start/error pages)
const ownPage = (u) => { try { return u.startsWith(pathToFileURL(__dirname).href + '/'); } catch { return false; } };
ipcMain.on('sultan:i18n', (e) => {
  const fromOwn = (mainWin && e.sender === mainWin.webContents) || (lockWin && e.sender === lockWin.webContents) || ownPage(e.sender.getURL());
  e.returnValue = fromOwn ? { lang: tLang, dict: dictFor(tLang), rtl: i18n.RTL.includes(tLang) } : null;
});
ipcMain.handle('i18n:languages', (e) => (fromUI(e) ? { languages: i18n.LANGUAGES, current: tLang, system: i18n.bestLanguage((() => { try { return app.getLocale(); } catch { return 'en-US'; } })()) } : null));
// Native menus: every label in your language (Electron's built-in edit commands get labels too)
const ROLE_LABELS = { undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', selectAll: 'Select all' };

const buildMenu = (items) => Menu.buildFromTemplate(trMenu(items));
ipcMain.handle('app:restart', (e) => {
  if (!fromUI(e) || mode !== 'real') return false;
  app.relaunch();
  setTimeout(() => app.quit(), 50);
  return true;
});

/* ====================== spell check ====================== */


/* ====================== printing ====================== */

const tabContents = (e, wcId) => {
  if (!fromUI(e)) return null;
  const wc = webContents.fromId(Number(wcId));
  return wc && !wc.isDestroyed() && wc.hostWebContents === mainWin.webContents ? wc : null;
};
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
    const result = await execute(readabilitySrc + '\n;' + reader.script(id, url, tLang, T, saved));
    if (result?.opened && remember()) {
      reader.follow(id, execute, prefs => {
        if (!remember() || wc.isDestroyed() || tabContents(e, wcId) !== wc ||
            siteKey(new URL(wc.getURL()).hostname) !== key) return false;
        storeSitePreferences(key, { ...videoPrefs[key], reader: prefs });
        return true;
      }).catch(() => { /* the document or tab is gone */ });
    }
    return result || { none: true };
  } catch { return { none: true }; }
});

/* ====================== autofill: addresses and cards ====================== */

const AF_ADDRESS = ['name', 'org', 'street', 'zip', 'city', 'state', 'country', 'email', 'phone'];
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

const cardBrand = (n) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : /^6/.test(n) ? 'Discover' : /^35/.test(n) ? 'JCB' : 'Card');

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
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');

// Chrome's own parts (the PDF viewer, print preview, spelling, pages' language) speak your language too
try {
  let early = {};
  try { early = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')) || {}; } catch { early = {}; }
  const lang = !early.langV && (!early.language || early.language === 'auto') ? 'en-US' : early.language; // English unless you chose otherwise
  if (i18n.CODES.includes(lang)) app.commandLine.appendSwitch('lang', lang);
} catch { /* first start: Windows' language */ }

// sultan-video://v/<id>/<name> plays a private video, decrypted on the fly (see "private videos")
protocol.registerSchemesAsPrivileged([{ scheme: 'sultan-video', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit(); // a second Sultan would fight over the same data; the first one keeps running
} else {
  app.on('second-instance', () => {
    const win = mainWin || lockWin;
    if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);

    // Encrypted DNS so lookups aren't sent in plain text
    app.configureHostResolver({
      secureDnsMode: 'secure',
      secureDnsServers: ['https://cloudflare-dns.com/dns-query'],
    });

    loadSettings();
    refreshTranslator();
    loadBlocklist();
    setupSession();
    applySpellcheck();
    registerVideoProtocol();
    applyNetworkLimit();
    blockerReady = initBlocker();
    startWidevine();
    createLockWindow();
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
  // stay signed in: the sign-in cookies are put in the vault before Sultan closes
  if (storageSaveTimer) { clearTimeout(storageSaveTimer); storageSaveTimer = null; try { saveVault(); } catch { /* best effort */ } }
  if (!quitKept && mode === 'real' && vaultKey && settings.keepSignedIn) { ev.preventDefault(); quitKept = true; Promise.race([keepSignIns(), new Promise((r) => setTimeout(r, 3000))]).catch(() => {}).finally(() => app.quit()); return; }
  flushVideoPrefs(); rememberTabs(false); wipeSession(); try { app.clearRecentDocuments(); } catch { /* not on this system */ } });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  if (!lockWin && !mainWin) app.quit();
});

module.exports = { firefoxUserAgent, isGoogleSignIn, isSignIn, parsePlaylist, engineAgeDays, idleShouldLock, sameSite, redirectBlocked, initBlocker, getBlocker: () => blocker, normalizeRecoveryKey, sealBackup, openBackup };
