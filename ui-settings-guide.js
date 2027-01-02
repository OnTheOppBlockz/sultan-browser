// "CommandOrControl+Shift+X" -> "Ctrl+Shift+X"
/* ====================== welcome guide ====================== */
// Shown once after the first unlock, and again from Settings > Help. The essentials, nothing else.
// Exact, bundled release notes. Do not fetch a changelog from the network.
const WHATS_NEW = {
  '3.4.2': [
    'More tabs fit, and a number shows how many are out of sight.',
    'Questions name the site that is really asking.',
    'Your data is saved more safely.',
  ],
  '3.4.3': [
    'More tabs stay in sight, and those you don’t use sleep to save memory.',
    'Take a picture of any part of a page, also in a free shape.',
    'Better protection against fake sign-in windows and stolen card details.',
  ],
};
let releaseNotesVersion = '';
function hasWhatsNew(version) {
  return typeof version === 'string' && Object.hasOwn(WHATS_NEW, version);
}
function openWhatsNew(version) {
  if (mode !== 'real' || bossOn || document.body.matches('.boss, .plain, .covered') || !hasWhatsNew(version)) return false;
  openModal(T('What’s new in Sultan {version}').replace('{version}', version), (body) => {
    const grid = el('div', { className: 'whatsnew' });
    for (const text of WHATS_NEW[version]) grid.append(el('div', { className: 'wn-card' },
      el('span', { textContent: T(text) })));
    const go = el('button', { className: 'btn', textContent: T('Close') });
    go.addEventListener('click', closeModal);
    body.append(grid, el('div', { className: 'wn-foot' }, go));
  });
  return true;
}
function appendWhatsNewAbout(body) {
  if (mode !== 'real' || !hasWhatsNew(releaseNotesVersion)) return;
  const go = el('button', { className: 'btn ghost', textContent: T('What’s new') });
  go.addEventListener('click', () => openWhatsNew(releaseNotesVersion));
  body.append(el('div', { className: 'row' }, el('div', { className: 'label',
    textContent: T('What’s new in Sultan {version}').replace('{version}', releaseNotesVersion) }), go));
}
function openTour() {
  saveSetting({ tourDone: true });
  openModal('Welcome to Sultan', (body) => {
    body.classList.add('tour');
    const card = (icon, title, text, extra) => {
      const c = el('div', { className: 'tour-card' },
        el('div', { className: 'tour-icon', innerHTML: icon }),
        el('div', { className: 'tour-text' }, el('div', { className: 'tour-title' }, title), el('div', { className: 'hint', textContent: text })));
      if (extra) c.querySelector('.tour-text').append(extra);
      return c;
    };
    const kbd = (k) => el('kbd', { className: 'tour-key', textContent: prettyKey(k) });
    const I = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + d + '</svg>';
    body.append(el('div', { className: 'hint tour-intro', textContent: T('Open this again: Settings > About > Help.') }));
    const rec = el('button', { className: 'btn', textContent: recoverySet ? 'Recovery key: done' : 'Create recovery key' });
    rec.disabled = !!recoverySet;
    rec.addEventListener('click', () => {
      closeModal(); openModal('Settings', renderSettings);
      const title = [...document.querySelectorAll('#modal-body .section-title')].find((e) => e.textContent === 'Recovery key' || e.textContent === T('Recovery key'));
      revealSetting(title);
    });
    body.append(card(I('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/>'),
      'Make a recovery key',
      T('Resets a forgotten password, not lost data. It is not a backup. Keep the key on paper away from this PC.'), el('div', { className: 'tour-action' }, rec)));
    body.append(card(I('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>'),
      el('span', {}, 'Panic key: ', kbd(settings.panicKey || 'CommandOrControl+Shift+X')),
      'Locks Sultan instantly and wipes the session, from any app, even when Sultan is in the background.'));
    body.append(card(I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
      el('span', {}, 'Boss key: ', kbd(settings.bossKey || 'CommandOrControl+Shift+B')),
      'Swaps to a harmless-looking document and mutes sound. Press it again to come back.'));
    body.append(card(I('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M8 12h8"/>'),
      'Private by default',
      'Blocking and fingerprint protection start on. Sultan tries HTTPS first.'));
    body.append(card(I('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>'),
      T('Automatic updates'),
      T('If automatic updates are on in an installed copy, restart when an update is ready.')));
    if (mode === 'real') {
      // The guide uses the same native import entry points as Bookmarks and Saved logins.
      // No new file parser, permission or persistent state.
      const actions = el('div', { className: 'tour-import-actions' });
      const bookmarks = el('button', { type: 'button', className: 'btn ghost', textContent: T('Import bookmarks') });
      const logins = el('button', { type: 'button', className: 'btn ghost', textContent: T('Import logins (CSV)') });
      const bookmarkStatus = el('div', { className: 'hint tour-import-status', role: 'status', translate: false });
      const loginStatus = el('div', { className: 'hint tour-import-status', role: 'status', translate: false });
      let importing = false;
      const run = async (kind) => {
        if (importing || !actions.isConnected || mode !== 'real') return;
        importing = true;
        const status = kind === 'bookmarks' ? bookmarkStatus : loginStatus;
        const button = kind === 'bookmarks' ? bookmarks : logins;
        const previous = status.textContent;
        const focused = document.activeElement === button;
        bookmarks.disabled = logins.disabled = true;
        status.textContent = T('Loading…');
        try {
          const result = kind === 'bookmarks' ? await window.sultan.importBookmarks('file') : await window.sultan.loginsImport();
          if (result?.cancelled) { status.textContent = previous; return; }
          if (!result?.ok) { status.textContent = result?.error ? T(result.error) : T('Could not save'); return; }
          if (kind === 'bookmarks' && result.added > 0) {
            favorites = result.favorites;
            refreshStartPage();
          }
          status.textContent = result.added > 0 ? '✓ ' + T('Imported') + ' · ' + result.added : T('Nothing new to import');
          if (kind === 'logins' && result.left) status.textContent = importLeft(result);
          else if (kind === 'logins') status.append(document.createTextNode(' ' + T('That file still has your passwords in plain text: ') + T('Delete the file') + '.'));
        } catch { status.textContent = T('Could not save'); }
        finally {
          importing = false;
          bookmarks.disabled = logins.disabled = false;
          if (focused && actions.isConnected && document.activeElement === document.body) button.focus();
        }
      };
      bookmarks.addEventListener('click', () => run('bookmarks'));
      logins.addEventListener('click', () => run('logins'));
      actions.append(bookmarks, bookmarkStatus, logins, loginStatus);
      body.append(card(I('<path d="M3 5h18v14H3zM7 12h10M13 8l4 4-4 4"/>'),
        'Bring your things along', 'Import your bookmarks and saved logins from another browser.', actions));
    }
    const go = el('button', { className: 'btn', textContent: T('Start browsing') });
    go.addEventListener('click', closeModal);
    body.append(el('div', { className: 'row tour-end' }, el('div', { className: 'label' }), go));
  });
  modalCleanup = () => modalBody.classList.remove('tour');
}

