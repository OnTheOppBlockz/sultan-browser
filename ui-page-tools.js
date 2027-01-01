/* ---------- printing, reader mode ---------- */
async function savePage() {
  const t = current();
  if (bossOn || mode !== 'real' || !t?.view || t.sleeping || !/^https?:/.test(safeUrl(t.view))) return;
  try {
    const result = await window.sultan.exportPage(t.view.getWebContentsId(), 'html', {});
    if (result !== null && !bossOn && mode === 'real') toast(result ? T('Saved: ') + 'HTML' : 'Could not save');
  } catch { if (!bossOn && mode === 'real') toast('Not available.'); }
}
function printPage() {
  const t = current();
  if (bossOn || !t?.view || t.sleeping || !modalEl.hidden || document.querySelector('dialog[open]')) return;
  const view = t.view;
  let id;
  try { id = view.getWebContentsId(); } catch { return; }
  const url = safeUrl(view);
  const initialMode = mode;
  const feedbackAllowed = () => !bossOn && mode === initialMode && t.view === view && view.isConnected;
  const pages = el('input', { className:'field', id:'print-pages', dir:'ltr',
    placeholder:T('All'), autocomplete:'off' });
  const margin = el('select', { className:'field', id:'print-margin' });
  for (const value of SultanPrint.margins) {
    margin.append(el('option', { value, textContent:value === 'default' ? T('Default') : value + ' px' }));
  }
  const row = (label, control) => el('label', { className:'row' },
    el('span', { className:'label', textContent:T(label) }), control);
  const example = el('div', { className:'hint', id:'print-example', dir:'ltr', textContent:'1, 3-5, 8' });
  // Keep the live region mounted before input starts so a screen reader can
  // announce the transition to an invalid range. Reuse translated UI keys.
  const error = el('div', { className:'hint', id:'print-error', textContent:'' });
  error.setAttribute('role', 'status');
  error.setAttribute('aria-atomic', 'true');
  pages.setAttribute('aria-label', T('Pages'));
  pages.setAttribute('aria-describedby', example.id + ' ' + error.id);
  pages.setAttribute('aria-invalid', 'false');
  const submit = el('button', { type:'submit', id:'print-submit', className:'btn', textContent:T('Print…') });
  const cancel = el('button', { type:'button', id:'print-cancel', className:'btn ghost', textContent:T('Cancel') });
  cancel.onclick = closeModal;
  const actions = el('div', { className:'row print-actions' }, submit);
  const pdf = el('button', { type:'button', id:'save-pdf', className:'btn', textContent:T('Save') + ' PDF' });
  const html = el('button', { type:'button', id:'save-html', className:'btn ghost', textContent:T('Save') + ' HTML' });
  if (mode === 'real' && /^https?:\/\//i.test(url)) actions.append(pdf, html);
  actions.append(cancel);
  const form = el('form', { id:'print-form' }, row('Pages',pages), example, error, row('Margins',margin), actions);
  const request = () => ({ pages:pages.value, margin:margin.value });
  pages.oninput = () => {
    const invalid = !SultanPrint.options(request());
    pages.setAttribute('aria-invalid', String(invalid));
    submit.disabled = pdf.disabled = invalid;
    const message = invalid ? T('Pages') + ': ' + T('Try again') : '';
    if (error.textContent !== message) error.textContent = message;
  };
  form.onsubmit = event => { event.preventDefault(); send('print'); };
  pdf.onclick = () => send('pdf');
  html.onclick = () => send('html');
  async function send(format) {
    const settings = format === 'html' ? {} : request();
    if (!form.isConnected || !SultanPrint.options(settings)) return;
    closeModal();
    try {
      if (bossOn || current() !== t || t.view !== view || t.sleeping || url !== safeUrl(view) ||
          id !== view.getWebContentsId()) return;
      if (format === 'print') {
        if (!await window.sultan.print(id, settings) && feedbackAllowed()) toast(T('Printing didn’t work: ') + T('Try again'));
        return;
      }
      const result = await window.sultan.exportPage(id, format, settings);
      if (result !== null && feedbackAllowed() && mode === 'real') {
        toast(result ? T('Saved: ') + format.toUpperCase() : 'Could not save');
      }
    } catch { if (feedbackAllowed()) toast(format === 'print' ? T('Printing didn’t work: ') + T('Try again') : T('Could not save')); }
  }
  openModal(T('Print…'), body => {
    body.append(form);
    const navigate = e => { if (e.isMainFrame) closeModal(); };
    view.addEventListener('did-start-navigation', navigate);
    view.addEventListener('did-navigate-in-page', navigate);
    modalCleanup = () => {
      view.removeEventListener('did-start-navigation', navigate);
      view.removeEventListener('did-navigate-in-page', navigate);
    };
  });
  pages.focus();
}
async function toggleReader() {
  const t = current(), view = t?.view;
  if (bossOn) return;
  if (!t || !view || t.sleeping || !/^https?:/.test(safeUrl(view))) { toast('Reader mode works on articles on websites'); return; }
  let id = 0;
  try { id = view.getWebContentsId(); } catch { return; }
  const url = safeUrl(view), wasMode = mode;
  let left = false;
  const depart = e => { if (e.isMainFrame !== false) left = true; };
  view.addEventListener('did-start-navigation', depart);
  view.addEventListener('render-process-gone', depart);
  const stillHere = () => !left && !bossOn && mode === wasMode && current() === t &&
    t.view === view && !t.sleeping && view.isConnected && safeUrl(view) === url && guestId(t) === id;
  try {
    const r = await window.sultan.readerToggle(id);
    if (r?.none && stillHere()) toast('No article found on this page for reader mode');
  } catch { if (stillHere()) toast('Not available.'); }
  finally {
    view.removeEventListener('did-start-navigation', depart);
    view.removeEventListener('render-process-gone', depart);
  }
}

/* ---------- translating pages (like Chrome's translate button) ---------- */
const trBtn = document.getElementById('btn-translate');
const langBase = (l) => String(l || '').toLowerCase().split(/[-_]/)[0];
let trTarget = { to: 'en-US', name: 'English' };
// Remember picker choices for this window only. No page text leaves on language detection.
const sessionTargets = new Map();
let targetRead = 0;
async function refreshTranslateTarget() {
  const read = ++targetRead;
  try {
    const next = await window.sultan.translateInfo();
    if (read !== targetRead) return;
    if (next && next.to !== trTarget.to) sessionTargets.clear();
    if (next) trTarget = next;
  } catch { /* keep */ }
  if (read === targetRead) updateTranslateBtn();
}
function updateTranslateBtn() {
  if (!trBtn) return;
  const t = current();
  const web = t && !t.sleeping && /^https?:/.test(safeUrl(t.view));
  const foreign = web && t.pageLang && langBase(t.pageLang) !== langBase(trTarget.to) && !/^(und|zxx|mul)$/i.test(t.pageLang);
  trBtn.hidden = !(web && (t.translated || (settings.translateOffer !== false && foreign)));
  trBtn.classList.toggle('on', !!(t && t.translated === 'done'));
  trBtn.classList.toggle('busy', !!(t && t.translated === 'working'));
  trBtn.title = t && t.translated === 'done' ? T('Show original') : T('Translate this page into') + ' ' + trTarget.name;
}
function toggleTranslate(choose = false) {
  const t = current();
  if (bossOn || !t || t.sleeping || !/^https?:/.test(safeUrl(t.view))) { toast('Only web pages can be translated'); return; }
  if (t.translated) { t.view.send('sultan:translate-restore'); t.translated = ''; updateTranslateBtn(); return; }
  const view = t.view;
  const url = safeUrl(view);
  const source = langBase(t.pageLang);
  const remember = /^[a-z]{2,3}$/.test(source) && !['und','zxx','mul'].includes(source);
  const { LANGUAGES, CODES } = window.SultanI18n;
  function start(to) {
    if (bossOn || current() !== t || t.view !== view || t.sleeping || t.translated ||
        safeUrl(view) !== url || !CODES.includes(to)) return;
    t.translated = 'working';
    updateTranslateBtn();
    view.send('sultan:translate', { to });
  }
  // The address bar and the native "Translate to [language]" command keep their default.
  if (!choose) return start(trTarget.to);
  const target = sessionTargets.get(source) || trTarget.to;
  const pick = el('select', { id: 'page-translate-target', className: 'notranslate', dir: 'auto',
    ariaLabel: T('Translate this page into') });
  for (const [code, name] of LANGUAGES) {
    pick.append(el('option', { value: code, textContent: name, lang: code, selected: code === target }));
  }
  openModal(T('Translate page'), body => {
    const cancel = el('button', { type: 'button', className: 'btn ghost', textContent: T('Cancel') });
    const submit = el('button', { type: 'submit', className: 'btn' }, T('Translate this page'),
      ' · ', el('bdi', { className: 'notranslate', textContent: 'Google Translate' }));
    const form = el('form', {},
      el('div', { className: 'row' }, el('label', { htmlFor: pick.id, textContent: T('Translate this page into') }), pick),
      el('div', { className: 'row end' }, cancel, submit));
    cancel.onclick = closeModal;
    form.onsubmit = event => {
      event.preventDefault();
      if (!form.isConnected || !CODES.includes(pick.value)) return;
      const to = pick.value;
      closeModal();
      if (current() !== t || t.view !== view || safeUrl(view) !== url) return;
      if (remember) sessionTargets.set(source, to);
      start(to);
    };
    // Never carry confirmation across a reload, even at the same address.
    const dismiss = () => { if (form.isConnected) closeModal(); };
    view.addEventListener('did-start-navigation', dismiss);
    modalCleanup = () => view.removeEventListener('did-start-navigation', dismiss);
    body.append(form);
  });
  pick.focus();
}
function onTranslateMessage(view, channel, arg) {
  const t = tabs.find((x) => x.view === view);
  if (!t) return;
  if (channel === 'page-lang') t.pageLang = typeof arg === 'string' ? arg : '';
  else if (arg && arg.state === 'done' && t.translated === 'working') t.translated = 'done';
  else if (arg && arg.state === 'failed' && t.translated === 'working') { t.translated = ''; if (t === current()) toast('Translation didn\u2019t work. Check the internet connection and try again.'); }
  else if (arg && arg.state === 'off') t.translated = '';
  if (t === current()) updateTranslateBtn();
}
if (trBtn) trBtn.addEventListener('click', (e) => { e.preventDefault(); toggleTranslate(); });
refreshTranslateTarget();

/* ---------- language (Sultan's own texts) ---------- */
function renderLanguageRows(body) {
  body.append(el('div', { className: 'section-title', textContent: 'Language' }));
  const pick = el('select', { className: 'notranslate', ariaLabel: T('Sultan’s language') });
  const target = el('select', { className: 'notranslate', ariaLabel: T('Translate pages into') });
  const note = el('div', { className: 'hint', textContent: 'Menus, settings and Sultan\u2019s pages. Chrome\u2019s own parts (the PDF viewer, printing, spelling) switch after a restart.' });
  const restart = el('button', { className: 'btn small', textContent: 'Restart now', hidden: true });
  restart.addEventListener('click', () => window.sultan.restart());
  window.sultan.languages().then((info) => {
    if (!info) return;
    const sysName = (info.languages.find((l) => l[0] === info.system) || [])[1] || info.system;
    pick.append(el('option', { value: 'auto', textContent: 'Windows language (' + sysName + ')', selected: (settings.language || 'auto') === 'auto' }));
    target.append(el('option', { value: '', textContent: 'Same as Sultan', selected: !settings.translateTo }));
    for (const [code, name] of info.languages) {
      pick.append(el('option', { value: code, textContent: name, selected: settings.language === code }));
      target.append(el('option', { value: code, textContent: name, selected: settings.translateTo === code }));
    }
    // the two "automatic" choices are Sultan's own words, so they get translated
    pick.options[0].classList.remove('notranslate'); target.options[0].classList.remove('notranslate');
    pick.options[0].textContent = T('Windows language') + ' (' + sysName + ')';
    target.options[0].textContent = T('Same as Sultan');
  });
  pick.addEventListener('change', async () => {
    await saveSetting({ language: pick.value });
    note.textContent = T('Restart Sultan to see everything in the new language.');
    restart.hidden = false;
    refreshTranslateTarget();
  });
  target.addEventListener('change', async () => { await saveSetting({ translateTo: target.value }); refreshTranslateTarget(); });
  body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Sultan\u2019s language', note), pick, restart));
  body.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Translate pages into', el('div', { className: 'hint', textContent: 'The language the translate button turns pages into.' })), target));
}

/* ---------- addresses and cards (autofill) ---------- */
function openAddressesAndCards() {
  if (mode !== 'real') return;
  closePanel(); closeQuick();
  openModal('Settings', renderSettings);
  setTimeout(() => { const s = document.getElementById('af-section'); revealSetting(s); }, 50);
}
/* ---------- site permissions: camera, microphone, location, notifications ---------- */
const PERM_NAMES = { camera: 'camera', microphone: 'microphone', geolocation: 'your location', notifications: 'notifications', 'clipboard-read': 'your clipboard', midi: 'MIDI devices' };
const permQueue = []; // { id, wcId, host, kinds }
const permbar = document.getElementById('permbar');
// A page can make you double-click, or press Enter again and again, just where a question is about to appear. A yes counts only
// once you have had a moment to see what it says yes to.
const tooSoon = (shown) => performance.now() - shown < 600;
let permShown = 0;
const permAllow = document.getElementById('permbar-allow');
// Greyed out for as long as a click on it would not count
function permReady() {
  const left = 600 - (performance.now() - permShown);
  permAllow.disabled = left > 0;
  if (left > 0) setTimeout(permReady, left + 1);
}
function permText(req) {
  if (req.file) return [el('b', { className: 'notranslate', textContent: req.host }), ' ' + T('wants to change the file') + ' ', el('b', { className: 'notranslate', textContent: req.file })];
  const list = req.kinds.map((k) => T(PERM_NAMES[k] || k));
  const what = list.length > 1 ? list.slice(0, -1).join(', ') + ' ' + T('and') + ' ' + list[list.length - 1] : list[0];
  return [el('b', { className: 'notranslate', textContent: req.host }), ' ' + T('wants to use') + ' ' + what];
}
function showPermbar() {
  const t = current();
  const req = t && permQueue.find((r) => { try { return r.wcId === t.view.getWebContentsId(); } catch { return false; } });
  if (!req) { permbar.hidden = true; permbar.dataset.id = ''; return; }
  if (permbar.hidden || permbar.dataset.id !== String(req.id)) { permShown = performance.now(); permReady(); }
  permbar.dataset.id = String(req.id);
  document.getElementById('permbar-text').replaceChildren(...permText(req));
  permbar.hidden = false;
}
function answerPerm(allow) {
  if (allow && tooSoon(permShown)) return;
  const id = Number(permbar.dataset.id);
  const i = permQueue.findIndex((r) => r.id === id);
  if (i < 0) return;
  permQueue.splice(i, 1);
  window.sultan.permAnswer(id, allow, true);
  showPermbar();
}
permAllow.addEventListener('click', () => answerPerm(true));
document.getElementById('permbar-block').addEventListener('click', () => answerPerm(false));
/* ---------- questions from pages (page-asks.js) ---------- */
const askQueue = [];
let asking = false;
const askButton = (className, text, onclick, extra = {}) => { const b = el('button', { className, textContent: text, ...extra }); b.addEventListener('click', onclick); return b; };
const ASKS = {
  leave: (q, answer) => ['Leave this page?', [el('div', { className: 'hint', textContent: 'What you typed here may be lost.' }),
    el('div', { className: 'ask-buttons' }, askButton('btn stay-page', 'Stay', () => answer(null)), askButton('btn ghost leave-page', 'Leave', () => answer(true)))]],
  // alert, confirm and prompt of the page you are looking at
  talk: (q, answer) => {
    const field = q.type === 'prompt' ? el('input', { className: 'field', id: 'talk-field', value: q.value, autocomplete: 'off', translate: false, dir: 'auto', ariaLabel: q.text.trim().slice(0, 200) || q.site || T('Site information') }) : null;
    const quiet = el('input', { type: 'checkbox', id: 'talk-quiet' });
    const give = (yes) => answer({ yes, quiet: quiet.checked, value: yes && field ? field.value : null });
    const detail = el('div', { className: 'talk-text', id: 'page-ask-detail', translate: false, dir: 'auto', textContent: q.text });
    detail.tabIndex = 0;
    detail.setAttribute('role', 'region');
    detail.setAttribute('aria-label', T('Site information'));
    const form = el('form', {}, detail, field || '',
      q.again ? el('label', { className: 'talk-quiet' }, quiet, el('span', { textContent: 'No more messages from this page' })) : '',
      el('div', { className: 'ask-buttons page-dialog-actions' }, el('button', { className: 'btn', id: 'talk-ok', textContent: 'OK' }), q.type === 'alert' ? '' : askButton('btn ghost', 'Cancel', () => give(false), { type: 'button', id: 'talk-cancel' })));
    form.addEventListener('submit', (e) => { e.preventDefault(); give(true); });
    // Leave a long message at its start and let keyboard users scroll it
    // before moving to the prompt or actions. Never focus a dismissed dialog.
    setTimeout(() => {
      if (!form.isConnected) return;
      if (detail.scrollHeight > detail.clientHeight) detail.focus();
      else (field || form.querySelector(q.type === 'confirm' ? '#talk-cancel' : '#talk-ok'))?.focus();
    }, 0);
    return [q.site || T('Site information'), [form]];
  },
  again: (q, answer) => ['Send the form again?', [el('div', { className: 'hint', id: 'page-ask-detail', textContent: 'This page is the answer to a form. Reloading sends it again, which can repeat an order or a payment.' }),
    el('div', { className: 'ask-buttons page-dialog-actions' }, askButton('btn', 'Cancel', () => answer(null)), askButton('btn ghost send-again', 'Send again', () => answer(true)))]],
  close: (q, answer) => ['A download is still running', [el('div', { className: 'hint', id: 'page-ask-detail', textContent: 'If you close Sultan now, it stops.' }),
    el('div', { className: 'ask-buttons page-dialog-actions' }, askButton('btn', 'Cancel', () => answer(null)), askButton('btn ghost close-anyway', 'Close Sultan', () => answer(true)))]],
  program: (q, answer) => ['Keep this program?', [el('div', { className: 'page-ask-source', id: 'page-ask-source', dir: 'auto', translate: false, textContent: q.name + (q.site ? ' \u2190 ' + q.site : '') }), el('div', { className: 'hint', id: 'page-ask-detail', textContent: 'Programs can change your PC. Only keep it if you trust this site.' }),
    el('div', { className: 'ask-buttons page-dialog-actions' }, askButton('btn keep-program', 'Keep', () => answer(true)), askButton('btn ghost', 'Cancel', () => answer(null)))]],
  app: (q, answer) => ['Open another app?', [el('div', { translate: false, textContent: q.site + ' \u2192 ' + q.name }), el('div', { className: 'hint', textContent: 'This site wants to open an app on your PC.' }),
    el('div', { className: 'ask-buttons' }, askButton('btn open-app', 'Open', () => answer(true)), askButton('btn ghost', 'Cancel', () => answer(null)))]],
  login: (q, answer) => {
    const user = el('input', { className: 'field', id: 'auth-user', placeholder: T('Username'), ariaLabel: T('Username'), autocomplete: 'off', spellcheck: false }), pass = el('input', { className: 'field', id: 'auth-pass', type: 'password', placeholder: T('Password'), ariaLabel: T('Password'), autocomplete: 'off' });
    const form = el('form', { className: 'add-login' }, user, pass, el('div', { className: 'ask-buttons' }, el('button', { className: 'btn', id: 'auth-ok', textContent: 'Sign in' }), askButton('btn ghost', 'Cancel', () => answer(null), { type: 'button' })));
    form.addEventListener('submit', (e) => { e.preventDefault(); answer({ user: user.value, password: pass.value }); });
    setTimeout(() => { if (form.isConnected) user.focus(); }, 0);
    return ['Sign in', [el('div', { translate: false, textContent: q.host }), ...(q.plain ? [el('div', { className: 'hint', textContent: 'This connection isn\u2019t encrypted, so others on the network could read the password.' })] : []), form]];
  },
  share: (q, answer) => ['Share your screen', [el('div', { translate: false, textContent: q.site }), el('div', { className: 'hint', textContent: 'Choose what this site can see. Sultan itself stays black in the picture while \u201cBlock screenshots and screen sharing\u201d is on.' }),
    el('div', { className: 'share-grid' }, ...q.sources.map((s) => { const b = askButton('btn ghost share-source', '', () => answer(s.id)); b.append(s.picture ? el('img', { src: s.picture, alt: '' }) : '', el('span', { translate: false, textContent: s.name })); return b; })),
    ...(q.sources.length ? [] : [el('div', { textContent: 'Nothing on this PC can be shared right now.' })])]],
  passkey: (q, answer) => ['Choose an account', [el('div', { className: 'hint', translate: false, textContent: q.site }), ...q.accounts.map((a) => askButton('btn ghost passkey-choice', a.name, () => answer(a.id), { translate: false }))]],
};
let askTimer = null, activeAsk = null;
// The page that asks: a tab or a site in the sidebar
function viewOf(wcId) {
  const tab = tabs.find((t) => !t.sleeping && guestId(t) === wcId);
  return tab ? tab.view : [...panelViews.values()].find((view) => guestId({ view }) === wcId);
}
function nextAsk() {
  if (asking || !askQueue.length) return;
  // A question can outlive a closed guest while waiting behind another.
  for (let i = askQueue.length - 1; i >= 0; i--) {
    const q = askQueue[i];
    if (q.wcId && !viewOf(q.wcId))
      window.sultan.askAnswer(askQueue.splice(i, 1)[0].id, null);
  }
  if (!askQueue.length) { clearTimeout(askTimer); return; }
  // What a page says waits until you look at that page, and until your own open window is closed
  const now = current() && !current().sleeping ? guestId(current()) : 0;
  const at = askQueue.findIndex((q) => q.kind !== 'talk' || (q.wcId === now && modalEl.hidden && !bossOn));
  clearTimeout(askTimer);
  if (at < 0) { askTimer = setTimeout(nextAsk, 400); return; }
  const [q] = askQueue.splice(at, 1);
  if (!Object.hasOwn(ASKS, q.kind)) { window.sultan.askAnswer(q.id, null); setTimeout(nextAsk, 0); return; }
  asking = true;
  const token = activeAsk = {}, wasMode = mode;
  const view = q.wcId ? viewOf(q.wcId) : null;
  const shown = performance.now();
  let result = null, left = false;
  const currentQuestion = () => activeAsk === token && !left && mode === wasMode &&
    (!q.wcId || (!bossOn && view?.isConnected && viewOf(q.wcId) === view));
  const depart = e => {
    if (e.isMainFrame === false || e.isInPlace || e.isSameDocument) return;
    left = true;
    if (activeAsk === token) closeModal();
  };
  const [title, parts] = ASKS[q.kind](q, (value) => {
    if (activeAsk !== token || (value && q.kind !== 'talk' && tooSoon(shown))) return;
    result = currentQuestion() ? value : null;
    closeModal();
  });
  openModal(q.kind === 'talk' ? title : T(title), (body) => {
    body.append(...parts);
    const dialog = modalEl.querySelector('.card');
    const described = body.querySelector('#page-ask-detail');
    if (described) dialog.setAttribute('aria-describedby', q.kind === 'program' ? 'page-ask-source page-ask-detail' : 'page-ask-detail');
    view?.addEventListener('did-start-navigation', depart);
    view?.addEventListener('render-process-gone', depart);
    modalCleanup = () => {
      if (described) dialog.removeAttribute('aria-describedby');
      view?.removeEventListener('did-start-navigation', depart);
      view?.removeEventListener('render-process-gone', depart);
      const answer = currentQuestion() ? result : null;
      activeAsk = null; asking = false; window.sultan.askAnswer(q.id, answer); setTimeout(nextAsk, 0);
    }; // closing it any other way means no
  });
}
window.sultan.onAsk((q) => { askQueue.push(q); nextAsk(); });
// You chose to leave a page with unsaved text: what you did is done again
let lastMove = null;
function move(t, action) { lastMove = { t, action, at: Date.now() }; action(); }
window.sultan.onLeaveAgain((wcId) => {
  if (lastMove && guestId(lastMove.t) === wcId && Date.now() - lastMove.at < 60000) { const { action } = lastMove; lastMove = null; action(); } else toast('You can leave this page now. Please try again.');
});
window.sultan.onPermAsk((req) => { permQueue.push(req); showPermbar(); });
window.sultan.onPermOver((id) => { const i = permQueue.findIndex((r) => r.id === id); if (i >= 0) { permQueue.splice(i, 1); showPermbar(); } });

function renderPermissionSection(body) {
  if (mode !== 'real') return;
  body.append(el('div', { className: 'section-title', textContent: 'Site permissions' }));
  const box = el('div');
  body.append(box);
  const draw = async () => {
    const list = await window.sultan.permList();
    box.replaceChildren();
    if (!list.length) { box.append(el('div', { className: 'hint', textContent: 'No site has asked yet. When a site wants your camera, microphone, location or notifications, Sultan asks you once and remembers your answer here.' })); return; }
    for (const s of list) {
      const items = Object.entries(s.perms).map(([k, v]) => T(PERM_NAMES[k] || k) + ': ' + T(v === 'allow' ? 'allowed' : 'blocked')).join(' \u00b7 ');
      const del = el('button', { className: 'btn ghost small', textContent: 'Reset' });
      del.addEventListener('click', async () => { for (const k of Object.keys(s.perms)) await window.sultan.permSet(s.site, k, ''); draw(); });
      box.append(el('div', { className: 'row' }, el('div', { className: 'label notranslate' }, s.site, el('div', { className: 'hint', textContent: items })), del));
    }
  };
  draw();
}

function renderAutofillSection(body) {
  if (mode !== 'real') return;
  body.append(el('div', { className: 'section-title', id: 'af-section', textContent: 'Addresses and cards' }));
  const box = el('div');
  body.append(box);
  const draw = (data) => {
    box.replaceChildren();
    for (const a of data.addresses) {
      const del = el('button', { className: 'btn ghost small', textContent: 'Remove' });
      del.addEventListener('click', async () => draw(await window.sultan.autofillRemove('address', a.id)));
      const edit = el('button', { className: 'btn ghost small', textContent: 'Edit' });
      edit.addEventListener('click', () => form('address', a));
      box.append(el('div', { className: 'row af-row' }, el('div', { className: 'label notranslate' }, a.name || a.email || a.street, el('div', { className: 'hint', textContent: [a.street, [a.zip, a.city].filter(Boolean).join(' '), a.country].filter(Boolean).join(', ') })), edit, del));
    }
    for (const c of data.cards) {
      const del = el('button', { className: 'btn ghost small', textContent: 'Remove' });
      del.addEventListener('click', async () => draw(await window.sultan.autofillRemove('card', c.id)));
      const edit = el('button', { className: 'btn ghost small', textContent: 'Edit' });
      edit.addEventListener('click', () => form('card', c));
      box.append(el('div', { className: 'row af-row' }, el('div', { className: 'label notranslate' }, c.brand + ' \u2022\u2022\u2022\u2022 ' + c.last4, el('div', { className: 'hint', textContent: [c.name, c.expMonth ? String(c.expMonth).padStart(2, '0') + '/' + c.expYear : ''].filter(Boolean).join(' \u00b7 ') })), edit, del));
    }
    if (!data.addresses.length && !data.cards.length) box.append(el('div', { className: 'hint', textContent: 'Nothing saved yet. Add an address or card here, or Sultan offers to save one after you fill in a form.' }));
    const addA = el('button', { className: 'btn ghost small', textContent: 'Add address' });
    const addC = el('button', { className: 'btn ghost small', textContent: 'Add card' });
    addA.addEventListener('click', () => form('address'));
    addC.addEventListener('click', () => form('card'));
    box.append(el('div', { className: 'row' }, el('div', { className: 'label' }, 'Addresses and cards'), addA, addC));
    return addA;
  };
  const form = (kind, rec) => {
    rec = rec || {};
    const f = (key, ph, extra = {}) => el('input', { className: 'field', type: 'text', placeholder: ph, value: rec[key] || '', autocomplete: 'off', spellcheck: false, ...(kind === 'address' ? { dir: 'auto' } : {}), ...extra });
    const fields = kind === 'card'
      ? { name: f('name', 'Name on card'), number: f('number', rec.last4 ? T('Card number (leave empty to keep \u2022\u2022\u2022\u2022') + ' ' + rec.last4 + ')' : 'Card number', { inputMode: 'numeric' }), expMonth: f('expMonth', 'Month (MM)', { inputMode: 'numeric' }), expYear: f('expYear', 'Year (YYYY)', { inputMode: 'numeric' }) }
      : { name: f('name', 'Full name'), org: f('org', 'Company (optional)'), street: f('street', 'Street and number'), zip: f('zip', 'Postcode'), city: f('city', 'City'), state: f('state', 'State or region (optional)'), country: f('country', 'Country'), email: f('email', 'Email'), phone: f('phone', 'Phone') };
    if (kind === 'card' && rec.id) { fields.number.value = ''; fields.expMonth.value = rec.expMonth || ''; fields.expYear.value = rec.expYear || ''; }
    const msg = el('div', { className: 'hint', textContent: kind === 'card' ? 'The security code (CVC) is never saved: you type it each time.' : '' });
    const save = el('button', { className: 'btn', textContent: 'Save' });
    const cancel = el('button', { className: 'btn ghost', textContent: 'Cancel' });
    const editor = el(kind === 'address' ? 'form' : 'div', { className: 'add-login af-form' }, ...Object.values(fields), msg, el('div', {}, save, ' ', cancel));
    const store = async () => {
      const out = { id: rec.id };
      for (const [k, input] of Object.entries(fields)) out[k] = input.value;
      const r = await window.sultan.autofillSave(kind, out);
      if (r && r.ok) {
        if (kind === 'address') { if (editor.isConnected) draw(r).focus(); }
        else draw(r);
      } else msg.textContent = (r && r.error) || 'Could not save';
    };
    if (kind === 'address') {
      save.type = 'submit';
      cancel.type = 'button';
      msg.setAttribute('role', 'status');
      let saving = false;
      const run = async action => {
        if (saving || !editor.isConnected) return;
        saving = true;
        save.setAttribute('aria-disabled', 'true');
        cancel.setAttribute('aria-disabled', 'true');
        try { await action(); }
        catch { msg.textContent = 'Could not save'; }
        finally {
          saving = false;
          save.removeAttribute('aria-disabled');
          cancel.removeAttribute('aria-disabled');
        }
      };
      editor.addEventListener('submit', e => { e.preventDefault(); return run(store); });
      cancel.addEventListener('click', () => run(async () => {
        const data = await window.sultan.autofillList();
        if (editor.isConnected) draw(data).focus();
      }));
    } else {
      save.addEventListener('click', store);
      cancel.addEventListener('click', async () => draw(await window.sultan.autofillList()));
    }
    box.replaceChildren(editor);
    Object.values(fields)[0].focus();
  };
  window.sultan.autofillList().then(draw);
}
async function offerAutofillSave(offer) {
  if (!offer || !offer.rec || (offer.kind !== 'address' && offer.kind !== 'card')) return;
  const have = await window.sultan.autofillList();
  const r = offer.rec;
  if (offer.kind === 'card') {
    const last4 = String(r.number || '').slice(-4);
    if (have.cards.some((c) => c.last4 === last4 && c.expMonth === r.expMonth)) return;
    savebarText.textContent = T('Save this card in Sultan?') + ' \u2022\u2022\u2022\u2022 ' + last4;
  } else {
    if (have.addresses.some((a) => a.street === r.street && (a.zip === r.zip || a.city === r.city))) return;
    savebarText.textContent = T('Save this address in Sultan?') + ' ' + [r.name, r.street, r.city].filter(Boolean).join(', ');
  }
  pendingLogin = null;
  pendingAutofill = offer;
  savebarSave.textContent = 'Save';
  savebar.hidden = false;
  clearTimeout(savebarTimer);
  savebarTimer = setTimeout(hideSavebar, 60000);
}
