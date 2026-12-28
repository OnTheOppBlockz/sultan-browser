/* ====================== start ====================== */

(async function boot() {
  const init = await window.sultan.init();
  mode = init.mode;
  guestPartition = init.partition;
  extensionsOn = init.extensionsOn;
  if (extensionsOn) window.sultan.extButtons().then(drawExtensionButtons);
  settings = init.settings;
  favorites = init.favorites;
  window.sultan.laterList().then((l) => { watchLater = l; refreshStartPage(); });
  window.sultan.videosList().then((l) => { privateVideos = l; });
  duressSet = init.duressSet;
  recoverySet = !!init.recoverySet;

  START_PAGE = computeStartPage();
  if (mode === 'real') blackStartPageOnce();

  if (mode === 'decoy') {
    // Plain-browser look: no Sultan branding, no settings
    document.querySelector('#crest span').textContent = 'B';
    crestEl.title = 'Browser';
    crestEl.setAttribute('aria-label', T('Browser'));
    for (const id of ['btn-snapshot', 'btn-settings', 'btn-quick', 'btn-logins', 'btn-control', 'btn-videos']) { const b = document.getElementById(id); if (b) b.hidden = true; }
    document.querySelector('.sidebar .sep').hidden = true;
    document.body.classList.add('plain');
    SultanTheme.apply(SultanTheme.PLAIN);
    document.title = 'Browser';
    // ... and no text, tooltip or label names Sultan, in any language
    const plainName = (s) => s.replace(/SULTAN/g, 'BROWSER').replace(/^Sultan/, 'Browser').replace(/Sultan/g, /^en/.test(SULTAN_LANG) ? 'the browser' : 'Browser');
    const say = window.T;
    window.T = Object.assign((s) => plainName(say(s)), say);
    sultanTranslateDom(Object.assign(plainName, { size: 1 }), document.body);
  }

  onSettings();
  if (Array.isArray(init.history)) history.push(...init.history.slice(0, 2000));
  workspaces = Array.isArray(init.workspaces) ? init.workspaces.filter((w) => w && Number.isInteger(w.id) && w.id > 0).slice(0, 8) : [];
  drawWorkspaces();
  myWallpaperThumb = typeof init.wallpaper === 'string' ? init.wallpaper : '';
  panelSites = Array.isArray(init.panels) ? init.panels.filter((p) => p && /^https?:\/\//.test(p.url)).slice(0, 8) : [];
  drawPanelButtons();
  restoreTabStrip(init, workspaces, newTab, activate);

  interfaceReady = true;
  if (mode === 'real') { playEntrance(crestEl.querySelector('.logo'), 'unlocked'); SultanGlow.sweep(); }
  // A fresh window must never disclose an unlock through sound.

  // Someone typed wrong passwords while you were away: say so once
  if (init.intrusion && init.intrusion.count) {
    const when = new Date(init.intrusion.last);
    const day = when.toDateString() === new Date().toDateString() ? 'today' : when.toLocaleDateString([], { day: 'numeric', month: 'short' });
    const bar = document.getElementById('nagbar');
    bar.querySelector('#nagbar-text').textContent = init.intrusion.count + (init.intrusion.count === 1 ? ' wrong password was' : ' wrong passwords were') +
      ' typed on the lock screen while you were away (last ' + day + ' at ' + when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ').';
    bar.classList.add('alert');
    bar.querySelector('#nagbar-go').hidden = true;
    bar.querySelector('#nagbar-never').hidden = true;
    bar.querySelector('#nagbar-later').textContent = 'OK';
    bar.hidden = false;
  }
  // The saved data couldn't be opened (damaged file): say so; Sultan leaves the files alone
  if (init.vaultProblem || init.vaultOlder) {
    const bar = document.getElementById('nagbar');
    bar.querySelector('#nagbar-text').textContent = init.vaultOlder ? T('Sultan opened an earlier copy of your data, because the newest one was damaged. Your latest changes may be missing.') : 'Your saved favorites and logins couldn\u2019t be opened (the file is damaged). Sultan left it untouched and won\u2019t save over it. Lock and unlock again; if this stays, nothing new is saved until it\u2019s sorted.';
    bar.classList.add('alert');
    bar.querySelector('#nagbar-go').hidden = true;
    bar.querySelector('#nagbar-never').hidden = true;
    bar.querySelector('#nagbar-later').textContent = 'OK';
    bar.hidden = false;
  }
  // A new version was downloaded in the background: offer to restart into it
  const showUpdate = (version) => {
    if (mode !== 'real' || !version) return;
    const bar = document.getElementById('updatebar');
    bar.querySelector('#updatebar-text').textContent = 'Sultan ' + version + ' is ready. Restart to use it (or it installs next time you close Sultan). You\u2019ll unlock with your usual password.';
    bar.hidden = false;
  };
  window.sultan.onUpdateReady(showUpdate);
  window.sultan.updateState().then(showUpdate).catch(() => {});
  document.getElementById('updatebar-later').addEventListener('click', () => { document.getElementById('updatebar').hidden = true; });
  document.getElementById('updatebar-go').addEventListener('click', () => { window.sultan.installUpdate(); });
  // Gentle reminder until a recovery key exists (the only way back in after a forgotten password)
  const nag = document.getElementById('nagbar');
  if (mode === 'real' && !recoverySet && !settings.recoveryNagOff && !(init.intrusion && init.intrusion.count)) nag.hidden = false;
  document.getElementById('nagbar-later').addEventListener('click', () => { nag.hidden = true; });
  document.getElementById('nagbar-never').addEventListener('click', () => { nag.hidden = true; saveSetting({ recoveryNagOff: true }); });
  document.getElementById('nagbar-go').addEventListener('click', () => {
    nag.hidden = true;
    closePanel(); closeQuick();
    openModal('Settings', renderSettings);
    const title = [...document.querySelectorAll('#modal-body .section-title')].find((e) => e.textContent === 'Recovery key' || e.textContent === T('Recovery key'));
    revealSetting(title);
  });

  // The welcome guide, once (the decoy never shows it)
  if (mode === 'real' && !settings.tourDone && !init.skipTour) setTimeout(() => { if (!document.body.classList.contains('boss')) openTour(); }, 700);
  // "What's new" once after a big update (like GX's): new users get the welcome guide instead
  if (mode === 'real' && init.version && settings.seenVersion !== init.version) {
    const major = (v) => String(v || '0').split('.')[0];
    const show = settings.tourDone && !init.skipTour && major(settings.seenVersion || '1.0.0') !== major(init.version) && WHATS_NEW[major(init.version)];
    saveSetting({ seenVersion: init.version });
    if (show) setTimeout(() => { if (!document.body.classList.contains('boss')) openWhatsNew(init.version); }, 900);
  }

  // Links you clicked in other programs while Sultan was closed or locked
  for (const url of await window.sultan.linksWaiting() || []) newTab(url);

  // Tell Sultan which tabs are open, so they can be reopened next time (only used with the switch on)
  if (mode === 'real') {
    let lastReport = '';
    reportOpenTabs = () => {
      const list = tabs.map((t) => ({ url: knownTabUrl(t), title: t.title, active: t.id === activeId, pinned: !!t.pinned, group: t.group || undefined, ws: t.ws || 0, tabMuted: !!t.tabMuted }));
      const sig = JSON.stringify(list);
      if (sig !== lastReport) { lastReport = sig; window.sultan.reportTabs(list); }
    };
    setInterval(reportOpenTabs, 1000);
  }
})();
