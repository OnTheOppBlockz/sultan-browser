// Display the committed guest URL, never an address being edited or the
// destination printed on a local error page.
const siteButton = document.getElementById('url-lock');
const sitePanel = document.getElementById('site-info');
let siteContext = null;

function closeSiteInfo() {
  siteContext = null;
  if (sitePanel.matches(':popover-open')) sitePanel.hidePopover();
}

function updateSiteCounter() {
  const ctx = siteContext;
  if (!ctx?.counter) return;
  let n;
  try { n = blockedCounts[ctx.view.getWebContentsId()]; } catch { /* guest gone */ }
  ctx.counter.hidden = !Number.isSafeInteger(n) || n < 0;
  ctx.counter.lastElementChild.textContent = ctx.counter.hidden ? '' : n.toLocaleString();
}

function positionSiteInfo() {
  const anchor = siteButton.getBoundingClientRect();
  // The popover is outside the zoomed toolbar. Its anchor uses viewport pixels.
  const scale = Number(getComputedStyle(document.documentElement).getPropertyValue('--shell-scale')) || 1;
  const width = Math.min(380 * scale, window.innerWidth - 16);
  const top = Math.max(8, Math.min(anchor.bottom + 5, window.innerHeight - 110 * scale - 8));
  const edge = document.documentElement.dir === 'rtl' ? anchor.right - width : anchor.left;
  sitePanel.style.zoom = String(scale);
  sitePanel.style.width = width / scale + 'px';
  sitePanel.style.top = top / scale + 'px';
  sitePanel.style.left = Math.max(8, Math.min(edge, window.innerWidth - width - 8)) / scale + 'px';
  sitePanel.style.maxHeight = (window.innerHeight - top - 8) / scale + 'px';
}

// Show the committed web origin, including scheme and non-default port.
// Paths and queries are not needed to identify the site.
function siteOrigin(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? { origin: u.origin, host: u.hostname, https: u.protocol === 'https:' } : null;
  } catch { return null; }
}

function renderSiteInfo() {
  const tab = current();
  const view = tab?.view;
  const url = safeUrl(view);
  const ctx = siteContext = { tab, view };
  const unreached = !!failedPage(url);
  const site = !unreached && !tab?.sleeping ? siteOrigin(url) : null;
  const host = site?.host || '';
  const secure = !!site?.https;
  const message = unreached ? 'Can’t reach this page' : host ? (secure ? 'Checking connection…' : 'This site has no secure connection') : 'Local page';
  const heading = el('h3', { className: 'notranslate', dir: 'ltr', textContent: site?.origin || T('Site information') });
  heading.style.overflowWrap = 'anywhere';
  const state = el('div', { className: 'site-state ' + (host && !secure ? 'http' : ''), textContent: T(message) });
  const close = el('button', { type: 'button', className: 'nav-btn', title: T('Close (Esc)'), autofocus: true });
  close.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  close.onclick = () => { closeSiteInfo(); siteButton.focus(); };
  sitePanel.replaceChildren(el('div', { className: 'site-head' }, heading, close), state);
  positionSiteInfo();
  if (!host) return;
  const sameView = () => ctx === siteContext && current() === tab && view === tab.view &&
    !tab.sleeping && siteOrigin(safeUrl(view))?.origin === site.origin;
  const reason = el('div', { className: 'hint', textContent: T(secure ? 'HTTPS' : 'HTTP — not encrypted') });
  sitePanel.append(reason);
  if (secure) {
    const unknown = () => { if (sameView()) state.textContent = T('Connection status unavailable'); };
    if (typeof window.sultan.ownCertificate !== 'function') unknown();
    else Promise.resolve().then(() => window.sultan.ownCertificate(url)).then(own => {
      if (!sameView()) return;
      if (typeof own !== 'boolean') { unknown(); return; }
      state.className = 'site-state ' + (own ? 'http' : 'https');
      state.textContent = T(own ? 'Encrypted, but not verified' : 'HTTPS connection');
      reason.textContent = T(own ? 'Certificate exception for this site' : 'No certificate exception reported');
    }, unknown);
  }
  if (mode === 'real') {
    const own = workspaces.some(w => w.id === tab.ws && w.own === true);
    sitePanel.append(el('div', { className: 'hint', textContent: T(own ? 'Own sign-ins' : 'Shared sign-ins') }));
  }

  addSiteZoom(ctx);
  ctx.counter = el('div', { className: 'row' }, el('span', { textContent: T('Ads and trackers blocked') }), el('strong'));
  sitePanel.append(ctx.counter);
  updateSiteCounter();
  // This is the existing key used by both permission and blocking bridges.
  const key = host.toLowerCase().replace(/^www\./, '');
  const blocking = el('div', { className: 'hint site-blocking-status', textContent: T(settings.adblock ? 'Ad & tracker blocker: on' : 'Ad & tracker blocker: off') });
  sitePanel.append(blocking);
  if (mode !== 'real' || !key || key.length > 120) return;
  const valid = () => sameView() && hostOfTab(tab) === host && mode === 'real';
  const status = el('div', { className: 'hint' });
  status.setAttribute('role', 'status');
  const controls = el('div');
  sitePanel.append(controls, status);
  const failed = () => { if (valid()) status.textContent = T('Could not save'); };

  if (settings.adblock) {
    let paused;
    const pause = el('button', { type: 'button', className: 'btn small ghost site-blocking', disabled: true, textContent: T('Try this site without blocking') });
    blocking.textContent = T('Loading…');
    controls.append(el('div', { className: 'row' }, pause));
    window.sultan.adblockSiteGet(host).then(value => {
      if (!valid()) return;
      if (typeof value !== 'boolean') throw new Error('Unavailable');
      paused = value;
      blocking.textContent = paused ? T('Ad & tracker blocker: paused on ') + host : T('Ad & tracker blocker: on');
      pause.textContent = T(paused ? 'Turn blocking back on here' : 'Try this site without blocking');
      pause.disabled = false;
    }).catch(() => { if (valid()) blocking.textContent = status.textContent = T('Failed'); });
    pause.onclick = async () => {
      if (!valid() || pause.disabled || typeof paused !== 'boolean') return;
      const desired = !paused;
      pause.disabled = true;
      status.textContent = '';
      try {
        const value = await window.sultan.adblockSite(host, desired);
        if (value !== desired) throw new Error('Rejected');
        if (valid()) {
          closeSiteInfo();
          updateShield();
          view.reload();
        }
      } catch {
        failed();
      } finally { pause.disabled = false; }
    };
  }

  const permissions = el('div', { className: 'site-perms' });
  const loading = el('div', { className: 'hint', textContent: T('Loading…') });
  controls.append(el('h4', { textContent: T('Site permissions') }), permissions, loading);
  window.sultan.permList().then(list => {
    if (!valid()) return;
    const saved = list.find(entry => entry.site === key)?.perms || {};
    for (const [kind, label] of Object.entries(PERM_NAMES)) {
      let previous = saved[kind] || '';
      const select = el('select', { ariaLabel: T(label) });
      select.dataset.permission = kind;
      for (const [value, text] of [['', 'Default'], ['allow', 'Allow'], ['block', 'Block']]) {
        select.append(el('option', { value, textContent: T(text), selected: previous === value }));
      }
      select.onchange = async () => {
        if (!valid()) return;
        const hadFocus = document.activeElement === select;
        select.disabled = true;
        status.textContent = '';
        const value = select.value;
        try {
          if (!await window.sultan.permSet(key, kind, value)) throw new Error('Rejected');
          previous = value;
        } catch { select.value = previous; failed(); }
        finally {
          select.disabled = false;
          // Disabling a focused select sends focus to the body. Respect a later Tab or Escape.
          if (hadFocus && valid() && document.hasFocus() && document.activeElement === document.body) select.focus();
        }
      };
      permissions.append(el('label', { className: 'row' }, el('span', { textContent: T(label) }), select));
    }
    loading.remove();
  }).catch(() => { if (valid()) loading.textContent = T('Failed'); });
}

sitePanel.addEventListener('beforetoggle', event => {
  const opening = event.newState === 'open';
  siteButton.setAttribute('aria-expanded', String(opening));
  if (opening) renderSiteInfo();
  else siteContext = null;
});
window.addEventListener('resize', () => { if (siteContext) positionSiteInfo(); });

// These controls and the three shortcuts use the same scale and persistence.
function addSiteZoom(ctx) {
  const now = pageZoom(ctx.view);
  if (now == null) return;
  const label = T('Zoom ').trim();
  const scale = el('output', { ariaLabel: label });
  const button = (direction, text, key) => {
    const title = direction === 0 ? T('Reset') : label + ' ' + text;
    const b = el('button', { type: 'button', className: 'btn small ghost', textContent: text,
      title: title + ' (' + key + ')', ariaLabel: title });
    b.onclick = () => { if (ctx === siteContext && current() === ctx.tab) zoom(direction); };
    return b;
  };
  const lower = button(-1, '−', 'Ctrl+−');
  const higher = button(1, '+', 'Ctrl++');
  const reset = button(0, T('Reset'), 'Ctrl+0');
  ctx.updateZoom = n => {
    scale.textContent = Math.round(n * 100) + '%';
    lower.disabled = n <= ZOOM_STEPS[0];
    higher.disabled = n >= ZOOM_STEPS.at(-1);
    reset.disabled = Math.abs(n - 1) < 0.001;
  };
  ctx.updateZoom(now);
  sitePanel.append(el('div', { className: 'row site-zoom' },
    el('span', { textContent: label }), lower, scale, higher, reset));
}
