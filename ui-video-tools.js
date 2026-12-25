/* ====================== video tools ====================== */

// Picks the playing video, or the biggest one on the page
// The video on the page: the one playing, else the biggest. Also finds videos inside players built as
// web components (shadow roots), which plain page searches miss.
const FIND_VIDEO = `(() => {
  let vs = [...document.querySelectorAll('video')];
  if (!vs.length) {
    const walk = (root, depth) => {
      for (const e of root.querySelectorAll('*')) {
        if (!e.shadowRoot) continue;
        vs.push(...e.shadowRoot.querySelectorAll('video'));
        if (depth < 4) walk(e.shadowRoot, depth + 1);
      }
    };
    try { walk(document, 0); } catch { /* closed roots stay closed */ }
  }
  if (!vs.length) return null;
  const score = (v) => (v.paused ? 0 : 1e9) + v.clientWidth * v.clientHeight;
  return vs.sort((a, b) => score(b) - score(a))[0];
})()`;
// How good a candidate this frame's video is (so Sultan can pick the right frame on pages with embedded players)
const VIDEO_SCORE = `(() => { const v = ${'${FIND_VIDEO}'}; if (!v) return -1; return (v.paused ? 0 : 1e9) + (v.readyState > 0 ? 1e6 : 0) + v.clientWidth * v.clientHeight; })()`;

// Video tools run where the video really is: on the page itself, or inside an embedded player from another
// site (most video sites embed their player that way). Sultan asks every frame and uses the best one.
async function runInVideoFrame(code, opts) {
  const t = current();
  if (!t || t.sleeping) return null;
  const score = VIDEO_SCORE.replace('${FIND_VIDEO}', FIND_VIDEO);
  try { return await window.sultan.videoRun(t.view.getWebContentsId(), score, code, opts); } catch { return null; }
}
async function runInPage(code) {
  const r = await runInVideoFrame(code);
  if (r && r.found) { if (r.result) toast(r.result); return; }
  toast('No video found');
}

// Theater mode: the site's whole player (with its own buttons) fills the window. Works for a plain
// <video>, for custom players built around one, and for players embedded from another site in a frame.
const THEATER_JS = () => `(() => {
  const off = () => {
    document.getElementById('__sultan_theater')?.remove();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== window.__sultanSheet);
    document.querySelectorAll('.__sultan_t, .__sultan_ta').forEach((e) => e.classList.remove('__sultan_t', '__sultan_ta'));
    document.querySelectorAll('video.__sultan_tv').forEach((v) => { v.classList.remove('__sultan_tv'); if ('__sc0' in v) v.controls = v.__sc0; });
    (window.__sultanTS || []).forEach((n) => { n.classList.remove('__sultan_ts'); if (n.__sultanOldStyle == null) n.removeAttribute('style'); else n.setAttribute('style', n.__sultanOldStyle); });
    window.__sultanTS = [];
    if (window.__sultanTheaterEsc) { removeEventListener('keydown', window.__sultanTheaterEsc, true); window.__sultanTheaterEsc = null; }
    window.__sultanTheaterOff?.(); window.__sultanTheaterOff = null; // tells Sultan, see theaterEnds
    return 'Theater mode off';
  };
  if (document.getElementById('__sultan_theater')) return off();

  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 40 && getComputedStyle(e).visibility !== 'hidden'; };
  const area = (e) => { const r = e.getBoundingClientRect(); return r.width * r.height; };
  const v = ${FIND_VIDEO};
  let box = null;
  if (v && shown(v)) {
    // Climb to the player around the video: same width, at most a control bar taller, no article text
    const vr = v.getBoundingClientRect();
    box = v;
    for (let up = v.parentElement, i = 0; up && i < 8 && up !== document.body && up !== document.documentElement; up = up.parentElement, i++) {
      const r = up.getBoundingClientRect();
      if (r.width > vr.width * 1.15 + 24 || r.height > vr.height * 1.35 + 90) break;
      if (r.width < vr.width * 0.9 || r.height < vr.height * 0.9) break;
      box = up;
    }
  } else {
    // The video is inside a frame from another site: use the biggest player-shaped frame on the page
    const frames = [...document.querySelectorAll('iframe')].filter((f) => {
      if (!shown(f)) return false;
      const r = f.getBoundingClientRect();
      const ratio = r.width / r.height;
      return r.width >= 320 && ratio > 1.1 && ratio < 2.6;
    }).sort((a, b) => area(b) - area(a));
    box = frames[0] || (v || null);
  }
  if (!box) return 'No video found';
  // A player built as a web component: the outermost component fills the window, and the boxes inside it
  // (which page styles can't reach) are stretched directly
  if (v && v.getRootNode() !== document) {
    let host = v;
    while (host.getRootNode() !== document && host.getRootNode().host) host = host.getRootNode().host;
    box = host;
    for (let n = v; n && n !== host; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) {
      if (n.nodeType !== 1) continue;
      n.__sultanOldStyle = n.getAttribute('style');
      n.classList.add('__sultan_ts');
      (window.__sultanTS = window.__sultanTS || []).push(n);
      for (const [k, val] of [['width', '100%'], ['height', '100%'], ['max-width', 'none'], ['max-height', 'none']]) n.style.setProperty(k, val, 'important');
      if (n === v) n.style.setProperty('object-fit', 'contain', 'important');
    }
  }

  const st = document.createElement('style');
  st.id = '__sultan_theater';
  // as an adopted sheet: strict pages refuse a <style> of ours; the empty tag only marks that theater mode is on
  window.__sultanSheet = new CSSStyleSheet();
  window.__sultanSheet.replaceSync(
    '.__sultan_t{position:fixed!important;inset:0!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;transform:none!important;border:0!important;border-radius:0!important;z-index:2147483646!important;background:#000!important}' +
    '.__sultan_t video,.__sultan_tv{width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:contain!important;background:#000!important}' +
    // Ancestors that would trap or hide a full-window element (transforms, filters, stacking) are neutralised
    '.__sultan_ta{transform:none!important;filter:none!important;contain:none!important;perspective:none!important;will-change:auto!important;backdrop-filter:none!important;z-index:2147483646!important;clip-path:none!important;mask:none!important}' +
    'html,body{overflow:hidden!important}');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, window.__sultanSheet];
  document.documentElement.appendChild(st);
  box.classList.add('__sultan_t');
  for (let up = box.parentElement; up && up !== document.documentElement; up = up.parentElement) up.classList.add('__sultan_ta');
  if (v && box === v) { v.__sc0 = v.controls; v.controls = true; v.classList.add('__sultan_tv'); }
  else if (v && box.contains(v)) v.classList.add('__sultan_tv');
  window.__sultanTheaterEsc = (e) => { if (e.key === 'Escape' && document.getElementById('__sultan_theater') && !document.fullscreenElement) { e.stopPropagation(); off(); } };
  addEventListener('keydown', window.__sultanTheaterEsc, true);
  return 'Theater mode on (Esc or Alt+T to leave)';
})()`;
// the theater button lights up while the tab in front is in theater mode
function setTheaterChrome(t, on) {
  if (t) t.theater = !!on;
  const cur = current();
  document.getElementById('btn-theater').classList.toggle('active', !!(cur && cur.theater));
}
const THEATER_END = `new Promise((done) => { if (document.getElementById('__sultan_theater')) window.__sultanTheaterOff = () => done('ended'); else done(''); })`;
function leaveTheater(t) {
  setTheaterChrome(t, false);
  const off = `if (document.getElementById('__sultan_theater')) { ${THEATER_JS()} }`;
  t.view.executeJavaScript(off).catch(() => {});
  window.sultan.videoAllFrames(t.view.getWebContentsId(), off).catch(() => {});
}
async function toggleTheater() {
  const t = current();
  if (!t || t.sleeping) return;
  if (t.theater) { leaveTheater(t); toast('Theater mode off'); return; }
  // the page makes the player (or the frame it sits in) fill the view; inside an embedded player's frame,
  // its own video fills that frame too
  let msg = null;
  try { msg = await t.view.executeJavaScript(THEATER_JS(), true); } catch { msg = null; }
  const inner = await runInVideoFrame(THEATER_JS(), { skipMain: true });
  if (inner && inner.found && inner.frame !== 'main' && msg === 'No video found') msg = inner.result;
  const on = /Theater mode on/.test(String(msg));
  setTheaterChrome(t, on);
  toast(msg || 'No video found');
  if (!on) return;
  // Esc ends it inside the page or inside the embedded player: then the other half ends too and the button goes out
  const ended = () => { if (t.theater) leaveTheater(t); };
  t.view.executeJavaScript(THEATER_END).then((r) => r && ended(), () => {});
  if (inner?.found && inner.frame !== 'main') runInVideoFrame(THEATER_END, { skipMain: true }).then((r) => r?.result && ended());
}

const fmtTime = `const fmt = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s; };`;

const skip = (seconds) => runInPage(`(() => {
  const v = ${FIND_VIDEO};
  if (!v) return 'No video found';
  ${fmtTime}
  const end = Number.isFinite(v.duration) ? v.duration - 0.25 : v.currentTime + ${Math.abs(seconds)};
  v.currentTime = Math.min(end, Math.max(0, v.currentTime + (${seconds})));
  return '${seconds > 0 ? 'Forward' : 'Back'} ${Math.abs(seconds)} s  \u00b7  ' + fmt(v.currentTime);
})()`);

const playPause = () => runInPage(`(() => {
  const v = ${FIND_VIDEO};
  if (!v) return 'No video found';
  if (v.paused) { v.play().catch(() => {}); return 'Playing'; }
  v.pause();
  return 'Paused';
})()`);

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

document.getElementById('btn-theater').addEventListener('click', toggleTheater);


