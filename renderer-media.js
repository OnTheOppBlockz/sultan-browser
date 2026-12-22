// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

function audioHost(t) {
  try {
    const url = new URL(t.sleeping ? t.sleepUrl : safeUrl(t.view));
    return /^https?:$/.test(url.protocol) ? url.hostname : '';
  } catch { return ''; }
}

function tabSilent(t) {
  const visible = t.id === activeId || (splitPair && splitPair.includes(activeId) && splitPair.includes(t.id));
  return !!(shouldMute() || !visible || t.tabMuted || (mutedSites.size && mutedSites.has(audioHost(t))));
}

function applyAudio() {
  const mute = shouldMute();
  if (!soundLevel()) SultanSounds.silence();
  for (const t of tabs) {
    if (!t.view) continue;
    const value = tabSilent(t);
    if (t.appliedMute === value) continue;
    try {
      t.view.setAudioMuted(value);
      t.appliedMute = value;
    } catch { /* retry when the guest is ready */ }
  }
  // sidebar sites (messengers) may make sound too, but follow mute, blur and the boss key like tabs
  try { for (const v of panelViews.values()) { try { v.setAudioMuted(mute); } catch { /* not ready yet */ } } } catch { /* not set up yet */ }
  muteBtn.classList.toggle('is-muted', muted);
  for (const t of tabs) updateTabAudio(t);
  updateSoundHint();
  muteBtn.title = (muted ? 'Sound off' : 'Sound on') + ' (Alt+M)';
}

async function countAudioOutputs() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput').length; } catch { return null; }
}

async function pauseAllMedia() {
  let paused = 0;
  for (const t of tabs) {
    if (t.sleeping) continue;
    try {
      paused += await t.view.executeJavaScript(`(() => { let n = 0; document.querySelectorAll('video, audio').forEach((m) => { if (!m.paused) { m.pause(); n++; } }); return n; })()`) || 0;
    } catch { /* page busy */ }
  }
  return paused;
}

function injectCap(view) {
  try { view.executeJavaScript(capScript(settings.volumeCap || 60)).catch(() => {}); } catch { /* not ready */ }
}

function toggleMute() { muted = !muted; applyAudio(); toast(muted ? 'Sound off' : 'Sound on'); }

function activePlaying() { const t = tabs.find((x) => x.id === activeId); return !!(t && t.playing && !t.sleeping); }

function updateSoundHint(justStarted) {
  const silent = muted && !bossOn && activePlaying();
  muteBtn.classList.toggle('attention', silent);
  if (!silent || muteBtn.classList.contains('toolbar-off')) { soundHint.hidden = true; return; }
  const title = current()?.title || '';
  const label = soundHint.querySelector('span');
  let track = label.querySelector('bdi');
  if (!track) {
    track = document.createElement('bdi');
    track.setAttribute('translate', 'no');
    label.append(track);
  }
  track.textContent = soundHint.title = title;
  if (justStarted && soundHintShown < 3 && !document.body.classList.contains('boss')) {
    soundHintShown++;
    const r = muteBtn.getBoundingClientRect();
    soundHint.style.left = Math.max(8, Math.round(r.left + r.width / 2 - 130)) + 'px';
    soundHint.style.top = Math.round(r.bottom + 8) + 'px';
    soundHint.hidden = false;
    clearTimeout(soundHintTimer);
    soundHintTimer = setTimeout(() => { soundHint.hidden = true; }, 9000);
  }
}
