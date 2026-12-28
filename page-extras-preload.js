'use strict';
// Two small things in every page, in Sultan's isolated world: a pinch zooms, and Google's sites don't push Chrome.
const { ipcRenderer } = require('electron');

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
