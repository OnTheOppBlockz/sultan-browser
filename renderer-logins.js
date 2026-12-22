// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

function hideSavebar() { savebar.hidden = true; pendingLogin = null; pendingAutofill = null; clearTimeout(savebarTimer); }

async function offerSave(login) {
  const existing = await window.sultan.loginsFor(login.origin);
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
    if (creds.length) view.send('logins-fill', creds);

  } else if (e.channel === 'logins-username') {
    const hint = e.args[0];
    if (hint && hint.origin === origin && hint.username) usernameHints.set(origin, { username: hint.username, at: Date.now() });

  } else if (e.channel === 'logins-capture') {
    const login = e.args[0];
    if (!login || login.origin !== origin) return;
    if (!login.username) {
      const hint = usernameHints.get(origin);
      if (hint && Date.now() - hint.at < 5 * 60 * 1000) login.username = hint.username;
    }
    if (login.username) pendingCapture = { login, view, at: Date.now() };

  } else if (e.channel === 'logins-state') {
    // 0 password boxes after a sign-in attempt means it went through; otherwise it probably failed
    if (pendingCapture && pendingCapture.view === view && Date.now() - pendingCapture.at < 20000 && e.args[0] === 0) {
      const { login } = pendingCapture;
      pendingCapture = null;
      if (view === (current() && current().view)) offerSave(login);
    }
  }
}

async function renderLogins(body) {
  body.replaceChildren();
  const list = await window.sultan.loginsList();

  const filter = el('input', { className: 'field', placeholder: 'Search saved logins', type: 'search' });
  const rows = el('div');
  const draw = () => {
    rows.replaceChildren();
    const q = filter.value.trim().toLowerCase();
    const shown = list.filter((l) => !q || (l.origin + ' ' + l.username).toLowerCase().includes(q));
    if (!shown.length) rows.append(el('div', { className: 'empty', textContent: list.length ? 'No matches.' : 'No saved logins yet. Sign in to a site and Sultan will offer to save it.' }));
    for (const l of shown) {
      const secret = el('code', { hidden: true });
      const who = el('div', { className: 'who' }, el('b', { textContent: hostOf(l.origin) }), el('small', { textContent: l.username }), secret);
      const show = el('button', { className: 'btn ghost', textContent: 'Show' });
      show.addEventListener('click', async () => {
        if (secret.hidden) { secret.textContent = await window.sultan.loginsReveal(l); secret.hidden = false; show.textContent = 'Hide'; }
        else { secret.hidden = true; secret.textContent = ''; show.textContent = 'Show'; }
      });
      const del = el('button', { className: 'nav-btn', title: 'Delete' });
      del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      del.addEventListener('click', async () => {
        const next = await window.sultan.loginsRemove(l);
        list.splice(0, list.length, ...next);
        draw();
      });
      rows.append(el('div', { className: 'login-row' }, who, show, del));
    }
  };
  filter.addEventListener('input', draw);

  // Add a login by hand (for accounts you already have)
  const site = el('input', { className: 'field', placeholder: 'Site address (https://...)', autocomplete: 'off' });
  const user = el('input', { className: 'field', placeholder: 'Username or email', autocomplete: 'off' });
  const pass = el('input', { className: 'field', placeholder: 'Password', type: 'password', autocomplete: 'off' });
  const add = el('button', { className: 'btn', textContent: 'Add login' });
  const note = el('div', { className: 'hint' });
  add.addEventListener('click', async () => {
    let url = site.value.trim();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    const next = await window.sultan.loginsSave({ url, username: user.value, password: pass.value });
    if (next.some((l) => l.username === user.value && hostOf(l.origin) === hostOf(url))) {
      list.splice(0, list.length, ...next);
      site.value = user.value = pass.value = '';
      note.textContent = 'Added.';
      draw();
    } else note.textContent = 'Enter a site, username and password.';
  });

  // Import from another browser's exported passwords file
  const imp = el('button', { className: 'btn ghost', textContent: 'Import from a CSV file\u2026' });
  const impNote = el('div', { className: 'hint', textContent: 'In Chrome, Edge or Brave: Settings > Passwords > Export passwords. Then pick that file here.' });
  imp.addEventListener('click', async () => {
    const r = await window.sultan.loginsImport();
    if (r.cancelled) return;
    if (r.error) { impNote.textContent = r.error; return; }
    list.splice(0, list.length, ...r.list);
    draw();
    impNote.replaceChildren('Imported ' + r.added + (r.added === 1 ? ' login. ' : ' logins. ') + 'That file still has your passwords in plain text: ');
    const del = el('button', { className: 'btn small', textContent: 'Delete the file' });
    del.addEventListener('click', async () => { impNote.textContent = (await window.sultan.loginsDeleteCsv()) ? 'The file was deleted.' : 'The file couldn\u2019t be deleted. Delete it yourself.'; });
    impNote.append(del);
  });

  body.append(el('div', { className: 'hint', textContent: 'Encrypted with your Sultan password. Filled in automatically on the exact site they were saved for.' }), filter, rows,
    el('div', { className: 'section-title', textContent: 'Add a login' }),
    el('div', { className: 'add-login' }, site, user, pass, el('div', {}, add)), note,
    el('div', { className: 'section-title', textContent: 'Import' }), el('div', { className: 'row end' }, imp), impNote);
  draw();
}

async function saveVideo() {
  const t = current();
  if (!t) return;
  let src = null;
  try {
    const r = await runInVideoFrame(`(() => { const v = ${FIND_VIDEO}; return v ? (v.currentSrc || v.src || '') : null; })()`);
    src = r && r.found ? r.result : null;
  } catch { src = null; }
  if (src === null) { toast('No video found'); return; }
  // Private (encrypted, plays only in Sultan) or a normal file?
  if (mode === 'real') {
    const choice = settings.videoSave === 'private' || settings.videoSave === 'file' ? settings.videoSave : await window.sultan.saveMenu();
    if (!choice) return;
    if (choice === 'private') {
      if (/\.mpd(\?|$)/i.test(src)) { toast('This site uses a streaming format Sultan can\u2019t save yet'); return; }
      const direct = /^https?:/i.test(src) && !/\.m3u8(\?|$)/i.test(src) ? src : null;
      if (!direct) toast('Looking for the video stream\u2026');
      const res = await window.sultan.savePrivate(t.view.getWebContentsId(), direct, []);
      if (res.error) toast(res.error); else toast('Saving to Private videos: see Downloads');
      return;
    }
  }
  // Streamed in pieces (blob: player or a playlist): Sultan joins the pieces itself
  if (!/^https?:/i.test(src) || /\.(m3u8|mpd)(\?|$)/i.test(src)) {
    if (/\.mpd(\?|$)/i.test(src)) { toast('This site uses a streaming format Sultan can\u2019t save yet'); return; }
    toast('Looking for the video stream\u2026');
    const res = await window.sultan.saveStream(t.view.getWebContentsId());
    if (res.cancelled) return;
    if (res.error) { toast(res.error); return; }
    toast('Saving ' + (res.height ? res.height + 'p ' : '') + 'video: see Downloads');
    return;
  }
  const started = await window.sultan.downloadVideo(t.view.getWebContentsId(), src);
  toast(started ? 'Choose where to save the video' : 'This video can\u2019t be saved');
}
