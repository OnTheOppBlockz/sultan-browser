// The visible drawer may have been replaced while a deletion was saving.
let refreshOpenHistory = null;

// Rolling ranges use elapsed time, not local calendar boundaries.
function visibleHistoryBounds(range, now = new Date()) {
  const hours = range === 'hour' ? 1 : range === '24h' ? 24 : 0;
  if (!hours) return historyBounds(range, now);
  const end = now.getTime() + 1; // include visits recorded this millisecond
  return [now.getTime() - hours * 3600000, end];
}

// English uses the default Unicode case mapping. Avoid ICU locale resolution
// for every row in the two English interfaces; keep all other locales exact.
function historySearchText(visit, readable, locale) {
  const text = visit.title + ' ' + visit.url + ' ' + readable(visit.url);
  return locale === 'en-US' || locale === 'en-GB' ? text.toLowerCase() : text.toLocaleLowerCase(locale);
}

// Keep the original shared array and order, including visits arriving while a
// save is pending. Repeated splice shifts the surviving tail for every target.
function compactHistoryVisits(visits, targets) {
  let write = 0;
  for (const visit of visits) if (!targets.has(visit)) visits[write++] = visit;
  visits.length = write;
}

function drawHistory(body) {
  drawer.classList.add('history-page');
  const filter = el('input', { className: 'field', type: 'search', placeholder: T('Search history') });
  const relative = new Intl.RelativeTimeFormat(SULTAN_LANG, { numeric: 'auto' });
  const date = new Intl.DateTimeFormat(SULTAN_LANG, { dateStyle: 'full' });
  const time = new Intl.DateTimeFormat(SULTAN_LANG, { timeStyle: 'short' });
  const count = new Intl.NumberFormat(SULTAN_LANG);
  const ranges = el('select', { ariaLabel: T('History') });
  for (const [value, label] of [['all', T('All')], ['hour', T('Last hour')], ['24h', T('Last 24 hours')], ['today', relative.format(0, 'day')],
    ['yesterday', relative.format(-1, 'day')], ['week', T('Last 7 days')]]) {
    ranges.append(el('option', { value, textContent: label }));
  }
  const remove = el('button', { className: 'btn ghost small', textContent: T('Delete') });
  const status = el('div', { role: 'status', className: 'hint' });
  const list = el('div', { className: 'history-list' });
  const cancel = el('button', { className: 'btn ghost small', textContent: T('Cancel') });
  const confirm = el('button', { className: 'btn small', textContent: T('Delete') });
  // Deleting one visit also offers all visits to that site
  const whole = el('button', { className: 'btn ghost small', hidden: true, translate: false });
  const question = el('div', { className: 'label', id: 'history-question', translate: false });
  const bar = el('div', { className: 'row history-question', role: 'dialog', tabIndex: -1, hidden: true }, question, cancel, whole, confirm);
  // %20 and the like as people write them, unless a hidden sign in there could make the address look like another one
  const readable = (url) => { try { const u = decodeURI(url); return /[\p{C}\u2028\u2029]/u.test(u) ? url : u; } catch { return url; } };
  const siteOf = (h) => { try { return new URL(h.url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  bar.setAttribute('aria-labelledby', question.id);
  const controls = el('div', { className: 'history-controls' }, filter, ranges, remove);
  const hint = settings.keepHistory === false || mode !== 'real' ? T('Kept in memory only and wiped when you lock or close Sultan.') :
    T('Kept encrypted with your password. Settings > Keep history turns this off.');
  body.append(el('p', { className: 'hint', textContent: hint }), controls, status, bar, list);
  let shown = [], pending, opener, busy = false;
  function ask(entries, trigger) {
    if (pending || !entries.length) return;
    if (historyDeletion) return toast(T('Loading…'));
    pending = new Set(entries);
    opener = trigger;
    const one = trigger !== remove && entries.length === 1, site = one ? siteOf(entries[0]) : '';
    const all = site ? history.filter(h => siteOf(h) === site) : [];
    whole.hidden = all.length < 2;
    whole.textContent = T('Delete') + ' · ' + site + ' (' + count.format(all.length) + ')';
    whole.onclick = () => { if (busy || !pending) return; pending = new Set(all); confirm.click(); };
    const label = trigger.day ? trigger.day + ' · ' + count.format(entries.length) : one ? entries[0].url :
      [ranges.selectedOptions[0].textContent, filter.value.trim(), count.format(entries.length)].filter(Boolean).join(' · ');
    question.textContent = T('Delete') + ' · ' + label + '? ' + T('Cookies and open tabs stay unchanged.');
    bar.hidden = false;
    list.inert = controls.inert = true;
    cancel.focus();
  }
  function dismiss() {
    bar.hidden = true;
    list.inert = controls.inert = false;
    pending = null;
    (body.contains(opener) && !opener.disabled ? opener : filter).focus();
  }
  cancel.onclick = dismiss;
  bar.onkeydown = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!busy) dismiss(); }
    if (e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      const stops = [cancel, whole, confirm].filter(b => !b.hidden), at = stops.indexOf(document.activeElement);
      if (busy) bar.focus();
      else stops[at < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    }
  };
  remove.onclick = () => { draw(); ask(shown, remove); };
  confirm.onclick = async () => {
    if (!pending || busy) return;
    const targets = pending;
    busy = cancel.disabled = whole.disabled = confirm.disabled = true;
    bar.setAttribute('aria-busy', 'true');
    bar.focus();
    confirm.textContent = T('Loading…');
    try {
      if (mode === 'real' && settings.keepHistory !== false) {
        clearTimeout(historyTimer);
        historyDeletion = { changed: false };
        const saved = await window.sultan.historyKeep(history.filter(item => !targets.has(item)));
        if (!saved) throw Error();
      }
      // A new visit to the same URL is a different object. Keep it.
      compactHistoryVisits(history, targets);
      if (bar.isConnected) { dismiss(); draw(); filter.focus(); }
      else refreshOpenHistory?.();
    } catch {
      keepHistorySoon();
      if (bar.isConnected) { dismiss(); toast(T('Couldn’t clean right now.')); }
    } finally {
      const changed = historyDeletion?.changed;
      historyDeletion = null;
      if (changed) keepHistorySoon();
      busy = cancel.disabled = whole.disabled = confirm.disabled = false;
      bar.removeAttribute('aria-busy');
      confirm.textContent = T('Delete');
    }
  };

  // Reuse only rows in the previous view; the cache dies with the drawer.
  let previousRows = new Map();
  function draw() {
    // Filtering can update the list underneath the confirmation. The
    // question and its captured set of visits stay fixed until dismissed.
    const [start, end] = visibleHistoryBounds(ranges.value);
    const query = filter.value.trim().toLocaleLowerCase(SULTAN_LANG);
    shown = history.filter(h => h.at >= start && h.at < end && Number.isFinite(new Date(h.at).getTime()) &&
      (!query || historySearchText(h, readable, SULTAN_LANG).includes(query))).sort((a, b) => b.at - a.at);
    remove.disabled = !shown.length;
    remove.textContent = T('Delete') + ' (' + count.format(shown.length) + ')';
    status.textContent = shown.length ? T('History') + ' · ' + count.format(shown.length) :
      history.length ? T('No matches.') : T('History') + ' · 0';
    status.classList.toggle('quiet-empty', mode === 'real' && history.length > 0 && !shown.length);
    status.classList.toggle('quiet-empty--search', mode === 'real' && history.length > 0 && !shown.length);
    const fragment = document.createDocumentFragment();
    let day;
    // A sorted run of visits on the same local calendar day needs one date label.
    // Locale calendar formatting is considerably more expensive than comparing a day key.
    let lastDayKey, dayLabel;
    const labelOf = at => {
      const d = new Date(at);
      const key = d.getFullYear() + '/' + d.getMonth() + '/' + d.getDate();
      if (key !== lastDayKey) { lastDayKey = key; dayLabel = date.format(d); }
      return dayLabel;
    };
    const nextRows = new Map();
    for (const h of shown) {
      const old = previousRows.get(h);
      previousRows.delete(h); // even duplicate references get their own row
      const same = old && old.at === h.at && old.title === h.title && old.url === h.url;
      const label = same ? old.label : labelOf(h.at);
      if (day !== label) {
        day = label;
        const wipe = el('button', { className: 'btn ghost small', textContent: T('Delete'), ariaLabel: T('Delete') + ' · ' + day });
        wipe.day = day;
        wipe.onclick = () => ask(shown.filter(x => date.format(x.at) === wipe.day), wipe);
        fragment.append(el('div', { className: 'hist-day' }, el('h3', { className: 'section-title', textContent: day }), wipe));
      }
      if (same) {
        nextRows.set(h, old);
        fragment.append(old.row);
        continue;
      }
      const open = el('button', { className: 'open', title: h.url, translate: false }, letterTile(h.title, h.url),
        el('span', { className: 'txt' }, el('span', { textContent: h.title || h.url }),
          el('small', { textContent: time.format(h.at) + ' · ' + readable(h.url) })));
      bindSavedLink(open, h.url, () => {
        if (!/^https?:\/\//i.test(h.url)) return;
        const cur = current();
        if (cur && !cur.sleeping) go(cur.view, h.url); else newTab(h.url);
        closePanel();
      });
      const del = el('button', { className: 'btn ghost small', textContent: T('Delete'), ariaLabel: T('Delete') + ' · ' + h.url });
      del.onclick = () => ask([h], del);
      const row = el('div', { className: 'hist' }, open, del);
      nextRows.set(h, { row, at: h.at, title: h.title, url: h.url, label });
      fragment.append(row);
    }
    if (mode === 'real' && !history.length && !query && ranges.value === 'all') fragment.append(panelEmpty('history',
      settings.keepHistory === false ? T('Nothing yet. Pages you visit appear here until you lock Sultan.')
        : T('Nothing yet. Pages you visit appear here, kept encrypted with your password.')));
    previousRows = nextRows;
    list.replaceChildren(fragment);
  }
  filter.oninput = ranges.onchange = draw;
  const refresh = () => {
    if (!list.isConnected) return;
    const restoreFocus = list.contains(document.activeElement);
    draw();
    if (restoreFocus) filter.focus();
  };
  refreshOpenHistory = refresh;
  panelCleanup = () => {
    drawer.classList.remove('history-page');
    if (refreshOpenHistory === refresh) refreshOpenHistory = null;
    // A native deletion may still hold this drawer's closures. Release its
    // rendered rows now; the captured target set is sufficient to finish.
    previousRows.clear();
    shown = [];
    opener = null;
    pending = null;
    list.replaceChildren();
  };
  draw();
  filter.focus();
}
