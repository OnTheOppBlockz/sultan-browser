// Services for pages: spell check, printing, translation, reader mode, addresses and cards.
// main.js shares its state and helpers through ctx.
const { app, ipcMain, session, nativeImage, webContents, dialog, net } = require('electron');
const fs = require('fs');
const crypto = require('crypto');
const i18n = require('./i18n-core.js');

module.exports = (ctx) => {
/* ====================== spell check ====================== */

// Languages to check: Sultan's language plus English (when a dictionary exists for them)
function spellLanguages(ses) {
  let avail = [];
  try { avail = ses.availableSpellCheckerLanguages || []; } catch { /* none */ }
  const want = [];
  const add = (code) => {
    const base = code.split('-')[0].toLowerCase();
    const hit = avail.find((a) => a.toLowerCase() === code.toLowerCase()) || avail.find((a) => a.toLowerCase().split('-')[0] === base);
    if (hit && !want.includes(hit)) want.push(hit);
  };
  add(ctx.tLang);
  add('en-US');
  return want.slice(0, 3);
}
function applySpellcheck() {
  try {
    const ses = session.fromPartition(ctx.PARTITION);
    ses.setSpellCheckerEnabled(!!ctx.settings.spellcheck);
    if (ctx.settings.spellcheck && process.platform !== 'darwin') ses.setSpellCheckerLanguages(spellLanguages(ses));
  } catch { /* no dictionaries here */ }
}

/* ====================== printing ====================== */

const tabContents = (e, wcId) => {
  if (!ctx.fromUI(e)) return null;
  const wc = webContents.fromId(Number(wcId));
  return wc && !wc.isDestroyed() && wc.hostWebContents === ctx.mainWin.webContents ? wc : null;
};
// A page that is replaced never answers a script Sultan ran in it. Then this gives up instead of waiting for good.
function unlessPageLeaves(wc, answer) {
  let leave;
  const gone = new Promise((_, reject) => { leave = () => reject(new Error('page left')); });
  const events = ['did-navigate', 'render-process-gone', 'destroyed'];
  for (const name of events) wc.once(name, leave);
  return Promise.race([answer, gone]).finally(() => { for (const name of events) wc.removeListener(name, leave); });
}
require('./snapshot').install({
  ipcMain, dialog, nativeImage,
  window: () => ctx.mainWin,
  allowed: e => ctx.fromUI(e) && e.senderFrame === e.sender.mainFrame && ctx.mode === 'real' && !!ctx.vaultKey && !ctx.bossActive,
  tabContents,
});
ipcMain.handle('page:find-ranges', (e, id, options) => {
  if (!ctx.fromUI(e) || e.senderFrame !== e.sender.mainFrame || (ctx.bossActive && options?.query)) return null;
  const wc = tabContents(e, id);
  if (!wc || wc.getType() !== 'webview' || !/^https?:/.test(wc.getURL())) return null;
  return require('./find-page').searchGuest(wc, options);
});
ipcMain.handle('page:print', (e, wcId, request = {}) => {
  if (!ctx.fromUI(e) || e.senderFrame !== e.sender.mainFrame || ctx.bossActive ||
      !Number.isSafeInteger(wcId) || !request || typeof request !== 'object' || Array.isArray(request)) return false;
  const wc = tabContents(e, wcId);
  if (!wc || wc.getType() !== 'webview') return false;
  const options = require('./print-options').options(request);
  if (!options) return false;
  try { wc.print(options, (ok, why) => { if (!ok && why && why !== 'cancelled' && why !== 'Print job canceled') ctx.notify('Printing didn\u2019t work: ' + why); }); } catch { return false; }
  return true;
});

require('./page-export').install({
  session:() => ctx.exportSession,
  unfinished:ctx.unfinished,
  ipcMain, dialog, owner:() => ctx.mainWin, tabContents,
  allowed:e => ctx.fromUI(e) && e.senderFrame === e.sender.mainFrame &&
    ctx.mode === 'real' && !!ctx.vaultKey && !ctx.bossActive,
});

/* ====================== translating pages ====================== */

// Text from the page is sent to Google Translate only when you ask for a translation (button or menu)
const TRANSLATE_URL = process.env.SULTAN_TRANSLATE_URL || 'https://translate.googleapis.com/translate_a/single';
const GOOGLE_LANG = { 'en-GB': 'en', 'en-US': 'en', 'es-419': 'es', 'pt-BR': 'pt', 'pt-PT': 'pt-PT', fil: 'tl', he: 'iw', nb: 'no', 'zh-CN': 'zh-CN', 'zh-TW': 'zh-TW' };
const translateTarget = () => (ctx.settings.translateTo && i18n.CODES.includes(ctx.settings.translateTo) ? ctx.settings.translateTo : ctx.tLang);
const trCache = new Map(); // memory only, emptied when Sultan locks
async function gtxRequest(text, tl, signal) {
  const url = TRANSLATE_URL + '?client=gtx&sl=auto&tl=' + encodeURIComponent(tl) + '&dt=t&q=' + encodeURIComponent(text);
  const res = await net.fetch(url, { headers: { Accept: 'application/json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) });
  if (!res.ok) throw new Error('translate ' + res.status);
  const data = await res.json();
  const parts = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
  const translated = parts.map(p => Array.isArray(p) && typeof p[0] === 'string' ? p[0] : '').join('');
  if (!translated.trim()) throw new Error('empty translation');
  return { text: translated, from: typeof data[2] === 'string' ? data[2] : '' };
}

// Keep the boundary between two pieces of the same text node. Prefer a word
// break, but also handle scripts without spaces and never split a UTF-16 pair.
const TR_LENGTH = 1400;
function textPieces(text) {
  const pieces = [];
  for (let at = 0; at < text.length;) {
    let end = Math.min(at + TR_LENGTH, text.length);
    if (end < text.length) {
      const space = text.lastIndexOf(' ', end);
      if (space > at + TR_LENGTH / 2) end = space;
      else if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    const gap = text[end] === ' ' ? ' ' : '';
    pieces.push([text.slice(at, end), gap]);
    at = end + gap.length;
  }
  return pieces;
}

async function translateTexts(texts, to, signal, current) {
  const tl = GOOGLE_LANG[to] || to;
  const key = text => tl + '\u0000' + text;
  const rows = texts.map(textPieces), values = new Map(), chunks = [];
  let from = '', batch = [], length = 0;
  for (const row of rows) for (const [text] of row) {
    if (values.has(text)) continue;
    const hit = trCache.get(key(text));
    values.set(text, hit);
    if (hit !== undefined) continue;
    if (batch.length && (length + text.length > TR_LENGTH || batch.length >= 40)) {
      chunks.push(batch); batch = []; length = 0;
    }
    batch.push(text); length += text.length + 1;
  }
  if (batch.length) chunks.push(batch);
  const check = () => { if (signal.aborted || !current()) throw new Error('translation ended'); };
  const request = async text => {
    check();
    const r = await gtxRequest(text, tl, signal);
    check();
    from ||= r.from;
    return r.text;
  };
  let next = 0;
  async function worker() {
    while (next < chunks.length) {
      const group = chunks[next++];
      const answer = await request(group.join('\n'));
      if (group.length === 1) { values.set(group[0], answer); continue; }
      const lines = answer.split(/\r?\n/);
      if (lines.length === group.length && lines.every(l => l.trim())) {
        group.forEach((text, i) => values.set(text, lines[i]));
      } else {
        // Only a successful but misaligned response merits an individual retry.
        for (const text of group) values.set(text, await request(text));
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  check();
  for (const [text, value] of values) {
    if (trCache.size >= 8000 && !trCache.has(key(text))) trCache.delete(trCache.keys().next().value);
    trCache.set(key(text), value);
  }
  return { out: rows.map(row => row.map(([text, gap]) => values.get(text) + gap).join('')), from };
}
const guestFrom = (e) => {
  try { return e.sender.session === session.fromPartition(ctx.PARTITION) && e.sender.hostWebContents === (ctx.mainWin && ctx.mainWin.webContents); } catch { return false; }
};
ipcMain.handle('sultan:translate-text', async (e, req) => {
  if (!guestFrom(e) || !req || !Array.isArray(req.texts)) return { ok: false };
  if (req.texts.length > 300) return { ok: false };
  let remaining = 600000; // preserve the former aggregate limit without truncating nodes
  for (const text of req.texts) {
    if (typeof text !== 'string' || (remaining -= text.length) < 0) return { ok: false };
  }
  const texts = req.texts.map(t => t.replace(/\s+/g, ' ').trim());
  const to = i18n.CODES.includes(req.to) ? req.to : translateTarget();
  const token = ctx.unlocked, wc = e.sender, controller = new AbortController();
  const stop = () => controller.abort();
  const events = ['did-navigate', 'render-process-gone', 'destroyed'];
  for (const name of events) wc.once(name, stop);
  try {
    const current = () => ctx.unlocked === token && !wc.isDestroyed() && guestFrom(e);
    const r = await translateTexts(texts, to, controller.signal, current);
    return { ok: true, out: r.out, from: r.from };
  } catch { stop(); return { ok: false }; }
  finally { for (const name of events) wc.removeListener(name, stop); }
});
ipcMain.on('sultan:translate-target', (e) => { e.returnValue = guestFrom(e) ? translateTarget() : null; });
ipcMain.handle('translate:info', (e) => (ctx.fromUI(e) ? { to: translateTarget(), name: (i18n.LANGUAGES.find((l) => l[0] === translateTarget()) || [])[1] || translateTarget() } : null));

/* ====================== reader mode ====================== */

let readabilitySrc = null;
const reader = require('./reader');
let readerSequence = 0;
// Update only existing readers in owned guest tabs, in their original isolated world.
// No page-visible bridge, no polling and no new permission or IPC endpoint.
function updateReaderMotion() {
  const value = ctx.mode === 'real' && ctx.settings.animations === 'full' ? 'full' : 'off';
  const code = 'window.__sultanReader?.setMotion(' + JSON.stringify(value) + ')';
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed() || wc.getType() !== 'webview' || wc.hostWebContents !== ctx.mainWin?.webContents || !ctx.isWebUrl(wc.getURL())) continue;
    wc.executeJavaScriptInIsolatedWorld(1997, [{ code }]).catch(() => {});
  }
}
ipcMain.handle('reader:toggle', async (e, wcId) => {
  const wc = tabContents(e, wcId);
  if (!wc || !ctx.isWebUrl(wc.getURL())) return { none: true };
  if (readabilitySrc === null) {
    try { readabilitySrc = fs.readFileSync(require.resolve('@mozilla/readability/Readability.js'), 'utf8'); } catch { readabilitySrc = ''; }
  }
  if (!readabilitySrc) return { none: true };
  const id = ++readerSequence;
  const url = wc.getURL();
  const key = ctx.siteKey(new URL(url).hostname);
  const remember = () => ctx.mode === 'real' && ctx.settings.rememberVideo !== false && !!key;
  const saved = remember() ? ctx.videoPrefs[key]?.reader : null;
  const execute = code => wc.executeJavaScriptInIsolatedWorld(1997, [{ code }]);
  try {
    const result = await unlessPageLeaves(wc, execute(readabilitySrc + '\n;' + reader.script(id, url, ctx.tLang, ctx.T, saved || { theme: ctx.mode === 'real' ? ctx.shellLook.replace('trace ', '') : 'dark' }, ctx.mode === 'real' ? ctx.settings.animations : 'off')));
    if (result?.opened && remember()) {
      reader.follow(id, execute, prefs => {
        if (!remember() || wc.isDestroyed() || tabContents(e, wcId) !== wc ||
            ctx.siteKey(new URL(wc.getURL()).hostname) !== key) return false;
        ctx.storeSitePreferences(key, { ...ctx.videoPrefs[key], reader: prefs });
        return true;
      }).catch(() => { /* the document or tab is gone */ });
    }
    return result || { none: true };
  } catch { return { none: !wc.isDestroyed() && wc.getURL() === url }; } // no message about a page you already left
});

/* ====================== autofill: addresses and cards ====================== */

const AF_ADDRESS = ['name', 'org', 'street', 'zip', 'city', 'state', 'country', 'email', 'phone'];
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
function luhn(num) {
  let sum = 0;
  for (let i = 0; i < num.length; i++) {
    let d = Number(num[num.length - 1 - i]);
    if (i % 2) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return num.length >= 12 && sum % 10 === 0;
}
const cardBrand = (n) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : /^6/.test(n) ? 'Discover' : /^35/.test(n) ? 'JCB' : 'Card');
function cleanAutofill(kind, rec) {
  if (!rec || typeof rec !== 'object') return null;
  const id = typeof rec.id === 'string' && /^[a-z0-9]{6,24}$/.test(rec.id) ? rec.id : crypto.randomBytes(6).toString('hex');
  if (kind === 'address') {
    const out = { id };
    for (const k of AF_ADDRESS) out[k] = clip(rec[k], k === 'street' ? 300 : 120);
    if (!out.name && !out.street && !out.email && !out.phone) return null;
    return out;
  }
  if (kind === 'card') {
    const number = String(rec.number || '').replace(/[\s-]/g, '');
    if (!/^\d{12,19}$/.test(number) || !luhn(number)) return null;
    const m = Number(rec.expMonth), y = Number(rec.expYear);
    return { id, name: clip(rec.name, 120), number, expMonth: m >= 1 && m <= 12 ? m : 0, expYear: y >= 2000 && y <= 2100 ? y : y >= 0 && y < 100 ? 2000 + y : 0 };
  }
  return null;
}
const autofillView = () => ({
  addresses: ctx.autofillData.addresses,
  cards: ctx.autofillData.cards.map((c) => ({ id: c.id, name: c.name, brand: cardBrand(c.number), last4: c.number.slice(-4), expMonth: c.expMonth, expYear: c.expYear })),
});
ipcMain.handle('autofill:list', (e) => (ctx.fromUI(e) && ctx.mode === 'real' && ctx.vaultKey ? autofillView() : { addresses: [], cards: [] }));
ipcMain.handle('autofill:save', (e, kind, rec) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return { ok: false };
  const old = kind === 'card' && rec && rec.id ? ctx.autofillData.cards.find((c) => c.id === rec.id) : null;
  // editing a card without retyping the number keeps the number
  if (old && !rec.number) rec = { ...rec, number: old.number };
  const clean = cleanAutofill(kind, rec);
  if (!clean) return { ok: false, error: kind === 'card' ? 'That card number doesn\u2019t look right.' : 'Fill in at least a name, street, email or phone.' };
  const list = kind === 'card' ? ctx.autofillData.cards : ctx.autofillData.addresses;
  const dupe = kind === 'card' ? list.findIndex((c) => c.id === clean.id || c.number === clean.number) : list.findIndex((a) => a.id === clean.id);
  if (dupe >= 0) { clean.id = list[dupe].id; list[dupe] = clean; } else list.unshift(clean);
  if (list.length > 30) list.length = 30;
  ctx.saveVault();
  return { ok: true, ...autofillView() };
});
ipcMain.handle('autofill:remove', (e, kind, id) => {
  if (!ctx.fromUI(e) || ctx.mode !== 'real' || !ctx.vaultKey) return autofillView();
  if (kind === 'card') ctx.autofillData.cards = ctx.autofillData.cards.filter((c) => c.id !== id);
  else ctx.autofillData.addresses = ctx.autofillData.addresses.filter((a) => a.id !== id);
  ctx.saveVault();
  return autofillView();
});
// Seen by Sultan itself, not told by the page: when you last clicked or typed in a tab. A page whose process was taken over
// can say what it likes, but it can't make this happen.
const touched = new WeakMap();
app.on('web-contents-created', (_e, wc) => { if (wc.getType() === 'webview') wc.on('input-event', (_ev, input) => { if (/^(mouseDown|rawKeyDown|keyDown|touchStart|gestureTap)$/.test(input.type)) touched.set(wc, Date.now()); }); });
const justTouched = (wc) => Date.now() - (touched.get(wc) || 0) < 10000;
// The page script asks for the choices to show under a form field (only Sultan's own script, in the top frame of a secure page)
const autofillAllowed = (e) => {
  if (!guestFrom(e) || ctx.mode !== 'real' || !ctx.vaultKey || !ctx.settings.autofill) return false;
  if (e.senderFrame && e.senderFrame !== e.sender.mainFrame) return false;
  try { const u = new URL(e.sender.getURL()); return u.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(u.hostname) || u.hostname.endsWith('.localhost'); } catch { return false; }
};
ipcMain.handle('sultan:autofill-list', (e, kind) => {
  if (!autofillAllowed(e)) return [];
  if (kind === 'card') return ctx.autofillData.cards.map((c) => ({ id: c.id, label: cardBrand(c.number) + ' \u2022\u2022\u2022\u2022 ' + c.number.slice(-4), sub: [c.name, c.expMonth ? String(c.expMonth).padStart(2, '0') + '/' + String(c.expYear).slice(-2) : ''].filter(Boolean).join(' \u00b7 ') }));
  return ctx.autofillData.addresses.map((a) => ({ id: a.id, label: a.name || a.email || a.street, sub: [a.street, [a.zip, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') }));
});
ipcMain.handle('sultan:autofill-get', (e, kind, id) => {
  if (!autofillAllowed(e) || !justTouched(e.sender)) return null; // one choice for each click or key press
  touched.delete(e.sender);
  const rec = (kind === 'card' ? ctx.autofillData.cards : ctx.autofillData.addresses).find((x) => x.id === id);
  return rec ? { ...rec } : null;
});
ipcMain.on('sultan:autofill-labels', (e) => {
  e.returnValue = guestFrom(e) ? { manage: ctx.T('Manage addresses and cards\u2026'), saved: ctx.T('Saved in Sultan') } : null;
});

return { applySpellcheck, unlessPageLeaves, translateTarget, trCache, updateReaderMotion, AF_ADDRESS, cleanAutofill };
};
