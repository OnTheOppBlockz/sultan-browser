// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

// Video tools run where the video really is: on the page itself, or inside an embedded player from another
// site (most video sites embed their player that way). Sultan asks every frame and uses the best one.
async function runInVideoFrame(code, opts) {
  const t = current();
  if (!t || t.sleeping) return null;
  const score = VIDEO_SCORE.replace('${FIND_VIDEO}', FIND_VIDEO);
  // Exit the existing floating player even when another frame is playing.
  const rank = opts?.pip ? 'document.pictureInPictureElement ? Number.MAX_SAFE_INTEGER : ' + score : score;
  try { return await window.sultan.videoRun(t.view.getWebContentsId(), rank, code, opts); } catch { return null; }
}

async function runInPage(code) {
  const r = await runInVideoFrame(code);
  if (r && r.found) { if (r.result) toast(r.result); return; }
  toast('No video found');
}

async function changeSpeed(delta) {
  const request = ++speedRequest;
  const tab = current();
  const view = tab?.view;
  if (!view || bossOn || tab.sleeping) return;
  const response = await runInVideoFrame(`(() => {
    const v = ${FIND_VIDEO};
    if (!v) return null;
    v.playbackRate = Math.min(4, Math.max(0.25, +(v.playbackRate + (${delta < 0 ? -0.25 : 0.25})).toFixed(2)));
    return v.playbackRate;
  })()`);
  if (request !== speedRequest || bossOn || current() !== tab || tab.view !== view || tab.sleeping) return;
  const rate = Number(response?.result);
  if (!response?.found || !Number.isFinite(rate) || rate <= 0) return toast('No video found');
  const label = new Intl.NumberFormat(SULTAN_LANG, { maximumFractionDigits: 2 }).format(rate);
  toast(T('Speed ') + '\u2066' + label + '×\u2069 · ' + T('Slower (Alt+[)') + ' · ' + T('Faster (Alt+])'));
}

// the theater button lights up while the tab in front is in theater mode
function setTheaterChrome(t, on) {
  if (t) t.theater = !!on;
  const cur = current();
  document.getElementById('btn-theater').classList.toggle('active', !!(cur && cur.theater));
}

async function toggleTheater() {
  const t = current();
  if (!t || t.sleeping) return;
  // the page makes the player (or the frame it sits in) fill the view; inside an embedded player's frame,
  // its own video fills that frame too
  let msg = null;
  try { msg = await t.view.executeJavaScript(THEATER_JS(), true); } catch { msg = null; }
  const inner = await runInVideoFrame(THEATER_JS(), { skipMain: true });
  if (inner && inner.found && inner.frame !== 'main' && msg === 'No video found') msg = inner.result;
  setTheaterChrome(t, /Theater mode on/.test(String(msg)));
  toast(msg || 'No video found');
}

// Puts your remembered speed/volume for this site on each new video (volume never above the cap)
async function applyVideoPref(view) {
  if (settings.rememberVideo === false) return;
  const url = safeUrl(view);
  if (!/^https?:/.test(url)) return;
  let host;
  try { host = new URL(url).hostname; } catch { return; }
  const revision = zoomChanges.get(view);
  const pref = await window.sultan.videoPrefGet(host);
  if (!pref || safeUrl(view) !== url || settings.rememberVideo === false) return;
  if (mode === 'real' && revision === zoomChanges.get(view) &&
      Number.isFinite(pref.zoom) && pref.zoom >= 0.5 && pref.zoom <= 3) {
    try {
      if (Math.abs(view.getZoomFactor() - pref.zoom) > 0.001) view.setZoomFactor(pref.zoom);
      if (siteContext?.view === view) siteContext.updateZoom?.(pref.zoom);
    } catch { /* guest gone */ }
  }
  if (!pref.rate && pref.volume == null) return;
  const code = `(() => {
    window.__sultanPref = ${JSON.stringify({ rate: pref.rate, volume: pref.volume })};
    if (window.__sultanPrefOn) return;
    window.__sultanPrefOn = true;
    const put = (m) => {
      const p = window.__sultanPref || {};
      document.documentElement.dataset.sultanApplied = Date.now();
      if (p.rate) m.playbackRate = p.rate;
      if (p.volume != null) m.volume = Math.min(p.volume, (window[Symbol.for('\u200b')] || { cap: 1 }).cap);
    };
    document.addEventListener('loadedmetadata', (e) => { if (e.target.tagName === 'VIDEO') put(e.target); }, true);
    document.querySelectorAll('video').forEach((m) => { if (m.readyState >= 1) put(m); });
  })()`;
  try { view.executeJavaScript(code).catch(() => {}); } catch { /* not ready */ }
  // embedded players (frames from another site) get it too, also the ones that load a little later
  let id = -1;
  try { id = view.getWebContentsId(); } catch { return; }
  for (const wait of [0, 2500, 7000]) setTimeout(() => { window.sultan.videoAllFrames(id, code).catch(() => {}); }, wait);
}

function rememberVideoPref(view, pref) {
  if (settings.rememberVideo === false || !pref) return;
  let host;
  try { host = new URL(safeUrl(view)).hostname; } catch { return; }
  window.sultan.videoPrefSet(host, pref);
  // keep the page's copy current, so the next video on this page starts the same way
  try { view.executeJavaScript(`window.__sultanPref = Object.assign(window.__sultanPref || {}, ${JSON.stringify(pref)})`).catch(() => {}); } catch { /* gone */ }
}
