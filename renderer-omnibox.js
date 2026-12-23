// Classic shell script: function declarations only. Loaded before renderer.js.
// Shared shell state and event registration remain in renderer.js.

function siteShortcut(text) {
  return mode === 'real' ? SultanSearch.shortcut(settings, text) : undefined;
}

function toUrl(input) {
  const text = input.trim();
  if (!text) return START_PAGE;
  const match = siteShortcut(text);
  if (match !== undefined) return match ? SultanSearch.url(match.provider, match.query) : null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) return text;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]|$)/i.test(text)) return 'http://' + text;
  if (!/\s/.test(text) && /\.[a-z]{2,}([/:?#]|$)/i.test(text)) return 'https://' + text;
  return SultanSearch.url(engine(), text);
}

// The menu and palette only register this command. Clipboard access begins
// inside the user's action and the destination is confirmed before navigation.
function pasteTarget(value) {
  const text = value.trim();
  if (!text || text.length > 8192) return null;
  const hostPort = /^(?:localhost|[\w.-]+\.[a-z]{2,}):\d+(?:[/?#]|$)/i.test(text);
  if (!hostPort && /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\/\//i.test(text)) return null;
  try {
    const target = toUrl(text);
    const url = new URL(target);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    // A configured search may have query parameters after the user's terms.
    // Show the actual destination host, including for site-specific shortcuts.
    const provider = engine();
    const search = text.startsWith('@') || target === provider.q + encodeURIComponent(text) + (provider.suffix || '');
    return { href: url.href, host: url.host, search };
  } catch { return null; }
}

async function pasteAndGo() {
  const tab = current();
  if (mode !== 'real' || bossOn || !tab?.view) return;
  const field = el('input', { id: 'paste-target', type: 'text', className: 'field', dir: 'auto',
    autocomplete: 'off', spellcheck: false, ariaLabel: T('Address bar') });
  const submit = el('button', { type: 'submit', className: 'btn' });
  const cancel = el('button', { type: 'button', className: 'btn ghost', textContent: T('Cancel') });
  const status = el('div', { className: 'hint', role: 'status' });
  const form = el('form', {}, field, status, el('div', { className: 'row' }, cancel, submit));
  guardSearchForm(field);
  let edited = false;
  let previewURL;
  function refresh() {
    const dest = pasteTarget(field.value);
    previewURL = dest?.href;
    submit.disabled = !dest;
    submit.textContent = dest?.search ? T('Search the web') : T('Open');
    status.textContent = dest ? dest.host : (field.value.trim() ? T('That doesn’t look like a web address.') : '');
    return dest;
  }
  const active = () => field.isConnected && mode === 'real' && !bossOn && current() === tab;
  field.oninput = () => { edited = true; refresh(); };
  form.onsubmit = e => {
    e.preventDefault();
    // A settings change can redirect the same words to another provider.
    // Show the new destination and require confirmation again.
    const confirmed = previewURL;
    const dest = refresh();
    if (!dest || dest.href !== confirmed || !active()) return;
    closeModal();
    hideSuggest();
    urlEl.dataset.edited = '0';
    go(tab.view, dest.href);
    tab.view.focus();
  };
  cancel.onclick = closeModal;
  openModal(T('Paste'), body => body.append(form));
  modalCleanup = () => { field.value = ''; };
  refresh();
  field.focus();
  try {
    const text = await navigator.clipboard.readText();
    if (!active() || edited) return;
    field.value = text.trim().replace(/\s+/gu, ' ');
    refresh();
    field.select();
  } catch {
    // Manual paste into the field still works when clipboard access is denied.
    if (active() && !edited) status.textContent = T('Paste') + ' (Ctrl+V)';
  }
}

function calculationRow(text) {
  const value = SultanMath.solve(text);
  if (value === undefined) return null;
  return { kind: 'math', label: value ?? T('Not available.'), detail: text.trim(), value };
}

function buildSuggestions(text) {
  const match = siteShortcut(text);
  if (match === null) return [];
  if (match) return [{ kind: 'search', label: match.query, detail: match.provider.name,
    url: SultanSearch.url(match.provider, match.query) }];
  // Normalize only comparison strings. Submit the user's original text.
  const fold = value => value.toLowerCase().normalize('NFC');
  const q = fold(text.trim());
  if (!q) return [];
  const calculation = calculationRow(text);
  if (calculation) return [calculation];
  const target = toUrl(text);
  const primary = target.startsWith(engine().q)
    ? { kind: 'search', label: text.trim(), detail: engine().name, url: target }
    : { kind: 'go', label: target, detail: '', url: target };
  let canonical = target;
  try { canonical = new URL(target).href; } catch { /* still allow editing */ }

  // Sources are ordered by the preferred action for a duplicated URL. Keep
  // open tabs switchable and prefer saved links over a visit to the same page.
  const matches = new Map();
  function add(kind, title, raw, tabId) {
    if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw)) return;
    const name = typeof title === 'string' ? title : '';
    const label = fold(name);
    const full = fold(raw);
    if (!label.includes(q) && !full.includes(q)) return;
    const address = full.replace(/^https?:\/\/(www\.)?/, '');
    let url;
    try { url = new URL(raw); } catch { return; }
    if (url.username || url.password || url.href === canonical || dismissedSuggestions.has(url.href)) return;
    const rank = label === q || address === q ? 0 : label.startsWith(q) || address.startsWith(q) ? 1 : 2;
    const duplicate = matches.get(url.href);
    if (duplicate) {
      duplicate.rank = Math.min(duplicate.rank, rank);
      return;
    }
    matches.set(url.href, { kind, label: name || url.href, detail: name ? url.href : '', url: url.href, tabId, rank });
  }
  for (const t of tabs) {
    if (t.id !== activeId) add('tab', t.title, t.sleeping ? t.sleepUrl : safeUrl(t.view), t.id);
  }
  for (const f of favorites) add('fav', f.title, f.url);
  for (const w of watchLater) add('later', w.title, w.url);
  if (settings.keepHistory !== false) {
    for (const h of history) add('hist', h.title, h.url);
  }
  // Stable ties retain tab order, bookmark order and newest-first history.
  const ranked = [...matches.values()].sort((a, b) => a.rank - b.rank);
  return [primary, ...ranked.slice(0, 7)];
}

function drawSuggest() {
  urlEl.removeAttribute('aria-activedescendant');
  suggestEl.replaceChildren();
  suggestions.forEach((sg, i) => {
    const b = el('button', { type: 'button', className: 'sg' + (i === suggestSel ? ' sel' : ''), role: 'option' });
    b.id = 'sg-option-' + i;
    b.tabIndex = -1;
    b.setAttribute('aria-selected', String(i === suggestSel));
    if (i === suggestSel) urlEl.setAttribute('aria-activedescendant', b.id);
    b.innerHTML = ICONS[sg.kind];
    b.append(el('span', { className: 't', textContent: sg.label }), el('span', { className: 'u', textContent: sg.detail }), el('span', { className: 'k', textContent: KIND_LABEL[sg.kind] }));
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the address bar focused
    const saved = ['fav', 'hist', 'later'].includes(sg.kind);
    bindSavedLink(b, saved && sg.url, () => { hideSuggest(); urlEl.dataset.edited = '0'; openSuggestion(sg); });
    suggestEl.append(b);
  });
  suggestEl.hidden = suggestions.length === 0;
  urlEl.setAttribute('aria-expanded', String(!suggestEl.hidden));
}

function hideSuggest() { urlEl.removeAttribute('aria-activedescendant'); suggestions = []; suggestSel = -1; suggestEl.hidden = true; urlEl.setAttribute('aria-expanded', 'false'); }

function openSuggestion(sg) {
  if (sg.kind === 'math') {
    urlEl.focus();
    urlEl.dataset.edited = '1';
    if (sg.value === null) { toast('Not available.'); return; }
    urlEl.value = sg.value;
    urlEl.select();
    return;
  }
  if (sg.kind === 'tab' && tabs.some((t) => t.id === sg.tabId)) { activate(sg.tabId); return; }
  const t = current();
  if (t) { go(t.view, sg.url); t.view.focus(); }
}
