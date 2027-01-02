'use strict';
// Small things in every page, in Sultan's isolated world: a pinch zooms, Google's sites don't push Chrome, and videos keep
// their speed, their volume and (private ones) the place where you stopped.
const { contextBridge, ipcRenderer } = require('electron');

/* ---------- two fingers on a touchpad ---------- */
// A pinch arrives as small wheel movements with Ctrl (a mouse wheel moves in big steps and is handled by the engine).
// Pages that use it themselves, like maps, keep it.
let pinched = 0;
window.addEventListener('wheel', (e) => {
  if (!e.isTrusted || !e.ctrlKey || e.defaultPrevented || e.deltaMode !== 0 || Math.abs(e.deltaY) >= 50) return;
  pinched += e.deltaY;
  if (Math.abs(pinched) < 25) return;
  ipcRenderer.sendToHost('pinch', pinched < 0 ? 1 : -1);
  pinched = 0;
}, { passive: true });

/* ---------- no "use Chrome instead" prompts from Google inside Sultan ---------- */
// Google's own sites push their browser with pop-overs ("Entscheide dich für Chrome", "Try Chrome").
// They are recognised by their download link or buttons and simply hidden; nothing is clicked or sent.
(function sultanNoBrowserPitch() {
  if (!/(^|\.)(google\.[a-z.]{2,6}|youtube\.com|gmail\.com)$/i.test(location.hostname)) return;
  if (/^\/(intl\/[^/]+\/)?chrome(\/|$)/i.test(location.pathname)) return; // Google's own Chrome page, if you go there yourself
  const DOWNLOAD = /\/chrome(\/|\?|$)|chrome\/(download|browser)|dl\.google\.com\/chrome|google\.com\/intl\/[^/]+\/chrome/i;
  const PITCH = /(chrome (herunterladen|installieren|testen|nutzen|verwenden)|download chrome|get chrome|try chrome|install chrome|use chrome|switch to chrome|f[üu]r chrome|chrome[^.]{0,40}browser von google|browser von google|google['\u2019]s browser|chrome nicht nutzen)/i;
  const DISMISS = /(chrome nicht nutzen|nicht jetzt|nein,? danke|no,? thanks|not now|maybe later|sp[äa]ter|don['\u2019]t switch)/i;
  // the pop-over around an element: a dialog, or the first box laid over the page
  const boxOf = (start) => {
    let box = start.closest('[role="dialog"],[role="alertdialog"],[aria-modal="true"]');
    if (!box) {
      for (let n = start, i = 0; n && n !== document.body && i < 10; n = n.parentElement, i++) {
        const cs = getComputedStyle(n);
        if (cs.position === 'fixed' || cs.position === 'absolute' || cs.position === 'sticky') { box = n; break; }
      }
    }
    if (!box) {
      // a card in the page itself: the biggest box around it that holds little more than the pitch
      for (let n = start.parentElement, i = 0; n && n !== document.body && i < 12; n = n.parentElement, i++) {
        if ((n.textContent || '').length > 700) break;
        box = n;
      }
    }
    if (!box || box === document.body || box === document.documentElement) return null;
    const r = box.getBoundingClientRect();
    if (r.width * r.height > innerWidth * innerHeight * 0.85) return null; // never the whole page
    return box;
  };
  // hidden only when that very box is about Chrome
  const hideIfPitch = (start) => {
    const box = boxOf(start);
    if (!box || box.dataset.sultanHidden) return;
    const text = box.textContent || '';
    if (!/chrome/i.test(text) || !(PITCH.test(text) || [...box.querySelectorAll('a[href]')].some((a) => DOWNLOAD.test(a.href)))) return;
    box.dataset.sultanHidden = '1';
    box.style.setProperty('display', 'none', 'important');
  };
  const scan = () => {
    try {
      for (const a of document.querySelectorAll('a[href]')) if (DOWNLOAD.test(a.href)) hideIfPitch(a);
      for (const b of document.querySelectorAll('button, [role="button"]')) {
        const t = (b.textContent || '').trim();
        if (t.length <= 60 && (DISMISS.test(t) || PITCH.test(t))) hideIfPitch(b);
      }
    } catch { /* page busy */ }
  };
  let timer = null;
  const soon = () => { if (!timer) timer = setTimeout(() => { timer = null; scan(); }, 150); };
  const start = () => { scan(); new MutationObserver(soon).observe(document.documentElement, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();

/* ---------- play, pause and skip on the keyboard or headphones (main.js, mediaKeys) ---------- */
(function sultanMediaKeys() {
  let toPage = null;
  ipcRenderer.on('media-key', (_e, action) => { if (toPage) try { toPage(action); } catch { /* the page is changing */ } });
  const patch = (connect) => {
    const handlers = new Map(); // what a music site offers for skipping
    const S = window.MediaSession && MediaSession.prototype;
    if (S) S.setActionHandler = new Proxy(S.setActionHandler, { apply(fn, self, args) { const r = Reflect.apply(fn, self, args); if (args[1]) handlers.set(args[0], args[1]); else handlers.delete(args[0]); return r; } });
    let paused = [];
    connect((action) => {
      if (action === 'nexttrack' || action === 'previoustrack') { const h = handlers.get(action); if (h) h({ action }); return; }
      const all = [], find = (root) => { all.push(...root.querySelectorAll('video, audio')); for (const e of root.querySelectorAll('*')) if (e.shadowRoot) find(e.shadowRoot); }; // also in players built as page components
      find(document);
      const playing = all.filter((m) => !m.paused && !m.ended && !(m.muted && m.loop));
      // Players without an element on the page only know their own handlers
      if (!all.length) { const s = navigator.mediaSession && navigator.mediaSession.playbackState, h = handlers.get(s === 'playing' ? 'pause' : 'play'); if (h && s !== 'none') h({ action: s === 'playing' ? 'pause' : 'play' }); return; }
      if (playing.length) { paused = playing; for (const m of playing) m.pause(); }
      else if (action === 'playpause') { for (const m of paused.length ? paused : all.filter((m) => m.currentTime > 0).slice(0, 1)) m.play().catch(() => {}); }
    });
  };
  try { contextBridge.executeInMainWorld({ func: patch, args: [(fn) => { toPage = fn; }] }); } catch { /* no keys here */ }
})();

/* ---------- remember speed and volume per site ---------- */
// Media events don't bubble, so listen in the capture phase. Changes made by the site while a video
// is starting up, or by Sultan applying your saved values, are ignored: only your own changes count.
if (window.top === window) {
  const quiet = new WeakMap(); // video -> time until which changes are ignored
  const hush = (e) => quiet.set(e.target, Date.now() + 1500);
  for (const type of ['loadstart', 'loadedmetadata', 'play', 'emptied']) document.addEventListener(type, hush, true);
  let last = '';
  const report = (e) => {
    const m = e.target;
    if (!(m instanceof HTMLMediaElement) || m.tagName !== 'VIDEO') return;
    if (Date.now() < (quiet.get(m) || 0)) return;
    const applied = Number(document.documentElement.dataset.sultanApplied || 0);
    if (Date.now() - applied < 1500) return;
    if (m.readyState < 2 || m.duration < 20) return; // previews and ad snippets don't count
    const pref = e.type === 'ratechange' ? { rate: m.playbackRate } : (m.muted || m.volume === 0 ? null : { volume: m.volume });
    if (!pref) return;
    const sig = JSON.stringify(pref);
    if (sig === last) return;
    last = sig;
    ipcRenderer.sendToHost('video-pref', pref);
  };
  document.addEventListener('ratechange', report, true);
  document.addEventListener('volumechange', report, true);
}

/* ---------- private videos: remember where you stopped ---------- */
if (window.top === window && location.protocol === 'sultan-video:') {
  let lastSent = 0;
  const send = (v, force) => {
    if (!v || !Number.isFinite(v.duration) || v.duration < 30) return;
    if (!force && Date.now() - lastSent < 5000) return;
    lastSent = Date.now();
    // Near the end counts as watched: start from the beginning next time
    const t = v.currentTime > v.duration - 15 ? 0 : v.currentTime;
    ipcRenderer.sendToHost('private-pos', { id: location.pathname.split('/')[1], t: Math.floor(t) });
  };
  document.addEventListener('timeupdate', (e) => { if (e.target.tagName === 'VIDEO') send(e.target, false); }, true);
  document.addEventListener('pause', (e) => { if (e.target.tagName === 'VIDEO') send(e.target, true); }, true);
  document.addEventListener('ended', (e) => { if (e.target.tagName === 'VIDEO') send(e.target, true); }, true);
  window.addEventListener('pagehide', () => send(document.querySelector('video'), true));
}

/* ---------- Sultan's own pages (start page, error page) in your language ---------- */
if (location.protocol === 'file:') {
  try { contextBridge.exposeInMainWorld('sultanPage', { i18n: () => ipcRenderer.sendSync('sultan:i18n'), allowHttp: (u) => ipcRenderer.sendSync('sultan:allow-http', String(u)), cert: (u, allow) => ipcRenderer.sendSync('sultan:cert', String(u), !!allow) }); } catch { /* English */ }
}

/* ---------- Sultan's own start page: the "Add a site" tile asks the Sultan window to open its form ---------- */
if (location.protocol === 'file:' && /\/start\.html$/.test(location.pathname)) {
  addEventListener('message', e => {
    if (e.source !== window || !e.data) return;
    const { sultanStart: action, value } = e.data;
    if (['add-site', 'edit', 'remove', 'order', 'reopen', 'background'].includes(action)) {
      ipcRenderer.sendToHost('start-action', action, value);
    }
    if (action === 'search' && typeof value === 'string' && value.trim()) {
      ipcRenderer.sendToHost('start-action', action, value);
    }
  });
  ipcRenderer.on('start-list', (_, detail) => {
    window.dispatchEvent(new CustomEvent('sultan-start-list', { detail }));
    if (detail.dials && !detail.initial) showPictures();
  });
  // Speed-dial pictures (like Opera GX): Sultan hands them over from your encrypted vault
  const showPictures = async () => {
    let pics = [];
    try { pics = await ipcRenderer.invoke('start:pictures'); } catch { return; }
    if (!Array.isArray(pics) || !pics.length) return;
    for (const tile of document.querySelectorAll('a.tile')) {
      const p = pics.find((x) => x.url === tile.href);
      const card = tile.querySelector('.card');
      if (!p || !card || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.pic)) continue;
      card.style.backgroundImage = 'url("' + p.pic + '")';
      tile.classList.add('pic');
    }
  };
  const showWallpaper = async () => {
    if (!document.body || !document.body.classList.contains('my-wallpaper')) return;
    let pic = '';
    try { pic = await ipcRenderer.invoke('start:wallpaper'); } catch { return; }
    const box = document.getElementById('mywp');
    if (!box || typeof pic !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(pic)) return;
    box.style.backgroundImage = 'url("' + pic + '")';
    box.classList.add('on');
  };
  const startExtras = () => { showPictures(); showWallpaper(); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', startExtras, { once: true }); else startExtras();
}

/* ---------- may this page sleep? (tab-sleep.js) ---------- */
// Not with text you typed that is still there, and not with a film you began and didn't finish
{
  const typed = new Set();
  window.addEventListener('input', (e) => { if (e.isTrusted) typed.add(e.composedPath()[0]); }, true);
  const written = (el) => el.isConnected && el.type !== 'search' && !el.closest('[role=search]') && !!String(el.value ?? el.textContent).trim();
  const begun = (v) => v.duration > 120 && v.duration < Infinity && v.currentTime > 15 && v.currentTime < v.duration - 30;
  ipcRenderer.on('busy?', (_e, id) => {
    for (const el of typed) if (!el.isConnected) typed.delete(el);
    let items = null, size = 0;
    try { for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i), v = sessionStorage.getItem(k); size += k.length + v.length; (items ||= {})[k] = v; } } catch { /* none on this page */ }
    if (size > 2000000) items = null;
    ipcRenderer.send('sultan:busy', id, [...typed].some(written) ? 'text' : size > 2000000 ? 'storage' : [...document.querySelectorAll('video')].some(begun) ? 'film' : '', items);
  });
}
