// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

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
        if (!await window.sultan.print(id, settings) && feedbackAllowed()) toast('Not available.');
        return;
      }
      const result = await window.sultan.exportPage(id, format, settings);
      if (result !== null && feedbackAllowed() && mode === 'real') {
        toast(result ? T('Saved: ') + format.toUpperCase() : 'Could not save');
      }
    } catch { if (feedbackAllowed()) toast('Not available.'); }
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
  const t = current();
  if (!t || t.sleeping || !/^https?:/.test(safeUrl(t.view))) { toast('Reader mode works on articles on websites'); return; }
  let id = 0;
  try { id = t.view.getWebContentsId(); } catch { return; }
  const r = await window.sultan.readerToggle(id);
  if (r && r.none) toast('No article found on this page for reader mode');
}

async function refreshTranslateTarget() {
  try {
    const next = await window.sultan.translateInfo();
    if (next && next.to !== trTarget.to) sessionTargets.clear();
    if (next) trTarget = next;
  } catch { /* keep */ }
  updateTranslateBtn();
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
  else if (arg && arg.state === 'done') t.translated = 'done';
  else if (arg && arg.state === 'failed') { t.translated = ''; if (t === current()) toast('Translation didn\u2019t work. Check the internet connection and try again.'); }
  else if (arg && arg.state === 'off') t.translated = '';
  if (t === current()) updateTranslateBtn();
}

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

function openAddressesAndCards() {
  if (mode !== 'real') return;
  closePanel(); closeQuick();
  openModal('Settings', renderSettings);
  setTimeout(() => { const s = document.getElementById('af-section'); revealSetting(s); }, 50);
}

function permText(req) {
  const list = req.kinds.map((k) => T(PERM_NAMES[k] || k));
  const what = list.length > 1 ? list.slice(0, -1).join(', ') + ' ' + T('and') + ' ' + list[list.length - 1] : list[0];
  return [el('b', { className: 'notranslate', textContent: req.host }), ' ' + T('wants to use') + ' ' + what];
}

function showPermbar() {
  const t = current();
  const req = t && permQueue.find((r) => { try { return r.wcId === t.view.getWebContentsId(); } catch { return false; } });
  if (!req) { permbar.hidden = true; permbar.dataset.id = ''; return; }
  permbar.dataset.id = String(req.id);
  document.getElementById('permbar-text').replaceChildren(...permText(req));
  permbar.hidden = false;
}

function answerPerm(allow) {
  const id = Number(permbar.dataset.id);
  const i = permQueue.findIndex((r) => r.id === id);
  if (i < 0) return;
  permQueue.splice(i, 1);
  window.sultan.permAnswer(id, allow, true);
  showPermbar();
}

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
  };
  const form = (kind, rec) => {
    rec = rec || {};
    const f = (key, ph, extra = {}) => el('input', { className: 'field', type: 'text', placeholder: ph, value: rec[key] || '', autocomplete: 'off', spellcheck: false, ...extra });
    const fields = kind === 'card'
      ? { name: f('name', 'Name on card'), number: f('number', rec.last4 ? T('Card number (leave empty to keep \u2022\u2022\u2022\u2022') + ' ' + rec.last4 + ')' : 'Card number', { inputMode: 'numeric' }), expMonth: f('expMonth', 'Month (MM)', { inputMode: 'numeric' }), expYear: f('expYear', 'Year (YYYY)', { inputMode: 'numeric' }) }
      : { name: f('name', 'Full name'), org: f('org', 'Company (optional)'), street: f('street', 'Street and number'), zip: f('zip', 'Postcode'), city: f('city', 'City'), state: f('state', 'State or region (optional)'), country: f('country', 'Country'), email: f('email', 'Email'), phone: f('phone', 'Phone') };
    if (kind === 'card' && rec.id) { fields.number.value = ''; fields.expMonth.value = rec.expMonth || ''; fields.expYear.value = rec.expYear || ''; }
    const msg = el('div', { className: 'hint', textContent: kind === 'card' ? 'The security code (CVC) is never saved: you type it each time.' : '' });
    const save = el('button', { className: 'btn', textContent: 'Save' });
    const cancel = el('button', { className: 'btn ghost', textContent: 'Cancel' });
    cancel.addEventListener('click', async () => draw(await window.sultan.autofillList()));
    save.addEventListener('click', async () => {
      const out = { id: rec.id };
      for (const [k, input] of Object.entries(fields)) out[k] = input.value;
      const r = await window.sultan.autofillSave(kind, out);
      if (r && r.ok) draw(r); else msg.textContent = (r && r.error) || 'Could not save';
    });
    box.replaceChildren(el('div', { className: 'add-login af-form' }, ...Object.values(fields), msg, el('div', {}, save, ' ', cancel)));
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
