// Domain functions. The composition root supplies live references to shared state.
module.exports = function createWindows(deps) {

function createLockWindow() {
  deps.lockWin = new deps.BrowserWindow({
    width: 420,
    height: 540,
    resizable: false,
    maximizable: false,
    title: deps.titleNow(),
    icon: deps.iconNow(),
    backgroundColor: '#0b0a0f',
    webPreferences: {
      preload: deps.path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  deps.lockWin.setContentProtection(!!deps.settings.captureProtection);
  deps.lockWin.on('page-title-updated', (e) => e.preventDefault());
  deps.lockWin.loadFile(deps.path.join(__dirname, 'lock.html'));
  deps.lockWin.on('closed', () => { deps.lockWin = null; });
}

// Remember the window size and position (only if it is still on a connected screen)
function savedBounds() {
  const b = deps.settings.windowBounds;
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null;
  const visible = deps.screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x + 100 <= a.x + a.width && b.y + 60 <= a.y + a.height && b.x + b.width - 100 >= a.x && b.y >= a.y - 20;
  });
  return visible ? b : null;
}

function saveBounds() {
  if (!deps.mainWin || deps.mainWin.isDestroyed() || deps.mainWin.isFullScreen() || deps.mainWin.isMinimized()) return;
  deps.settings.windowBounds = { ...deps.mainWin.getNormalBounds(), maximized: deps.mainWin.isMaximized() };
  deps.saveSettings();
}

function createMainWindow() {
  const bounds = savedBounds();
  deps.mainWin = new deps.BrowserWindow({
    width: bounds ? bounds.width : 1280,
    height: bounds ? bounds.height : 800,
    ...(bounds ? { x: bounds.x, y: bounds.y } : {}),
    minWidth: 860,
    minHeight: 520,
    title: deps.titleNow(),
    icon: deps.iconNow(),
    backgroundColor: '#0b0a0f',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0b0a0f', symbolColor: '#d9d4e4', height: 40 },
    webPreferences: {
      preload: deps.path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: true,
      spellcheck: false,
    },
  });
  if (bounds && bounds.maximized) deps.mainWin.maximize();
  deps.mainWin.setContentProtection(!!deps.settings.captureProtection);
  deps.mainWin.on('page-title-updated', (e) => e.preventDefault());
  deps.mainWin.on('close', saveBounds);
  // The browser window itself never opens new windows or leaves its own page:
  // anything like that would run outside the private, ad-blocked session
  deps.mainWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  deps.mainWin.webContents.on('will-navigate', (e) => e.preventDefault());
  deps.mainWin.loadFile(deps.path.join(__dirname, 'index.html'));

  deps.mainWin.webContents.on('before-input-event', deps.hotkeyHandler);
  deps.mainWin.on('focus', () => { clipEnter(); deps.mainWin.webContents.send('win-focus', true); });
  // If Sultan's own window crashes, it never stays open half-broken: it locks (wiping the session as usual),
  // and the lock screen comes back so you can carry on
  deps.mainWin.webContents.on('render-process-gone', (_e, details) => {
    if (details && details.reason === 'clean-exit') return;
    console.error('Sultan window stopped (' + (details && details.reason) + '): locking');
    setImmediate(() => { deps.lockNow({ crashed: true }).catch(() => {}); });
  });
  // The back/forward buttons on the side of many mice (Windows and Linux report them as "app commands")
  deps.mainWin.on('app-command', (_e, cmd) => {
    if (!deps.mainWin || deps.mainWin.isDestroyed()) return;
    if (cmd === 'browser-backward') deps.mainWin.webContents.send('hotkey', 'back');
    else if (cmd === 'browser-forward') deps.mainWin.webContents.send('hotkey', 'forward');
  });
  deps.mainWin.on('blur', () => {
    clipLeave();
    // Moving to one of Sultan's own sign-in windows isn't leaving Sultan: no blur, no mute
    setTimeout(() => {
      if (!deps.mainWin || deps.mainWin.isDestroyed() || deps.mainWin.isFocused()) return;
      const f = deps.BrowserWindow.getFocusedWindow();
      if (f && deps.signInWins.has(f)) return;
      deps.mainWin.webContents.send('win-focus', false);
    }, 60);
  });
  deps.mainWin.on('minimize', () => { if (deps.settings.lockOnMinimize && deps.mode === 'real') setImmediate(deps.lockNow); });
  clipEnter(); // a new window opens in front

  // Locked-down webviews: no node, no preloads, our private partition only.
  deps.mainWin.webContents.on('will-attach-webview', (_e, webPreferences, params) => {
    // The only script pages ever get is ours (login autofill); it exposes nothing to the page itself
    webPreferences.preload = deps.path.join(__dirname, 'guest-preload.js');
    webPreferences.spellcheck = !!deps.settings.spellcheck; // dictionaries come from Google once; what you type stays here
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
    params.partition = deps.PARTITION;
  });

  deps.mainWin.on('closed', () => { deps.mainWin = null; });
}

async function openAfterAuth() {
  if (deps.opening || (deps.mainWin && !deps.mainWin.isDestroyed())) return;
  deps.opening = true;
  try {
    // Give the ad-block lists a few seconds to finish loading (first run downloads them)
    await Promise.race([deps.blockerReady, new Promise((r) => setTimeout(r, 8000))]);
    await Promise.race([deps.restoreSignIns().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]); // you're still signed in to your sites
    await Promise.race([deps.widevineReady, new Promise((r) => setTimeout(r, 3000))]); // Netflix & co. can play straight away
    deps.startKeepTimer();
    deps.beginExportSession();
    createMainWindow();
    deps.remindIfEngineOld();
    deps.tellUpdateReady();
    if (deps.lockWin) deps.lockWin.close();
  } finally {
    deps.opening = false;
  }
}

// Only clears it when the clipboard was changed while Sultan was in front, and nothing
// newer was copied in another app since, so text you copied elsewhere is never lost.
// Works with both clipboard APIs: the newer promise-based one (Electron 44+) and the older one.
async function clipSig() {
  try {
    if (typeof deps.clipboard.availableFormats === 'function') {
      return deps.clipboard.availableFormats().join(',') + '|' + deps.clipboard.readText() + '|' + JSON.stringify(deps.clipboard.readImage().getSize());
    }
    const parts = [];
    for (const item of await deps.clipboard.read()) {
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

function clipEnter() { deps.clipQueue(async () => { deps.clipOnEnter = await clipSig(); }); }

function clipLeave() {
  deps.clipQueue(async () => {
    const now = await clipSig();
    if (deps.clipOnEnter !== null && now !== deps.clipOnEnter) deps.clipOnLeave = now;
    deps.clipOnEnter = null;
  });
}

function clearSultanClipboard() {
  if (!deps.settings.clearClipboard) return;
  const focused = !!(deps.mainWin && !deps.mainWin.isDestroyed() && deps.mainWin.isFocused()); // decided now, before the window closes
  deps.clipQueue(async () => {
    const now = await clipSig();
    const changedHere = focused ? (deps.clipOnEnter !== null && now !== deps.clipOnEnter) : (deps.clipOnLeave !== null && now === deps.clipOnLeave);
    if (changedHere) { try { deps.clipboard.clear(); } catch { /* nothing to clear */ } }
    deps.clipOnEnter = null;
    deps.clipOnLeave = null;
  });
}

function toggleBoss() {
  if (!deps.mainWin || deps.mainWin.isDestroyed()) return;
  deps.bossActive = !deps.bossActive;
  if (deps.bossActive) deps.invalidateBossExports();
  deps.applyIdentity(deps.mainWin);
  try {
    deps.mainWin.setTitleBarOverlay({ color: deps.bossActive ? '#185abd' : '#0b0a0f', symbolColor: deps.bossActive ? '#ffffff' : '#d9d4e4', height: 40 });
  } catch { /* not supported */ }
  deps.mainWin.webContents.send('boss', deps.bossActive);
  // An open sign-in window would give the game away: hide it with the boss page, bring it back after
  for (const w of deps.signInWins) { try { if (!w.isDestroyed()) { if (deps.bossActive) w.hide(); else w.show(); } } catch { /* gone */ } }
}

return { createLockWindow, savedBounds, saveBounds, createMainWindow, openAfterAuth, clipSig, clipEnter, clipLeave, clearSultanClipboard, toggleBoss };
};
