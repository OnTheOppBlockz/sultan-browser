'use strict';
// Small things in every page, in Sultan's isolated world: a pinch zooms, Google's sites don't push Chrome, and videos keep
// their speed, their volume and (private ones) the place where you stopped.
const { contextBridge, ipcRenderer } = require('electron');

/* ---------- staying signed in on sites that keep it in their own storage (e.g. Discord) ---------- */
// Sultan's sessions live in memory, so a site's localStorage would be gone after every lock. With
// "Stay signed in" on, it's handed to Sultan's encrypted vault now and then, and given back here at the
// next visit, before the site's own code runs. Top-level secure pages only.
if (location.protocol === 'https:' && window.top === window) {
  // Many sites sign you in with Google's Firebase, which keeps that in a small database of its own. Its records travel with the rest.
  const FIREBASE = 'sultan:firebase', DB = 'firebaseLocalStorageDb', STORE = 'firebaseLocalStorage';
  let firebase = '';
  const readFirebase = async () => {
    if (document.visibilityState !== 'visible' || !(await indexedDB.databases()).some((d) => d.name === DB && d.version === 1)) return;
    const db = await new Promise((yes, no) => { const q = indexedDB.open(DB, 1); q.onsuccess = () => yes(q.result); q.onerror = no; q.onupgradeneeded = () => q.transaction.abort(); });
    try {
      const all = await new Promise((yes, no) => { const q = db.transaction(STORE).objectStore(STORE).getAll(); q.onsuccess = () => yes(q.result); q.onerror = no; });
      firebase = all.length ? JSON.stringify(all) : '';
      if (firebase.length > 500000) firebase = '';
    } finally { db.close(); }
  };
  try {
    const { [FIREBASE]: records, ...items } = ipcRenderer.sendSync('sultan:storage-get') || {};
    if (localStorage.length === 0) for (const [k, v] of Object.entries(items)) { try { localStorage.setItem(k, v); } catch { break; } }
    if (records) {
      // asked for before the site's own code runs, so the site waits until the records are in; an existing database is left alone
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => { const store = q.result.createObjectStore(STORE, { keyPath: 'fbase_key' }); for (const x of JSON.parse(records)) store.put(x); };
      q.onsuccess = () => q.result.close();
      firebase = records;
    }
  } catch { /* storage blocked on this page */ }
  let last = '';
  const keep = () => {
    try {
      const out = {};
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out[k] = localStorage.getItem(k); }
      if (firebase) out[FIREBASE] = firebase;
      const sig = JSON.stringify(out);
      if (sig === last) return;
      last = sig;
      ipcRenderer.send('sultan:storage-keep', out);
    } catch { /* storage blocked */ }
  };
  const look = () => readFirebase().catch(() => {}).then(keep);
  addEventListener('load', () => setTimeout(look, 3000));
  addEventListener('pagehide', keep);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keep(); });
  setInterval(look, 20000);
}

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
