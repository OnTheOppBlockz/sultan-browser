/* ====================== Sultan Control ====================== */

// A ring gauge (270° arc) like a gaming dashboard
function gauge(label) {
  const R = 46;
  const C = 2 * Math.PI * R;
  const ARC = C * 0.75;
  const wrap = el('div', { className: 'ctl-tile' });
  const g = el('div', { className: 'gauge' });
  g.innerHTML = `<svg viewBox="0 0 112 112"><circle class="track" cx="56" cy="56" r="${R}" stroke-dasharray="${ARC} ${C}"/><circle class="bar" cx="56" cy="56" r="${R}" stroke-dasharray="${ARC} ${C}" stroke-dashoffset="${ARC}"/></svg>`;
  const v = el('div', { className: 'v', textContent: '–' });
  const u = el('div', { className: 'u' });
  g.append(el('div', { className: 'read' }, v, u));
  // a live line of the last minute, like the graphs in Sultan Control
  const spark = el('div', { className: 'spark' });
  spark.innerHTML = '<svg viewBox="0 0 100 24" preserveAspectRatio="none"><path class="area" d=""/><path class="line" d=""/></svg>';
  const line = spark.querySelector('.line'), area = spark.querySelector('.area');
  const pts = [];
  wrap.append(g, el('div', { className: 'k', textContent: label }), spark);
  const bar = g.querySelector('.bar');
  return {
    node: wrap, v, u,
    set(fraction) {
      const f = Math.max(0, Math.min(1, fraction));
      bar.style.strokeDashoffset = String(ARC * (1 - f));
      wrap.classList.toggle('high', f >= 0.85);
      pts.push(f); if (pts.length > 40) pts.shift();
      const step = 100 / 39;
      const d = pts.map((p, i) => (i ? 'L' : 'M') + (100 - (pts.length - 1 - i) * step).toFixed(1) + ' ' + (23 - p * 22).toFixed(1)).join(' ');
      line.setAttribute('d', d);
      area.setAttribute('d', d ? d + ' L100 24 L' + (100 - (pts.length - 1) * step).toFixed(1) + ' 24 Z' : '');
    },
  };
}

// A limiter card like GX Control's: name, an on/off switch, a level, and what it does
const limiterLast = {};
function limiter(name, hint, options, key) {
  const sel = el('select', { ariaLabel: T(name) });
  for (const [value, text] of options) sel.append(el('option', { value, textContent: text, selected: settings[key] === value }));
  const sw = el('input', { type: 'checkbox', className: 'sw lim-sw', checked: !!settings[key] });
  sw.setAttribute('aria-label', T(name));
  const card = el('div', { className: 'limiter' + (settings[key] ? ' on' : '') });
  const sync = () => { card.classList.toggle('on', !!settings[key]); sw.checked = !!settings[key]; sel.value = String(settings[key] || 0); };
  sel.addEventListener('change', async () => { await saveSetting({ [key]: Number(sel.value) }); sync(); sound('click'); });
  sw.addEventListener('change', async () => {
    if (sw.checked) {
      const fallback = Number((options.find(([v]) => v) || [0])[0]);
      await saveSetting({ [key]: limiterLast[key] || (options[2] ? Number(options[2][0]) : fallback) });
    } else { if (settings[key]) limiterLast[key] = settings[key]; await saveSetting({ [key]: 0 }); }
    sync();
  });
  card.append(el('div', { className: 'top-line' }, el('div', { className: 'name', textContent: name }), sel, sw), el('div', { className: 'hint', textContent: hint }));
  return card;
}

const fmtMB = (mb) => (mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : mb > 0 && mb < 1 ? (mb * 1024 < 1 ? '1 KB' : Math.round(mb * 1024) + ' KB') : Math.round(mb) + ' MB');

// Cleaner, like GX Cleaner: pick what to clear, one click
function cleanerSection() {
  const opts = [['cache', 'Cache (pictures and files sites stored)', true], ['cookies', 'Cookies and sign-ins (signs you out)', false],
    ['storage', 'Site storage (sites\u2019 own saved data)', false], ['history', 'History', false], ['downloads', 'Downloads', false], ['closed', 'Recently closed tabs', true]];
  const boxes = {};
  const rows = opts.map(([key, label, on]) => {
    const box = el('input', { type: 'checkbox', className: 'sw', checked: on });
    box.dataset.clean = key;
    box.setAttribute('aria-label', T(label));
    boxes[key] = box;
    return el('label', { className: 'row' }, el('div', { className: 'label', textContent: label }), box);
  });
  const btn = el('button', { className: 'btn', textContent: 'Clean' });
  const note = el('div', { className: 'hint' });
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    const pick = Object.fromEntries(Object.entries(boxes).map(([k, b]) => [k, b.checked]));
    if (!Object.values(pick).some(Boolean)) { note.textContent = 'Choose something to clean.'; return; }
    btn.disabled = true;
    try {
      if (!await window.sultan.cleanerRun(pick)) throw Error();
      if (pick.history) { history.length = 0; keepHistorySoon(); }
      if (pick.closed) clearRecentlyClosed();
      if (pick.downloads) await clearFinishedDownloads();
      note.textContent = 'Cleaned. Your favorites, saved logins and private videos are untouched.';
      sound('open');
    } catch { note.textContent = 'Couldn\u2019t clean right now.'; } finally { btn.disabled = false; }
  });
  return el('div', { className: 'cleaner' }, el('div', { className: 'section-title', textContent: 'Cleaner' }), ...rows, el('div', { className: 'row' }, note, btn));
}

// All consumers share only the currently pending sample, including after a
// drawer is closed and reopened. No result is cached after settlement.
let controlStatsPending = null;
function controlStatsOnce() {
  if (!controlStatsPending) {
    controlStatsPending = window.sultan.controlStats().finally(() => { controlStatsPending = null; });
  }
  return controlStatsPending;
}
function controlCheckOnce(check) {
  let running = false;
  return async () => {
    if (running) return;
    running = true;
    try { await check(); } catch { /* next tick may recover */ }
    finally { running = false; }
  };
}

function renderControl(body) {
  body.replaceChildren();
  const cpu = gauge('CPU');
  const ram = gauge('Memory');
  const list = el('div');
  body.append(
    el('div', { className: 'hint', textContent: 'Live use of Sultan on this PC. Set limits, and put tabs you aren’t using to sleep.' }),
    el('div', { className: 'gauges' }, cpu.node, ram.node),
    el('div', { className: 'section-title', textContent: 'Hot tabs' }),
    list,
    limiter('RAM limiter', 'When Sultan uses more than this, the tabs you used least recently go to sleep (never the one you’re watching, never one playing sound).',
      [[0, 'Off'], [1024, '1 GB'], [2048, '2 GB'], [3072, '3 GB'], [4096, '4 GB'], [6144, '6 GB']], 'ramLimitMB'),
    limiter('CPU limiter', 'When Sultan keeps using more of the processor than this, the busiest tab in the background goes to sleep (never the one you\u2019re watching, never one playing sound).',
      [[0, 'Off'], [25, '25%'], [50, '50%'], [75, '75%']], 'cpuLimit'),
    limiter('Network limiter', 'Caps download and upload speed for every tab.',
      [[0, 'Off'], [1, '1 Mbit/s'], [5, '5 Mbit/s'], [10, '10 Mbit/s'], [25, '25 Mbit/s']], 'netLimit'),
    limiter('Tab sleep', 'Tabs you haven’t looked at for this long are unloaded to save memory.',
      [[0, 'Never'], [5, '5 minutes'], [10, '10 minutes'], [30, '30 minutes']], 'autoSleepMinutes'),
    cleanerSection(),
  );

  let busy = false, disposed = false, pointerInside = false;
  list.addEventListener('pointerenter', () => { pointerInside = true; });
  list.addEventListener('pointerleave', () => { pointerInside = false; refresh(); });
  const rowViews = new Map();
  const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  async function refresh() {
    if (busy || disposed) return;
    busy = true;
    try {
      const stats = await controlStatsOnce();
      if (!stats || disposed || !list.isConnected) return;
      const cpuPct = Math.min(100, stats.cpu / Math.max(1, stats.cores));
      text(cpu.v, (Math.round(cpuPct * 10) / 10) + '%');
      text(cpu.u, stats.cores + ' ' + T('cores'));
      cpu.set(cpuPct / 100);
      const limit = settings.ramLimitMB || stats.totalMemMB;
      text(ram.v, fmtMB(stats.memMB));
      text(ram.u, settings.ramLimitMB ? '/ ' + fmtMB(settings.ramLimitMB) : '/ ' + fmtMB(stats.totalMemMB));
      ram.set(stats.memMB / limit);
      const byId = new Map(stats.tabs.map((x) => [x.id, x]));
      const rows = tabs.map((t) => {
        let id = -1;
        try { id = t.view.getWebContentsId(); } catch { /* not ready */ }
        return { t, st: byId.get(id) || { memMB: 0, cpu: 0 } };
      }).sort((x, y) => (y.st.cpu * 20 + y.st.memMB) - (x.st.cpu * 20 + x.st.memMB)); // hottest first: CPU weighs most, like GX's Hot Tabs Killer
      const scroll = body.scrollTop;
      const focused = document.activeElement;
      const hadFocus = list.contains(focused);
      const live = new Set(rows.map(({ t }) => t));
      for (const [t, view] of rowViews) {
        if (!live.has(t)) {
          // A disappearing row above the pointer must not shift another
          // tab's Close button under it. Remove on pointer exit instead.
          if (pointerInside) {
            view.closeBtn.disabled = view.sleepBtn.disabled = true;
            view.row.setAttribute('aria-disabled', 'true');
          } else { view.row.remove(); rowViews.delete(t); }
        }
      }
      rows.forEach(({ t, st }, i) => {
        let view = rowViews.get(t);
        if (!view) {
          const sleepBtn = el('button', { className: 'btn ghost small' });
          sleepBtn.addEventListener('click', () => { if (!tabs.includes(t)) return; sleepTab(t); refresh(); });
          const closeBtn = el('button', { className: 'nav-btn', title: T('Close') });
          closeBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
          closeBtn.addEventListener('click', () => { if (!tabs.includes(t)) return; closeTab(t.id); refresh(); });
          const name = el('div', { className: 'name', translate: false }), num = el('div', { className: 'num' });
          const row = el('div', { className: 'ctl-tab', tabIndex: -1 }, el('div', { className: 'info' }, name, num), sleepBtn, closeBtn);
          rowViews.set(t, view = { row, name, num, sleepBtn, closeBtn });
          if (pointerInside) list.append(row); // new arrivals cannot move existing targets
        }
        const current = t.id === activeId;
        const visible = current || (splitPair && splitPair.includes(t.id) && splitPair.includes(activeId));
        const hot = !t.sleeping && (st.cpu >= 25 || st.memMB >= 700);
        const cpuNow = Math.round(st.cpu / Math.max(1, stats.cores) * 10) / 10;
        if (view.row.classList.contains('hot') !== hot) view.row.classList.toggle('hot', hot);
        if (view.name.classList.contains('current') !== current) view.name.classList.toggle('current', current);
        text(view.name, (current ? '● ' : '') + (t.title || T('New tab')));
        text(view.num, t.sleeping ? 'asleep' : cpuNow + '% CPU · ' + st.memMB + ' MB');
        text(view.sleepBtn, t.sleeping ? 'Asleep' : 'Sleep');
        const disabled = !!(t.sleeping || visible);
        if (view.sleepBtn.disabled !== disabled) view.sleepBtn.disabled = disabled;
        // Don't detach a row on an unchanged poll; move only if its rank changed.
        if (!pointerInside && list.children[i] !== view.row) list.insertBefore(view.row, list.children[i] || null);
      });
      if (hadFocus && (!list.contains(document.activeElement) || focused.disabled)) {
        const fallback = focused.isConnected && !focused.disabled ? focused :
          [...rowViews.values()].find(view => view.row.contains(focused))?.row || document.getElementById('drawer-close');
        fallback?.focus({ preventScroll: true });
      }
      body.scrollTop = scroll;
    } catch { /* Keep the last good sample if the poll fails. */ }
    finally { busy = false; }
  }
  refresh();
  const timer = setInterval(refresh, 1500);
  panelCleanup = () => { disposed = true; clearInterval(timer); rowViews.clear(); };
}

document.getElementById('btn-control').addEventListener('click', () => togglePanel('control', 'Sultan Control', renderControl));

// The tab that's been out of sight longest, which isn't playing sound
function sleepCandidate() {
  let pick = null;
  for (const t of tabs) {
    if (t.sleeping || t.id === activeId || (splitPair && splitPair.includes(t.id) && splitPair.includes(activeId)) || !/^https?:/.test(safeUrl(t.view))) continue;
    let audible = false;
    try { audible = t.view.isCurrentlyAudible(); } catch { /* ignore */ }
    if (!audible && (!pick || t.lastActive < pick.lastActive)) pick = t;
  }
  return pick;
}

// Auto-sleep: unload tabs that have been idle for the chosen time
setInterval(() => {
  const minutes = settings.autoSleepMinutes;
  if (!minutes) return;
  for (const t of tabs) {
    if (t.sleeping || t.id === activeId || Date.now() - t.lastActive < minutes * 60000) continue;
    let audible = false;
    try { audible = t.view.isCurrentlyAudible(); } catch { /* ignore */ }
    if (!audible) sleepTab(t);
  }
}, 30000);

// RAM limiter: one tab at a time goes to sleep while Sultan is over the limit
async function ramCheck() {
  const limit = settings.ramLimitMB;
  if (!limit) return;
  const stats = await controlStatsOnce();
  if (!stats || settings.ramLimitMB !== limit || stats.memMB <= limit) return;
  const t = sleepCandidate();
  if (t && sleepTab(t)) toast('RAM limiter put “' + (t.title || 'a tab') + '” to sleep');
}
setInterval(controlCheckOnce(ramCheck), 15000);

// CPU limiter (like GX's): while Sultan keeps using more of the processor than you allow, the busiest
// background tab goes to sleep (never the one you're watching or one playing sound)
let cpuOver = 0;
async function cpuCheck() {
  const limit = settings.cpuLimit;
  if (!limit) { cpuOver = 0; return; }
  const stats = await controlStatsOnce();
  if (settings.cpuLimit !== limit) { cpuOver = 0; return; }
  if (!stats) return;
  const pct = stats.cpu / Math.max(1, stats.cores);
  if (pct <= limit) { cpuOver = 0; return; }
  if (++cpuOver < 2) return; // over the limit twice in a row, not just a spike
  cpuOver = 0;
  const byId = new Map(stats.tabs.map((x) => [x.id, x.cpu]));
  let pick = null, most = 0;
  for (const t of tabs) {
    if (t.sleeping || t.id === activeId || (splitPair && splitPair.includes(t.id) && splitPair.includes(activeId)) || !/^https?:/.test(safeUrl(t.view))) continue;
    let audible = false, id = -1;
    try { audible = t.view.isCurrentlyAudible(); id = t.view.getWebContentsId(); } catch { /* ignore */ }
    const c = byId.get(id) || 0;
    if (!audible && c > most) { most = c; pick = t; }
  }
  if (pick && most >= 5 && sleepTab(pick)) toast('CPU limiter put \u201c' + (pick.title || 'a tab') + '\u201d to sleep');
}
setInterval(controlCheckOnce(cpuCheck), 10000);
