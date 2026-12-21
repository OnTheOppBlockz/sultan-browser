const downloadsList = new Map(); // id -> latest state (memory only)
const dlBadge = document.getElementById('dl-badge');

const downloadDate = new Intl.DateTimeFormat(SULTAN_LANG, { dateStyle: 'full' });
const downloadETA = new Intl.RelativeTimeFormat(SULTAN_LANG, { style: 'short' });
function downloadSize(bytes, rate = false) {
  const scale = bytes >= 1e9 ? 3 : bytes >= 1e6 ? 2 : bytes >= 1000 ? 1 : 0;
  const unit = ['byte', 'kilobyte', 'megabyte', 'gigabyte'][scale] + (rate ? '-per-second' : '');
  return new Intl.NumberFormat(SULTAN_LANG, { style: 'unit', unit, maximumFractionDigits: 1 }).format(bytes / 1000 ** scale);
}

async function clearFinishedDownloads(entries = [...downloadsList.values()]) {
  const finished = entries.filter(d => d.state !== 'progressing');
  const results = await Promise.allSettled(finished.map(async d => {
    if (!await window.sultan.downloadAction(d.id, 'forget')) throw Error();
    downloadsList.delete(d.id);
  }));
  if (panelName === 'downloads') panelRedraw();
  if (results.some(result => result.status === 'rejected')) throw Error();
}

async function runDownloadAction(button, run) {
  if (button.disabled) return;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = T('Loading…');
  try { await run(); }
  catch { toast(T('Not available.')); }
  finally {
    button.textContent = label;
    button.disabled = false;
  }
}

function updateDownloadProgress(row, d) {
  const bar = row.querySelector('.prog');
  const known = d.total > 0;
  const pct = known ? Math.max(0, Math.min(100, Math.round(100 * d.received / d.total))) : 0;
  bar.firstElementChild.style.width = pct + '%';
  if (known) bar.setAttribute('aria-valuenow', String(pct));
  else bar.removeAttribute('aria-valuenow');
  const details = [downloadSize(d.received) + (known ? ' / ' + downloadSize(d.total) + ' · ' + pct + '%' : '')];
  if (!d.paused && d.speed > 0) {
    details.push(downloadSize(d.speed, true));
    const seconds = Math.ceil((d.total - d.received) / d.speed);
    if (known && seconds > 0) details.push(downloadETA.format(seconds >= 60 ? Math.ceil(seconds / 60) : seconds, seconds >= 60 ? 'minute' : 'second'));
  }
  row.querySelector('.meta').textContent = (d.paused ? T('Paused · ') : '') + details.join(' · ');
}

function renderDownloads(container) {
  if (panelName !== 'downloads') return;
  let body = container.querySelector('.download-list');
  if (!body) {
    drawer.classList.add('download-page');
    panelCleanup = () => drawer.classList.remove('download-page');
    const search = el('input', { type: 'search', className: 'field', placeholder: T('Search ').trim() });
    search.addEventListener('input', () => renderDownloads(container));
    body = el('div', { className: 'download-list' });
    container.append(el('div', { className: 'hint', textContent: T('This session’s downloads. The list is forgotten when you lock; the files stay where you saved them (private videos stay in Private videos).') }), search, body);
    search.focus();
  }
  const query = container.querySelector('input').value.trim().toLocaleLowerCase(SULTAN_LANG);
  const items = [...downloadsList.values()].sort((a, b) => b.started - a.started || b.id - a.id).filter(d => d.name.toLocaleLowerCase(SULTAN_LANG).includes(query));
  const rows = [...body.querySelectorAll('.dl')];
  // Byte updates must not detach the button a keyboard user is pressing.
  const layoutKey = d => JSON.stringify([d.id, !!d.path, d.name, d.state, !!d.paused, !!d.private, !!d.retryable, d.started]);
  if (items.length && items.length === rows.length && items.every((d, i) => rows[i].dataset.layout === layoutKey(d))) {
    items.forEach((d, i) => { if (d.state === 'progressing') updateDownloadProgress(rows[i], d); });
    return;
  }
  const focused = body.contains(document.activeElement) ? document.activeElement : null;
  const previous = focused?.closest('.dl')?.dataset.download;
  const action = focused?.dataset.action;
  let nextFocus;
  body.replaceChildren();
  if (!items.length) body.append(el('div', { className: 'empty', role: 'status', textContent: query ? T('No matches.') : T('No downloads yet. Use the save-video button (Alt+D) on a page with a video.') }));
  if (items.some((d) => d.state !== 'progressing')) {
    const clear = el('button', { className: 'btn ghost small', textContent: T('Clear finished') });
    if (focused && !previous) nextFocus = clear;
    clear.addEventListener('click', () => runDownloadAction(clear, () => clearFinishedDownloads(items)));
    body.append(el('div', { className: 'row end' }, clear));
  }
  let day;
  for (const d of items) {
    const label = downloadDate.format(d.started);
    if (day !== label) body.append(el('h3', { className: 'section-title', textContent: day = label }));
    let meta = '';
    if (d.state === 'completed') meta = T('Done · ') + downloadSize(d.total || d.received);
    else if (d.state === 'cancelled') meta = T('Cancelled');
    else if (d.state !== 'progressing') meta = T('Failed');
    const acts = el('div', { className: 'acts' });
    const act = (label, action, ghost = true) => {
      const b = el('button', { className: 'btn small' + (ghost ? ' ghost' : ''), textContent: T(label) });
      b.dataset.action = action === 'resume' ? 'pause' : action;
      b.addEventListener('click', () => runDownloadAction(b, async () => {
        if (!await window.sultan.downloadAction(d.id, action)) return toast(T('Not available.'));
        if (action === 'forget') { downloadsList.delete(d.id); renderDownloads(container); }
      }));
      acts.append(b);
    };
    if (d.state === 'progressing') { act(d.paused ? 'Resume' : 'Pause', d.paused ? 'resume' : 'pause'); act('Cancel', 'cancel'); }
    if (d.state === 'completed' && d.private) {
      const b = el('button', { className: 'btn small', textContent: T('Private videos') });
      b.dataset.action = 'private';
      b.addEventListener('click', () => togglePanel('videos', 'Private videos', renderVideos));
      acts.append(b);
    } else if (d.state === 'completed') { act('Open', 'open', false); act('Show in folder', 'show'); }
    if (d.retryable) act('Try again', 'retry', false);
    if (d.state !== 'progressing') act('Remove from list', 'forget');
    const name = el('div', { className: 'name', id: 'download-name-' + body.childElementCount, textContent: d.name, translate: false });
    const row = el('div', { className: 'dl', role: 'group', tabIndex: -1 },
      name,
      el('div', { className: 'meta' + (d.state === 'interrupted' || d.state === 'cancelled' ? ' bad' : ''), textContent: meta }),
      d.state === 'progressing' ? el('div', { className: 'prog', role: 'progressbar' }, el('i')) : '', acts);
    if (d.state === 'completed' && !d.private && d.path) {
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
    if (d.state === 'progressing') updateDownloadProgress(row, d);
    body.append(row);
    // On completion, do not move focus from Cancel to Open or Remove.
    if (previous === row.dataset.download) nextFocus = [...acts.children].find(b => b.dataset.action === action) || row;
  }
  if (focused) (nextFocus || document.getElementById('drawer-close')).focus();
}

window.sultan.onDownload((d) => {
  if (d.state === 'completed' && downloadsList.get(d.id)?.state !== 'completed') sound('done');
  const previous = downloadsList.get(d.id);
  const now = Date.now();
  const elapsed = now - previous?.sampleTime;
  const sample = !previous || elapsed >= 500 || previous.paused !== d.paused;
  const speed = elapsed >= 500 && !previous?.paused ? (d.received - previous.sampleBytes) * 1000 / elapsed : previous?.speed;
  downloadsList.set(d.id, { ...d, name: d.path && !d.private ? d.path : d.name,
    started: d.started || previous?.started || now, speed: d.speed ?? speed,
    sampleTime: sample ? now : previous.sampleTime, sampleBytes: sample ? d.received : previous.sampleBytes });
  dlBadge.hidden = ![...downloadsList.values()].some((x) => x.state === 'progressing');
  if (panelName === 'downloads' && panelRedraw && !dlRedrawQueued) {
    dlRedrawQueued = true;
    requestAnimationFrame(() => { dlRedrawQueued = false; if (panelName === 'downloads' && panelRedraw) panelRedraw(); });
  }
});
let dlRedrawQueued = false;

document.getElementById('btn-downloads').addEventListener('click', () => togglePanel('downloads', T('Downloads'), renderDownloads));
