/* ====================== video tools ====================== */

// Picks the playing video, or the biggest one on the page
// The video on the page: the one playing, else the biggest. Also finds videos inside players built as
// web components (shadow roots), which plain page searches miss.
// Use the same ranking inside a frame and across frames. Fullscreen wins;
// then prefer a visible, playing player rather than a tiny background clip.
const VIDEO_RANK = `(v) => {
  const full = v.getRootNode().fullscreenElement || document.fullscreenElement;
  let node = v, inFull = false;
  while (node) {
    if (node === full || full?.contains(node)) { inFull = true; break; }
    node = node.parentElement || node.getRootNode().host;
  }
  const r = v.getBoundingClientRect();
  const shown = r.width > 0 && r.height > 0 && getComputedStyle(v).visibility !== 'hidden';
  return (inFull ? 1e13 : 0) + (shown ? 1e11 : 0) +
    (v.paused || v.ended ? 0 : 1e9) + (v.readyState > 0 ? 1e6 : 0) +
    Math.min(999999, r.width * r.height);
}`;
const FIND_VIDEO = `(() => {
  const vs = [];
  const walk = (root, depth) => {
    vs.push(...root.querySelectorAll('video'));
    if (depth >= 4) return;
    for (const e of root.querySelectorAll('*')) {
      if (e.shadowRoot) walk(e.shadowRoot, depth + 1);
    }
  };
  try { walk(document, 0); } catch { /* closed roots stay closed */ }
  const score = ${VIDEO_RANK};
  return vs.reduce((best, v) => !best || score(v) > score(best) ? v : best, null);
})()`;
const VIDEO_SCORE = `(() => { const v = ${FIND_VIDEO}; return v ? (${VIDEO_RANK})(v) : -1; })()`;

// Video tools run where the video really is: on the page itself, or inside an embedded player from another
// site (most video sites embed their player that way). Sultan asks every frame and uses the best one.
async function runInVideoFrame(code, opts, t = current()) {
  if (!t || t.sleeping) return null;
  const score = VIDEO_SCORE;
  try { return await window.sultan.videoRun(t.view.getWebContentsId(), score, code, opts); } catch { return null; }
}
async function runInPage(code) {
  const r = await runInVideoFrame(code);
  if (r && r.found) { if (r.result) toast(r.result); return; }
  toast('No video found');
}

// Theater mode: the site's whole player (with its own buttons) fills the window. Works for a plain
// <video>, for custom players built around one, and for players embedded from another site in a frame.
const THEATER_JS = () => `(function theater() {
  const off = (notify = true) => {
    window.__sultanTheaterObserver?.disconnect(); window.__sultanTheaterObserver = null;
    document.getElementById('__sultan_theater')?.remove();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== window.__sultanSheet);
    // Keep references only while theater is active so removed players are restored too.
    const marked = new Set([...(window.__sultanTheaterNodes || []), ...document.querySelectorAll('.__sultan_t, .__sultan_ta, video.__sultan_tv')]);
    for (const n of marked) {
      n.classList.remove('__sultan_t', '__sultan_ta', '__sultan_tv');
      if ('__sc0' in n) { n.controls = n.__sc0; delete n.__sc0; }
    }
    window.__sultanTheaterNodes = [];
    window.__sultanSheet = null;
    (window.__sultanTS || []).forEach((n) => { n.classList.remove('__sultan_ts'); if (n.__sultanOldStyle == null) n.removeAttribute('style'); else n.setAttribute('style', n.__sultanOldStyle); });
    window.__sultanTS = [];
    if (window.__sultanTheaterEsc) { removeEventListener('keydown', window.__sultanTheaterEsc, true); window.__sultanTheaterEsc = null; }
    if (notify) { window.__sultanTheaterOff?.(); window.__sultanTheaterOff = null; } // retain the same waiter when replacing a player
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
  window.__sultanTheaterNodes = [box];
  for (let up = box.parentElement; up && up !== document.documentElement; up = up.parentElement) {
    up.classList.add('__sultan_ta'); window.__sultanTheaterNodes.push(up);
  }
  if (v && v !== box) window.__sultanTheaterNodes.push(v);
  if (v && box === v) { v.__sc0 = v.controls; v.controls = true; v.classList.add('__sultan_tv'); }
  else if (v && box.contains(v)) v.classList.add('__sultan_tv');
  window.__sultanTheaterEsc = (e) => { if (e.key === 'Escape' && document.getElementById('__sultan_theater') && !document.fullscreenElement) { e.stopPropagation(); off(); } };
  addEventListener('keydown', window.__sultanTheaterEsc, true);
  // Some sites replace the media node between episodes. Watch only during
  // theater; skip ordinary mutations while the original player is attached.
  if (v) {
    const observer = new MutationObserver(() => {
      if (window.__sultanTheaterObserver !== observer || (v.isConnected && box.isConnected)) return;
      const replacement = ${FIND_VIDEO};
      if (!replacement || !shown(replacement)) return;
      off(false);
      theater();
    });
    window.__sultanTheaterObserver = observer;
    observer.observe(document.documentElement, { childList: true, subtree: true });
    for (let root = v.getRootNode(); root !== document && root.host; root = root.host.getRootNode()) {
      observer.observe(root, { childList: true, subtree: true });
    }
  }
  return 'Theater mode on (Esc or Alt+T to leave)';
})()`;
// the theater button lights up while the tab in front is in theater mode
function setTheaterChrome(t, on) {
  if (t) t.theater = !!on;
  const cur = current();
  document.getElementById('btn-theater').classList.toggle('active', !!(cur && cur.theater));
}
const THEATER_END = `new Promise((done) => { if (document.getElementById('__sultan_theater')) window.__sultanTheaterOff = () => done('ended'); else done(''); })`;
// A toggle belongs to a particular guest document, not whichever tab is current when IPC returns.
const theaterRuns = new WeakMap();
function theaterRun(t) {
  const view = t.view;
  const run = { view, valid: true };
  const cancel = (e) => {
    run.valid = false;
    if (theaterRuns.get(t) === run) theaterRuns.delete(t);
    view.removeEventListener('did-navigate', cancel);
    view.removeEventListener('destroyed', cancel);
  };
  run.cancel = cancel;
  view.addEventListener('did-navigate', cancel);
  view.addEventListener('destroyed', cancel);
  theaterRuns.set(t, run);
  return run;
}
function currentTheaterRun(t, run) {
  return run.valid && theaterRuns.get(t) === run && t.view === run.view &&
    run.view.isConnected && !t.sleeping;
}
function leaveTheater(t) {
  const run = theaterRuns.get(t);
  if (run) run.cancel({ type: 'cancel' });
  setTheaterChrome(t, false);
  const off = `if (document.getElementById('__sultan_theater')) { ${THEATER_JS()} }`;
  try { t.view.executeJavaScript(off).catch(() => {}); } catch { /* guest gone */ }
  try { window.sultan.videoAllFrames(t.view.getWebContentsId(), off).catch(() => {}); } catch { /* guest gone */ }
}
async function toggleTheater() {
  const t = current();
  if (!t || t.sleeping) return;
  if (t.theater) { leaveTheater(t); toast('Theater mode off'); return; }
  if (theaterRuns.has(t)) return; // a second click while entering must not toggle the guest twice
  const run = theaterRun(t);
  let msg = null;
  try { msg = await run.view.executeJavaScript(THEATER_JS(), true); } catch { msg = null; }
  if (!currentTheaterRun(t, run)) { run.cancel({ type: 'cancel' }); return; }
  const inner = await runInVideoFrame(THEATER_JS(), { skipMain: true }, t);
  if (!currentTheaterRun(t, run)) { run.cancel({ type: 'cancel' }); return; }
  if (inner && inner.found && inner.frame !== 'main' && (msg === 'No video found' || !msg)) msg = inner.result;
  const on = /Theater mode on/.test(String(msg));
  setTheaterChrome(t, on);
  if (current() === t) toast(msg || 'No video found');
  if (!on) { run.cancel({ type: 'cancel' }); return; }
  const ended = () => { if (currentTheaterRun(t, run) && t.theater) leaveTheater(t); };
  try { run.view.executeJavaScript(THEATER_END).then((r) => r && ended(), () => {}); } catch { /* guest gone */ }
  // Watch the frame actually in theater, not a video that has since begun playing elsewhere.
  if (inner?.found && inner.frame !== 'main') {
    const score = "window.top !== window && document.getElementById('__sultan_theater') ? 1 : -1";
    try { window.sultan.videoRun(run.view.getWebContentsId(), score, THEATER_END, { skipMain: true }).then((r) => r?.result && ended(), () => {}); } catch { /* guest gone */ }
  }
}

const fmtTime = `const fmt = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s; };`;

const skip = (seconds) => runInPage(`(() => {
  const v = ${FIND_VIDEO};
  if (!v) return 'No video found';
  ${fmtTime}
  const ranges = v.seekable;
  if (!ranges.length) return '';
  const desired = v.currentTime + (${seconds});
  let target = null;
  for (let i = 0; i < ranges.length; ++i) {
    const start = ranges.start(i), end = ranges.end(i);
    const candidate = Math.max(start, Math.min(end, desired));
    if (target === null || Math.abs(candidate - desired) < Math.abs(target - desired)) target = candidate;
  }
  v.currentTime = target;
  return '${seconds > 0 ? 'Forward' : 'Back'} ${Math.abs(seconds)} s  \u00b7  ' + fmt(v.currentTime);
})()`);

const playPause = () => runInPage(`(async () => {
  const v = ${FIND_VIDEO};
  if (!v) return 'No video found';
  if (v.paused || v.ended) {
    // A refusal comes at once; a video that is still loading may take any time
    try { await Promise.race([v.play(), new Promise(r => setTimeout(r, 400))]); } catch { return ''; }
    return v.paused ? '' : 'Playing';
  }
  v.pause();
  return 'Paused';
})()`);

const videoPrefRuns = new WeakMap();
function beginVideoPreferenceRun(view) {
  videoPrefRuns.get(view)?.cancel();
  const run = { timers: [], url: safeUrl(view), patch: {} };
  run.cancel = () => {
    for (const timer of run.timers) clearTimeout(timer);
    view.removeEventListener('did-navigate', run.cancel);
    if (videoPrefRuns.get(view) === run) videoPrefRuns.delete(view);
  };
  view.addEventListener('did-navigate', run.cancel);
  videoPrefRuns.set(view, run);
  return run;
}
function hasVideoPreferenceRun(view, run) {
  return view.isConnected && videoPrefRuns.get(view) === run &&
    safeUrl(view) === run.url && settings.rememberVideo !== false;
}
// Puts your remembered speed/volume for this site on each new video (volume never above the cap)
async function applyVideoPref(view) {
  const run = beginVideoPreferenceRun(view);
  if (settings.rememberVideo === false) { run.cancel(); return; }
  const url = run.url;
  if (!/^https?:/.test(url)) { run.cancel(); return; }
  let host;
  try { host = new URL(url).hostname; } catch { run.cancel(); return; }
  const revision = zoomChanges.get(view);
  let pref;
  try { pref = await window.sultan.videoPrefGet(host); } catch { run.cancel(); return; }
  if (!hasVideoPreferenceRun(view, run)) { run.cancel(); return; }
  pref = { ...pref, ...run.patch };
  if (mode === 'real' && revision === zoomChanges.get(view) &&
      Number.isFinite(pref.zoom) && pref.zoom >= 0.5 && pref.zoom <= 3) {
    try {
      if (Math.abs(view.getZoomFactor() - pref.zoom) > 0.001) view.setZoomFactor(pref.zoom);
      if (siteContext?.view === view) siteContext.updateZoom?.(pref.zoom);
    } catch { /* guest gone */ }
  }
  if (!pref.rate && pref.volume == null) { run.cancel(); return; }
  const code = () => `(() => {
    window.__sultanPref = ${JSON.stringify({ rate: run.patch.rate ?? pref.rate, volume: run.patch.volume ?? pref.volume })};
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
  try { view.executeJavaScript(code()).catch(() => {}); } catch { /* not ready */ }
  // embedded players (frames from another site) get it too, also the ones that load a little later
  let id = -1;
  try { id = view.getWebContentsId(); } catch { run.cancel(); return; }
  for (const wait of [0, 2500, 7000]) run.timers.push(setTimeout(() => {
    if (!hasVideoPreferenceRun(view, run)) { run.cancel(); return; }
    window.sultan.videoAllFrames(id, code()).catch(() => {});
    if (wait === 7000) run.cancel();
  }, wait));
}
function rememberVideoPref(view, pref) {
  if (settings.rememberVideo === false || !pref) return;
  let host;
  try { host = new URL(safeUrl(view)).hostname; } catch { return; }
  window.sultan.videoPrefSet(host, pref);
  const run = videoPrefRuns.get(view);
  if (run) Object.assign(run.patch, pref);
  // keep the page's copy current, so the next video on this page starts the same way
  const code = `window.__sultanPref = Object.assign(window.__sultanPref || {}, ${JSON.stringify(pref)})`;
  try { view.executeJavaScript(code).catch(() => {}); } catch { /* gone */ }
  try { window.sultan.videoAllFrames(view.getWebContentsId(), code).catch(() => {}); } catch { /* gone */ }
}

document.getElementById('btn-theater').addEventListener('click', toggleTheater);
