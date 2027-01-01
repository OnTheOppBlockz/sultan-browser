function prettyKey(k) { return String(k || '').replace(/CommandOrControl|Control/g, 'Ctrl'); }
function refreshKeyHints() {
  document.getElementById('btn-lock').title = 'Lock now (' + prettyKey(settings.panicKey || 'CommandOrControl+Shift+X') + ' from anywhere)';
}

let lastLook = '';
function refreshOpenStartPages() {
  if (mode !== 'real') return;
  const look = JSON.stringify(startAppearance());
  if (lastLook === look) return;
  lastLook = look;
  const localStart = new URL('start.html', location.href).href, localError = new URL('error.html', location.href).href;
  for (const { view } of tabs) {
    // Limit live previews to the app's own start and error pages. No titles or addresses in this event.
    const at = safeUrl(view).split(/[?#]/)[0];
    if (at !== localStart && at !== localError) continue;
    try {
      view.executeJavaScript(`if (location.href.split(/[?#]/)[0] === ${JSON.stringify(at)}) {
        dispatchEvent(new CustomEvent('sultan-appearance', { detail: ${look} }));
      }`).catch(() => {});
    } catch { /* navigating away */ }
  }
}

function onSettings() {
  applyTabPosition();
  applyShellScale();
  document.documentElement.dataset.shellTheme = mode === 'real' ? shellLook() : 'dark';
  SultanTheme.appearance(mode === 'real' ? settings : { animations: settings.animations });
  reportLook();
  refreshOpenStartPages();
  applySidebarSetup();
  toolbarEditor.apply(mode === 'real' ? settings.toolbarButtons : undefined);
  updateTranslateBtn();
  refreshStartPage();
  updateStartLists({ provider: engine().name });
  refreshKeyHints();
  urlEl.placeholder = 'Search ' + engine().name + ' or enter address';
  if (!quickEl.hidden) drawQuick();
  updateShield();
  applyAudio();
  for (const t of tabs) if (t.view) injectCap(t.view);
}

