const downloadDate = new Intl.DateTimeFormat(SULTAN_LANG, { dateStyle: 'full' });
const downloadETA = new Intl.RelativeTimeFormat(SULTAN_LANG, { style: 'short' });
const downloadPercent = new Intl.NumberFormat(SULTAN_LANG, { style: 'percent', maximumFractionDigits: 0 });
const downloadSizeFormats = new Map();
function downloadSize(bytes, rate = false) {
  const scale = bytes >= 1e9 ? 3 : bytes >= 1e6 ? 2 : bytes >= 1000 ? 1 : 0;
  const unit = ['byte', 'kilobyte', 'megabyte', 'gigabyte'][scale] + (rate ? '-per-second' : '');
  if (!downloadSizeFormats.has(unit)) downloadSizeFormats.set(unit, new Intl.NumberFormat(SULTAN_LANG, { style: 'unit', unit, maximumFractionDigits: 1 }));
  return downloadSizeFormats.get(unit).format(bytes / 1000 ** scale);
}

// A progress report, Cleaner or a search can replace a row while IPC is
// outstanding. Track the logical action and re-enable its current button.
const pendingDownloadControls = new Set();
function bindDownloadAction(button, key, run) {
  button.dataset.operation = key;
  button.dataset.label = button.textContent;
  function refresh(node) {
    const busy = pendingDownloadControls.has(key);
    // Pause and Resume share a focusable control even while awaiting a reply.
    if (node.dataset.action === 'pause') node.setAttribute('aria-disabled', String(busy));
    else {
      // Native disabling a focused button drops focus out of the panel.
      // Keep focus on the named row (or search for the list-wide action).
      if (busy && document.activeElement === node) {
        const target = node.closest('.dl') || drawerBody.querySelector('input[type=search]');
        target?.focus({ preventScroll: true });
      }
      node.disabled = busy;
    }
    node.setAttribute('aria-busy', String(busy));
    if (!node.dataset.icon) node.textContent = busy ? T('Loading…') : node.dataset.label;
  }
  refresh(button);
  button.addEventListener('click', async () => {
    if (pendingDownloadControls.has(key) || !button.isConnected) return;
    pendingDownloadControls.add(key);
    refresh(button);
    try { await run(); }
    catch { toast(T('Not available.')); }
    finally {
      pendingDownloadControls.delete(key);
      if (button.isConnected) refresh(button);
      else {
        const replacement = [...drawerBody.querySelectorAll('.download-list [data-operation]')]
          .find(node => node.dataset.operation === key);
        if (replacement) refresh(replacement);
      }
    }
  });
}

// Progress reports can replace a row before the main process replies.
// An explicit false is a pending cancellation, not an absent request.
const pendingOpenChoices = new Map();
function updateDownloadProgress(row, d) {
  const option = row.querySelector('[data-action="open-after"]');
  if (option) {
    option.checked = pendingOpenChoices.get(d.id) ?? !!d.openAfter;
    option.disabled = pendingOpenChoices.has(d.id);
  }
  const bar = row.querySelector('.prog');
  const known = d.total > 0;
  const pct = known ? Math.max(0, Math.min(100, Math.round(100 * d.received / d.total))) : 0;
  bar.firstElementChild.style.width = pct + '%';
  if (known) bar.setAttribute('aria-valuenow', String(pct));
  else bar.removeAttribute('aria-valuenow');
  const details = [downloadSize(d.received) + (known ? ' / ' + downloadSize(d.total) + ' · ' + downloadPercent.format(pct / 100) : '')];
  if (d.paused) details.push(downloadSize(0, true));
  else if (d.speed > 0) {
    details.push(downloadSize(d.speed, true));
    const seconds = Math.ceil((d.total - d.received) / d.speed);
    if (known && seconds > 0) details.push(downloadETA.format(seconds >= 60 ? Math.ceil(seconds / 60) : seconds, seconds >= 60 ? 'minute' : 'second'));
  }
  row.querySelector('.meta').textContent = (d.paused ? T('Paused · ') : '') + details.join(' · ');
}

// Terminal reports can refine byte totals without changing the controls.
// Update metadata on reused rows as well as on the initial render.
const DOWNLOAD_CHECK = { checking: 'Checking for viruses…', clean: 'No threats found', unchecked: 'Not checked for viruses', threat: 'Microsoft Defender found a threat', kept: 'Microsoft Defender found a threat' };
// Defend the UI as well as the terminal record: an incomplete ordinary file
// cannot expose Open, Show or drag controls even if a stale report says completed.
function downloadDisplayRecord(d) {
  if (['completed', 'interrupted'].includes(d.state) && !d.private && !d.stream &&
      Number.isSafeInteger(d.total) && d.total > 0 &&
      Number.isSafeInteger(d.received) && d.received !== d.total) {
    return { ...d, state: 'interrupted', path: '', check: '', incomplete: true };
  }
  return d;
}
function downloadTerminalMeta(d) {
  d = downloadDisplayRecord(d);
  if (d.incomplete) return T('Download incomplete') + ' · ' + (d.retryable ? T('Try again') : T('Start a new download'));
  if (d.state === 'completed') return T('Done · ') + downloadSize(d.total || d.received) + (DOWNLOAD_CHECK[d.check] ? ' · ' + T(DOWNLOAD_CHECK[d.check]) : '');
  if (d.state === 'cancelled') return T('Cancelled');
  if (d.state !== 'progressing') return T('Failed');
  return '';
}
// The progress stream often changes only one item. Do not format or write
// unchanged rows again, including terminal rows. The cache dies with the row.
const downloadRowValues = new WeakMap();
function refreshDownloadRow(row, d) {
  const values = d.state === 'progressing'
    ? [d.state, d.received, d.total, d.speed, !!d.paused, !!d.openAfter, pendingOpenChoices.get(d.id)]
    : [d.state, d.received, d.total, d.check, !!d.incomplete, !!d.retryable];
  const previous = downloadRowValues.get(row);
  if (previous && values.every((v, i) => Object.is(v, previous[i]))) return;
  downloadRowValues.set(row, values);
  if (d.state === 'progressing') updateDownloadProgress(row, d);
  else {
    const meta = row.querySelector('.meta');
    const text = downloadTerminalMeta(d);
    if (meta.textContent !== text) meta.textContent = text;
  }
}

// Match canonically equivalent Unicode text without altering displayed names
// or stripping accents. Normalize again after locale-sensitive case mapping.
function downloadSearchText(value) {
  return value.normalize('NFC').toLocaleLowerCase(SULTAN_LANG).normalize('NFC');
}

function drawDownloads(container) {
  if (panelName !== 'downloads') return;
  let body = container.querySelector('.download-list');
  if (!body) {
    drawer.classList.add('download-page');
    panelCleanup = () => {
      drawer.classList.remove('download-page');
      // In-flight actions can retain their old row/button until IPC settles.
      // Detach all rows so one pending action cannot retain the entire list.
      body.replaceChildren();
    };
    const search = el('input', { type: 'search', className: 'field', placeholder: T('Search ').trim() });
    search.setAttribute('aria-label', T('Search ').trim());
    let unfilteredTop;
    search.addEventListener('input', () => {
      const filtering = !!search.value.trim();
      if (filtering && unfilteredTop === undefined) unfilteredTop = container.scrollTop;
      renderDownloads(container);
      if (!filtering && unfilteredTop !== undefined) {
        container.scrollTop = unfilteredTop;
        unfilteredTop = undefined;
      }
    });
    body = el('div', { className: 'download-list' });
    container.append(el('div', { className: 'hint', textContent: T('This session’s downloads. The list is forgotten when you lock; the files stay where you saved them (private videos stay in Private videos).') }), search, body);
    search.focus();
  }
  const query = downloadSearchText(container.querySelector('input[type=search]').value.trim());
  const items = [...downloadsList.values()].map(downloadDisplayRecord)
    .filter(d => !query || [d.name, d.filename, d.pageTitle, d.title].some(value =>
      typeof value === 'string' && downloadSearchText(value).includes(query)))
    .sort((a, b) => b.started - a.started || b.id - a.id);
  const rows = [...body.querySelectorAll('.dl')];
  // Byte updates must not detach the button a keyboard user is pressing.
  const layoutKey = d => JSON.stringify([d.id, !!d.path, d.name, d.state, !!d.paused, !!d.private, !!d.stream, !!d.retryable, !!d.canOpenAfter, d.started, d.check || '', !!d.incomplete]);
  if (items.length && items.length === rows.length && items.every((d, i) => rows[i].dataset.layout === layoutKey(d))) {
    items.forEach((d, i) => refreshDownloadRow(rows[i], d));
    return;
  }
  const focused = body.contains(document.activeElement) ? document.activeElement : null;
  const previous = focused?.closest('.dl')?.dataset.download;
  const action = focused?.dataset.action;
  let nextFocus;
  const oldRows = new Map(rows.map(row => [row.dataset.layout, row]));
  const scroll = container.scrollTop;
  const children = [];
  const headings = new Map([...body.querySelectorAll('.section-title')].map(node => [node.textContent, node]));
  if (!items.length) children.push(!query && mode === 'real'
    ? panelEmpty('downloads', T('No downloads yet.'), null, true)
    : el('div', { className: query ? 'empty quiet-empty quiet-empty--search' : 'empty', role: 'status', textContent: query ? T('No matches.') : T('No downloads yet.') }));
  if (items.some((d) => d.state !== 'progressing')) {
    const clear = el('button', { className: 'btn ghost small', textContent: T('Clear finished') });
    if (focused && !previous) nextFocus = clear;
    bindDownloadAction(clear, 'clear', () => clearFinishedDownloads(items));
    children.push(el('div', { className: 'row end' }, clear));
  }
  let day;
  for (const d of items) {
    const label = downloadDate.format(d.started);
    if (day !== label) {
      day = label;
      children.push(headings.get(label) || el('h3', { className: 'section-title', textContent: label }));
    }
    const same = oldRows.get(layoutKey(d));
    if (same) {
      refreshDownloadRow(same, d);
      children.push(same);
      if (focused && same.contains(focused)) nextFocus = focused;
      continue;
    }
    const acts = el('div', { className: 'acts' });
    const act = (label, action, ghost = true) => {
      const b = el('button', { className: 'btn small' + (ghost ? ' ghost' : ''), textContent: T(label) });
      b.dataset.action = action === 'resume' ? 'pause' : action;
      bindDownloadAction(b, d.id + '-' + b.dataset.action, async () => {
        const ok = action === 'forget' ? await forgetFinishedDownload(d.id) : await window.sultan.downloadAction(d.id, action);
        if (!ok) return toast(T('Not available.'));
        if (action === 'delete') downloadsList.delete(d.id);
        if (action === 'keep') { const now = downloadsList.get(d.id); if (now) now.check = 'kept'; }
        if (['forget', 'delete', 'keep'].includes(action)) {
          refreshBadge();
          if (panelName === 'downloads') panelRedraw();
        }
      });
      acts.append(b);
      return b;
    };
    if (d.state === 'progressing') { act(d.paused ? 'Resume' : 'Pause', d.paused ? 'resume' : 'pause'); act('Cancel', 'cancel'); }
    if (d.state === 'progressing' && d.canOpenAfter && !d.private) {
      const option = el('input', { type:'checkbox', checked:!!d.openAfter });
      option.dataset.action = 'open-after';
      option.onchange = async () => {
        if (!option.isConnected || pendingOpenChoices.has(d.id)) return;
        const enabled = option.checked;
        pendingOpenChoices.set(d.id, enabled);
        // Disabling a focused checkbox otherwise sends keyboard focus to the document.
        if (document.activeElement === option) row.focus({ preventScroll: true });
        option.disabled = true;
        downloadRowValues.delete(row);
        try {
          if (!await window.sultan.downloadAction(d.id, enabled ? 'open-after' : 'cancel-open')) throw Error();
          const latest = downloadsList.get(d.id);
          if (latest?.state === 'progressing' && latest.canOpenAfter && !latest.private) latest.openAfter = enabled;
        } catch { toast(T('Not available.')); }
        finally {
          pendingOpenChoices.delete(d.id);
          if (panelName === 'downloads') panelRedraw();
        }
      };
      acts.append(el('label', {}, option, ' ', T('Open when finished')));
    }
    if (d.state === 'completed' && d.private) {
      const b = el('button', { className: 'btn small', textContent: T('Private videos') });
      b.dataset.action = 'private';
      b.addEventListener('click', () => togglePanel('videos', 'Private videos', renderVideos));
      acts.append(b);
    } else if (d.state === 'completed') {
      if (d.check === 'threat') { act('Delete', 'delete', false); act('Keep at my own risk', 'keep'); }
      else if (d.check !== 'checking') act('Open', 'open', false);
      act('Show in folder', 'show');
    }
    if (d.retryable && !d.private && !d.stream && ['cancelled', 'failed', 'interrupted'].includes(d.state))
      act('Try again', 'retry', false);
    let forget = '';
    if (d.state !== 'progressing') {
      forget = act('Remove from list', 'forget');
      forget.className = 'nav-btn dl-forget'; forget.dataset.icon = 'true'; forget.title = forget.textContent;
      forget.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    }
    const name = el('div', { className: 'name', id: 'download-name-' + d.id, textContent: d.name, dir: 'auto', translate: false });
    const row = el('div', { className: 'dl', role: 'group', tabIndex: -1 },
      name,
      el('div', { className: 'meta' + (d.state === 'interrupted' || d.state === 'cancelled' || d.check === 'threat' || d.check === 'kept' ? ' bad' : ''), textContent: '' }),
      d.state === 'progressing' ? el('div', { className: 'prog', role: 'progressbar' }, el('i')) : '', acts, forget);
    if (d.state === 'completed' && !d.private && d.path && !['checking', 'threat'].includes(d.check)) {
      name.draggable = true;
      name.addEventListener('dragstart', event => {
        event.preventDefault();
        window.sultan.downloadAction(d.id, 'drag').catch(() => false).then(ok => { if (!ok) toast(T('Not available.')); });
      });
    }
    row.setAttribute('aria-labelledby', name.id);
    row.querySelector('.prog')?.setAttribute('aria-labelledby', name.id);
    row.dataset.download = String(d.id);
    row.dataset.layout = layoutKey(d);
    refreshDownloadRow(row, d);
    children.push(row);
    // On completion, do not move focus from Cancel to Open or Remove.
    if (previous === row.dataset.download) nextFocus = [...acts.querySelectorAll('[data-action]')].find(b => b.dataset.action === action) || row;
  }
  // Remove only obsolete nodes, then insert only nodes whose position changed.
  // Keeping surviving rows attached preserves keyboard focus and avoids
  // rebuilding the whole list when one transfer finishes.
  const keep = new Set(children);
  for (const node of [...body.children]) if (!keep.has(node)) node.remove();
  let cursor = body.firstElementChild;
  for (const node of children) {
    if (node === cursor) cursor = cursor.nextElementSibling;
    else body.insertBefore(node, cursor);
  }
  if (focused) {
    const target = nextFocus || container.querySelector('input');
    if (document.activeElement !== target) target.focus({ preventScroll: true });
  }
  container.scrollTop = scroll;
}
