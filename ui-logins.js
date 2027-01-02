/* ====================== saved logins ====================== */

const savebar = document.getElementById('savebar');
const savebarText = document.getElementById('savebar-text');
const savebarSave = document.getElementById('savebar-save');
let pendingLogin = null;
let savebarTimer;
// Only identities are kept here, never passwords. A new unlocked window starts with an empty set.
const dismissedLogins = new Set();
const loginIdentity = login => JSON.stringify([login.origin, login.username]);
let offerSeq = 0;

const hostOf = (origin) => { try { return new URL(origin).hostname; } catch { return origin; } };

function hideSavebar() { offerSeq++; savebar.hidden = true; pendingLogin = null; pendingAutofill = null; clearTimeout(savebarTimer); }
let pendingAutofill = null;

async function offerSave(login, view) {
  const key = loginIdentity(login);
  if (dismissedLogins.has(key) || mode !== 'real' || !settings.saveLogins) return;
  const seq = ++offerSeq;
  const existing = await window.sultan.loginsFor(login.origin).catch(() => null);
  if (!existing) return;
  if (seq !== offerSeq || dismissedLogins.has(key) || mode !== 'real' || !settings.saveLogins || (view && current()?.view !== view)) return;
  const same = existing.find((c) => c.username === login.username);
  if (same && same.password === login.password) return; // already saved
  pendingAutofill = null;
  pendingLogin = login;
  savebarText.textContent = (same ? 'Update the saved password for ' : 'Save the login for ') + login.username + ' on ' + hostOf(login.origin) + '?';
  savebarSave.textContent = same ? 'Update' : 'Save';
  savebar.hidden = false;
  clearTimeout(savebarTimer);
  savebarTimer = setTimeout(hideSavebar, 60000);
}

savebarSave.addEventListener('click', async () => {
  if (savebarSave.disabled) return;
  const login = pendingLogin, autofill = pendingAutofill;
  const same = () => pendingLogin === login && pendingAutofill === autofill;
  savebarSave.disabled = true;
  try {
    if (login) {
      const next = await window.sultan.loginsSave(login);
      if (!same()) return;
      if (!next?.some(l => l.origin === login.origin && l.username === login.username)) throw Error('Could not save');
      toast(T('Login saved'));
    } else if (autofill) {
      const r = await window.sultan.autofillSave(autofill.kind, autofill.rec);
      if (!same()) return;
      if (!r?.ok) { toast(r?.error || T('Could not save')); return; }
      toast(autofill.kind === 'card' ? 'Card saved' : 'Address saved');
    }
    if (same()) hideSavebar();
  } catch { if (same()) toast(T('Could not save')); }
  finally { savebarSave.disabled = false; }
});
document.getElementById('savebar-no').addEventListener('click', () => {
  if (pendingLogin) {
    const key = loginIdentity(pendingLogin);
    dismissedLogins.add(key);
    if (pendingCapture && loginIdentity(pendingCapture.login) === key) pendingCapture = null;
  }
  hideSavebar();
});

// Two-step sign-ins: remember the email/username typed on step one (memory only, 5 minutes)
const usernameHints = new Map();
// A captured sign-in waits here until the page confirms it worked (no password box any more)
let pendingCapture = null;
// It holds the password you just typed, so it goes as soon as it can't be offered any more
const CAPTURE_MS = 20000;
function holdCapture(capture) {
  pendingCapture = capture;
  setTimeout(() => { if (pendingCapture === capture) pendingCapture = null; }, CAPTURE_MS);
}

// "Add a site" from the start page's + tile: name and address, saved as a favorite (= a speed dial)
function openAddSite() {
  openModal('Add a site', (body) => {
    const name = el('input', { className: 'field', type: 'text', placeholder: 'Name (e.g. My site)' });
    const addr = el('input', { className: 'field', type: 'text', placeholder: 'Address (e.g. example.com)' });
    const msg = el('div', { className: 'hint' });
    const save = el('button', { className: 'btn', textContent: 'Add' });
    const go = async () => {
      let raw = addr.value.trim();
      if (!raw) { msg.textContent = 'Type the site\u2019s address.'; addr.focus(); return; }
      if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
      let u;
      try { u = new URL(raw); } catch { u = null; }
      if (!u || !/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) { msg.textContent = 'That doesn\u2019t look like a web address.'; addr.focus(); return; }
      const title = name.value.trim() || u.hostname.replace(/^www\./, '');
      favorites = await window.sultan.vaultAdd({ title, url: u.href });
      refreshStartPage();
      closeModal();
      toast('Added \u201c' + title + '\u201d to your speed dial');
    };
    save.addEventListener('click', go);
    for (const f of [name, addr]) f.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    body.append(
      el('div', { className: 'hint', textContent: 'It appears on your start page and in Favorites, encrypted with your password.' }),
      el('div', { className: 'row' }, el('div', { className: 'label', textContent: 'Name' }), name),
      el('div', { className: 'row' }, el('div', { className: 'label', textContent: 'Address' }), addr),
      msg,
      el('div', { className: 'row' }, el('div', { className: 'label' }), save));
    setTimeout(() => addr.focus(), 50);
  });
}

async function handleGuestMessage(view, e) {
  if (e.channel === 'video-pref') { rememberVideoPref(view, e.args[0]); return; }
  if (e.channel === 'come-forward') { const t = tabs.find((x) => x.view === view); if (t && !bossOn) { window.sultan.comeForward(); activate(t.id); } return; }
  if (e.channel === 'pinch') { const t = tabs.find((x) => x.view === view); if (t && !bossOn) zoom(e.args[0] > 0 ? 1 : -1, t); return; }
  if (e.channel === 'start-action') {
    if (!isLocalStart(view) || current()?.view !== view) return;
    const [action, value] = e.args;
    if (action === 'add-site') openAddSite();
    if (action === 'background' && [...dialLinks(), ...watchLater.slice(0, 5)].some(item => item.url === value)) {
      openSavedBackground(value);
    }
    if (action === 'reopen' && recentList().some(c => c.id === value)) reopenClosed(value);
    if (action === 'edit' || action === 'remove') {
      const item = favorites.filter(f => f.url).slice(0, 12).find(f => f.url === value);
      if (item) SultanBookmarks.dialAction(item, action);
    }
    if (action === 'search' && typeof value === 'string' && value.trim() && !bossOn) {
      const match = siteShortcut(value);
      if (match === null) { toast('Not available.'); return; }
      go(view, match ? SultanSearch.url(match.provider, match.query) : SultanSearch.url(engine(), value));
    }
    if (action === 'order') {
      const result = await window.sultan.changeBookmark({ op: 'dial-order', order: value }).catch(() => null);
      if (mode !== 'real') return;
      if (result?.ok) { favorites = result.favorites; refreshStartPage(); }
      else { sendStartList(view, { dials: dialLinks() }); toast(T('Could not save')); }
    }
    return;
  }
  if (e.channel === 'private-pos') { if (/^sultan-video:/.test(safeUrl(view))) window.sultan.videosPosition(e.args[0]); return; }
  if (e.channel === 'page-lang' || e.channel === 'translate-state') { onTranslateMessage(view, e.channel, e.args[0]); return; }
  if (e.channel === 'autofill-manage') { openAddressesAndCards(); return; }
  if (e.channel === 'autofill-capture') { if (mode === 'real' && settings.autofill && view === (current() && current().view)) offerAutofillSave(e.args[0]); return; }
  if (mode !== 'real' || !settings.saveLogins) return;
  let origin;
  try { origin = new URL(view.getURL()).origin; } catch { return; }

  if (e.channel === 'logins-request' && e.args[0] === origin) {
    const creds = await window.sultan.loginsFor(origin);
    let now = ''; try { now = new URL(view.getURL()).origin; } catch { /* closed meanwhile */ }
    if (creds.length && now === origin && mode === 'real' && settings.saveLogins) view.send('logins-fill', creds, origin); // the page may have changed while we asked

  } else if (e.channel === 'logins-username') {
    const hint = e.args[0];
    if (hint && hint.origin === origin && hint.username) {
      for (const [site, old] of usernameHints) if (Date.now() - old.at > 5 * 60 * 1000) usernameHints.delete(site);
      usernameHints.set(origin, { username: hint.username, at: Date.now() });
    }

  } else if (e.channel === 'logins-capture') {
    const login = e.args[0];
    if (!login || login.origin !== origin) return;
    if (!login.username) {
      const hint = usernameHints.get(origin);
      if (hint && Date.now() - hint.at < 5 * 60 * 1000) login.username = hint.username;
      else { // only a password is asked for (a reset, or "is it still you?"): it is your account there, if you have just one
        const yours = await window.sultan.loginsFor(origin);
        if (yours.length === 1) login.username = yours[0].username;
      }
    }
    if (login.username && !dismissedLogins.has(loginIdentity(login)) && mode === 'real' && settings.saveLogins) holdCapture({ login, view });

  } else if (e.channel === 'logins-state') {
    // 0 password boxes after a sign-in attempt means it went through; otherwise it probably failed
    if (pendingCapture && pendingCapture.view === view && e.args[0] === 0) {
      const { login } = pendingCapture;
      pendingCapture = null;
      if (view === (current() && current().view)) offerSave(login, view);
    }
  }
}

async function renderLogins(body) {
  body.replaceChildren();
  const list = await window.sultan.loginsList();

  const filter = el('input', { className: 'field', placeholder: T('Search saved logins'), type: 'search' });
  filter.setAttribute('aria-label', T('Search saved logins'));
  const rows = el('div');
  const collator = new Intl.Collator(SULTAN_LANG, { numeric: true, sensitivity: 'base' });
  const normalize = value => value.normalize('NFC').toLocaleLowerCase(SULTAN_LANG).normalize('NFC');
  const keyOf = l => JSON.stringify([l.origin, l.username]);
  const warningOf = l => [l.short && T('Short password, easy to guess'), l.sites > 1 && T('Same password on {n} sites').replace('{n}', l.sites)].filter(Boolean).join(' · ');
  let indexed = [];
  function index() {
    const previous = new Map(indexed.map(item => [item.key, item]));
    indexed = list.map(l => {
      const key = keyOf(l), warn = warningOf(l), cached = previous.get(key);
      if (cached && cached.warn === warn) return { ...cached, l };
      return { l, key, host: hostOf(l.origin), warn, search: normalize([l.origin, l.username, warn].join(' ')) };
    })
      .sort((a, b) => collator.compare(a.host, b.host) || collator.compare(a.l.origin, b.l.origin) ||
        collator.compare(a.l.username, b.l.username) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }
  index();
  let visibleRows = new Map();
  const draw = () => {
    const q = normalize(filter.value.trim());
    const shown = indexed.filter(item => !q || item.search.includes(q));
    const nextRows = new Map();
    const children = [];
    // Like a fresh redraw, searching or updating the list hides revealed values.
    for (const entry of visibleRows.values()) entry.hide();
    if (!shown.length) children.push(list.length
      ? el('div', { className: 'empty quiet-empty quiet-empty--search', textContent: T('No matches.') })
      : mode === 'real' ? panelEmpty('logins', T('No saved logins yet. Sign in to a site and Sultan will offer to save it.'))
        : el('div', { className: 'empty', textContent: T('No saved logins yet. Sign in to a site and Sultan will offer to save it.') }));
    for (const { l, key, host, warn } of shown) {
      let entry = visibleRows.get(key);
      if (!entry) {
        const secret = el('code', { hidden: true });
        const risk = el('small', { className: 'risk', hidden: true });
        const who = el('div', { className: 'who' }, el('b', { textContent: host, title: l.origin }), el('small', { textContent: l.username || '—' }), risk, secret);
        const show = el('button', { className: 'nav-btn login-show', title: T('Show') });
        show.innerHTML = '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><path d="M12 9.2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6z"/><path class="slash" d="M4.5 4.5l15 15"/></svg>';
        show.setAttribute('aria-pressed', 'false');
        let generation = 0;
        const hide = () => {
          generation++;
          if (!secret.hidden || secret.textContent) { secret.hidden = true; secret.textContent = ''; show.title = T('Show'); show.setAttribute('aria-pressed', 'false'); }
        };
        show.addEventListener('click', async () => {
          if (!secret.hidden) { hide(); return; }
          const request = ++generation;
          const password = await window.sultan.loginsReveal(l);
          if (request !== generation || !secret.isConnected) return;
          secret.textContent = password; secret.hidden = false; show.title = T('Hide'); show.setAttribute('aria-pressed', 'true');
        });
        const copy = el('button', { className: 'nav-btn', title: T('Copy') });
        copy.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg>';
        copy.addEventListener('click', async () => toast(await window.sultan.loginsCopy(l).catch(() => false) ? 'Copied' : 'Copy failed'));
        const edit = el('button', { className: 'nav-btn', title: T('Edit') });
        edit.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
        edit.addEventListener('click', () => beginEdit(l));
        const del = el('button', { className: 'nav-btn', title: T('Delete') });
        del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        del.addEventListener('click', async () => {
          if (add.disabled) return;
          let next;
          try { next = await window.sultan.loginsRemove(l); }
          catch { if (rows.isConnected) toast(T('Could not save')); return; }
          if (!rows.isConnected) return;
          if (editing && keyOf(editing) === key) cancelEdit();
          updateList(next);
        });
        const row = el('div', { className: 'login-row' }, who, copy, show, edit, del);
        entry = { row, hide, risk };
      }
      if (entry.risk.textContent !== warn) { entry.risk.textContent = warn; entry.risk.hidden = !warn; }
      nextRows.set(key, entry); children.push(entry.row);
    }
    const keep = new Set(children);
    for (const child of [...rows.children]) if (!keep.has(child)) child.remove();
    let cursor = rows.firstElementChild;
    for (const child of children) {
      if (child === cursor) cursor = cursor.nextElementSibling;
      else rows.insertBefore(child, cursor);
    }
    visibleRows = nextRows;
  };
  function updateList(next) { list.splice(0, list.length, ...next); index(); draw(); }
  filter.addEventListener('input', draw);

  // Add a login by hand (for accounts you already have)
  const site = el('input', { className: 'field', placeholder: 'Site address (https://...)', autocomplete: 'off' });
  const user = el('input', { className: 'field', placeholder: 'Username or email', autocomplete: 'off' });
  const pass = el('input', { className: 'field', placeholder: 'Password', type: 'password', autocomplete: 'off', required: true });
  const add = el('button', { className: 'btn', textContent: 'Add login' });
  const note = el('div', { className: 'hint' });
  let editing = null;
  const cancel = el('button', { className: 'btn ghost', textContent: T('Cancel'), hidden: true });
  function cancelEdit() {
    editing = null;
    site.readOnly = user.readOnly = false;
    site.value = user.value = pass.value = '';
    add.textContent = T('Add login');
    cancel.hidden = true;
    note.textContent = '';
  }
  function beginEdit(l) {
    if (add.disabled) return;
    editing = l;
    site.value = l.origin; user.value = l.username; pass.value = '';
    site.readOnly = user.readOnly = true;
    add.textContent = T('Update');
    cancel.hidden = false;
    note.textContent = '';
    pass.focus();
  }
  cancel.addEventListener('click', () => { if (!add.disabled) { cancelEdit(); site.focus(); } });
  add.addEventListener('click', async () => {
    if (add.disabled) return;
    let url = site.value.trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    let origin;
    try { const u = new URL(url); if (/^https?:$/.test(u.protocol)) origin = u.origin; } catch {}
    const username = editing ? editing.username : user.value, password = pass.value;
    if (editing) origin = editing.origin;
    if (!origin) { note.textContent = url ? T('That doesn’t look like a web address.') : T('Type the site’s address.'); site.focus(); return; }
    if (!password) { note.textContent = ''; pass.focus(); pass.reportValidity(); return; }
    if (username.length > 200 || password.length > 500) { note.textContent = T('Could not save'); return; }
    add.disabled = cancel.disabled = true;
    try {
      const wasEditing = !!editing;
      const next = await window.sultan.loginsSave({ url: origin, username, password });
      if (!rows.isConnected) return;
      if (next.some(l => l.username === username && l.origin === origin)) {
        cancelEdit();
        note.textContent = wasEditing ? T('Login saved') : T('Added.');
        updateList(next);
      } else note.textContent = T('Could not save');
    } catch { if (rows.isConnected) note.textContent = T('Could not save'); }
    finally { add.disabled = cancel.disabled = false; }
  });

  // Import from another browser's exported passwords file
  const imp = el('button', { className: 'btn ghost', textContent: 'Import from a CSV file\u2026' });
  const impNote = el('div', { className: 'hint', textContent: 'In Chrome, Edge or Brave: Settings > Passwords > Export passwords. Then pick that file here.' });
  imp.addEventListener('click', async () => {
    const r = await window.sultan.loginsImport();
    if (r.cancelled) return;
    if (r.error) { impNote.textContent = r.error; return; }
    updateList(r.list);
    if (r.left) { impNote.textContent = importLeft(r); return; }
    impNote.replaceChildren('Imported ' + r.added + (r.added === 1 ? ' login. ' : ' logins. ') + 'That file still has your passwords in plain text: ');
    const del = el('button', { className: 'btn small', textContent: 'Delete the file' });
    del.addEventListener('click', async () => { impNote.textContent = (await window.sultan.loginsDeleteCsv()) ? 'The file was deleted.' : 'The file couldn\u2019t be deleted. Delete it yourself.'; });
    impNote.append(del);
  });

  body.append(el('div', { className: 'hint', textContent: 'Encrypted with your Sultan password. Filled in automatically on the exact site they were saved for.' }), filter, rows,
    el('div', { className: 'section-title', textContent: 'Add a login' }),
    el('div', { className: 'add-login' }, site, user, pass, el('div', {}, add, cancel)), note,
    el('div', { className: 'section-title', textContent: 'Import' }), el('div', { className: 'row end' }, imp), impNote);
  draw();
}

// Something in the file isn't in Sultan now, so the file must stay
const importLeft = (r) => T('Imported') + ': ' + r.added + '. ' + T('Not imported: {count}. Keep the file until you have added these yourself.').replace('{count}', r.left);

document.getElementById('btn-logins').addEventListener('click', () => togglePanel('logins', 'Saved logins', renderLogins));
