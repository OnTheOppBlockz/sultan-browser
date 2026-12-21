// Use calendar dates so the last seven days include today across DST changes.
function historyBounds(range, now = new Date()) {
  const day = offset => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime();
  if (range === 'today') return [day(0), day(1)];
  if (range === 'yesterday') return [day(-1), day(0)];
  if (range === 'week') return [day(-6), day(1)];
  return [-Infinity, Infinity];
}

function renderHistory(body) {
  drawer.classList.add('history-page');
  const filter = el('input', { className: 'field', type: 'search', placeholder: T('Search history') });
  const relative = new Intl.RelativeTimeFormat(SULTAN_LANG, { numeric: 'auto' });
  const date = new Intl.DateTimeFormat(SULTAN_LANG, { dateStyle: 'full' });
  const time = new Intl.DateTimeFormat(SULTAN_LANG, { timeStyle: 'short' });
  const count = new Intl.NumberFormat(SULTAN_LANG);
  const ranges = el('select', { ariaLabel: T('History') });
  for (const [value, label] of [['all', T('All')], ['today', relative.format(0, 'day')],
    ['yesterday', relative.format(-1, 'day')], ['week', T('Last 7 days')]]) {
    ranges.append(el('option', { value, textContent: label }));
  }
  const remove = el('button', { className: 'btn ghost small', textContent: T('Delete') });
  const status = el('div', { role: 'status', className: 'hint' });
  const list = el('div', { className: 'history-list' });
  const cancel = el('button', { className: 'btn ghost small', textContent: T('Cancel') });
  const confirm = el('button', { className: 'btn small', textContent: T('Delete') });
  const question = el('div', { className: 'label', id: 'history-question', translate: false });
  const bar = el('div', { className: 'row history-question', role: 'group', hidden: true }, question, cancel, confirm);
  bar.setAttribute('aria-labelledby', question.id);
  const controls = el('div', { className: 'history-controls' }, filter, ranges, remove);
  const hint = settings.keepHistory === false || mode !== 'real' ? T('Kept in memory only and wiped when you lock or close Sultan.') :
    T('Kept encrypted with your password. Settings > Keep history turns this off.');
  body.append(el('p', { className: 'hint', textContent: hint }), controls, status, bar, list);
  let shown = [], pending, opener, busy = false;
  function ask(entries, trigger) {
    if (busy || !entries.length) return;
    pending = new Set(entries);
    opener = trigger;
    const label = entries.length === 1 ? entries[0].url :
      [ranges.selectedOptions[0].textContent, filter.value.trim(), count.format(entries.length)].filter(Boolean).join(' · ');
    question.textContent = T('Delete') + ' · ' + label + '?';
    bar.hidden = false;
    list.inert = controls.inert = true;
    cancel.focus();
  }
  function dismiss() {
    bar.hidden = true;
    list.inert = controls.inert = false;
    pending = null;
    if (body.contains(opener)) opener.focus();
  }
  cancel.onclick = dismiss;
  bar.onkeydown = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!busy) dismiss(); }
  };
  remove.onclick = () => ask(shown, remove);
  confirm.onclick = async () => {
    if (!pending || busy) return;
    const targets = pending;
    busy = cancel.disabled = confirm.disabled = true;
    confirm.textContent = T('Loading…');
    try {
      if (mode === 'real' && settings.keepHistory !== false) {
        clearTimeout(historyTimer);
        const saved = await window.sultan.historyKeep(history.filter(item => !targets.has(item)));
        if (!saved) throw Error();
      }
      // A new visit to the same URL is a different object. Keep it.
      for (let i = history.length - 1; i >= 0; i--) if (targets.has(history[i])) history.splice(i, 1);
      if (bar.isConnected) { dismiss(); draw(); filter.focus(); }
    } catch {
      keepHistorySoon();
      if (bar.isConnected) { dismiss(); toast(T('Couldn’t clean right now.')); }
    } finally {
      busy = cancel.disabled = confirm.disabled = false;
      confirm.textContent = T('Delete');
    }
  };

  function draw() {
    if (pending) return;
    const [start, end] = historyBounds(ranges.value);
    const query = filter.value.trim().toLocaleLowerCase(SULTAN_LANG);
    shown = history.filter(h => h.at >= start && h.at < end && Number.isFinite(new Date(h.at).getTime()) &&
      (h.title + ' ' + h.url).toLocaleLowerCase(SULTAN_LANG).includes(query)).sort((a, b) => b.at - a.at);
    remove.disabled = !shown.length;
    remove.textContent = T('Delete') + ' (' + count.format(shown.length) + ')';
    status.textContent = shown.length ? T('History') + ' · ' + count.format(shown.length) :
      history.length ? T('No matches.') : T('History') + ' · 0';
    const fragment = document.createDocumentFragment();
    let day;
    for (const h of shown) {
      const label = date.format(h.at);
      if (day !== label) {
        day = label;
        fragment.append(el('h3', { className: 'section-title', textContent: day }));
      }
      const open = el('button', { className: 'open', title: h.url, translate: false }, letterTile(h.title, h.url),
        el('span', { className: 'txt' }, el('span', { textContent: h.title || h.url }),
          el('small', { textContent: time.format(h.at) + ' · ' + h.url })));
      open.onclick = () => {
        if (!/^https?:\/\//i.test(h.url)) return;
        const cur = current();
        if (cur && !cur.sleeping) go(cur.view, h.url); else newTab(h.url);
        closePanel();
      };
      const del = el('button', { className: 'btn ghost small', textContent: T('Delete'), ariaLabel: T('Delete') + ' · ' + h.url });
      del.onclick = () => ask([h], del);
      fragment.append(el('div', { className: 'hist' }, open, del));
    }
    list.replaceChildren(fragment);
  }
  filter.oninput = ranges.onchange = draw;
  panelCleanup = () => drawer.classList.remove('history-page');
  draw();
  filter.focus();
}

document.getElementById('btn-history').addEventListener('click', () => togglePanel('history', T('History'), renderHistory));
