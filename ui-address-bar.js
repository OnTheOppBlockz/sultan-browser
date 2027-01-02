/* ====================== address bar + navigation ====================== */

function siteShortcut(text) {
  return mode === 'real' ? SultanSearch.shortcut(settings, text) : undefined;
}

// Only a committed webview address is presented as the page address. Keep the
// authority in WHATWG URL's ASCII spelling; preserve the existing readable path.
function formatCommittedAddress(address) {
  const prefix = /^view-source:(?=https?:\/\/)/i.test(address) ? 'view-source:' : '';
  const target = prefix ? address.slice(prefix.length) : address;
  if (!/^https?:\/\//i.test(target)) return readable(address);
  try {
    const parsed = new URL(target);
    parsed.username = parsed.password = ''; // "bank.example@other.example" is other.example
    const serialized = parsed.href;
    const authority = serialized.match(/^https?:\/\/[^/?#]+/i)?.[0];
    if (!authority) return address;
    return prefix + authority + readable(serialized.slice(authority.length));
  } catch { return address; }
}

// Read from the current guest, not a pending target or a cached tab address.
// A background or replaced view must not update this shared control.
function refreshCommittedAddress(tab = current(), view = tab?.view, changedTab = false) {
  if (tab !== current() || (tab && tab.view !== view)) return;
  if (changedTab) {
    urlEl.dataset.edited = '0';
    urlEl.dataset.fresh = '0';
    hideSuggest();
  }
  showUrl(safeUrl(view));
}

// File names, not sites
const BARE_DOMAIN = /^[^\s/?#:@]+\.(?:xn--[a-z0-9-]+|\p{L}[\p{L}\p{M}]+)\.?(?::\d+)?(?:[/?#]|$)/iu;
const LOCAL_ADDRESS = /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[\da-f:.]+\])(:\d+)?([/?#]|$)/i;
const LOCAL_NAME = /^[\w-]+(:\d{2,5}(\/\S*)?|\/)$/;
const NOT_SITES = /^[^/?#]+\.(js|ts|jsx|tsx|json|html?|css|txt|pdf|exe|msi|dll|png|jpe?g|gif|webp|svg|docx?|xlsx?|pptx?|csv|xml|php|cpp|java|jar|mp3|mp4|mkv|rar|bat|ini|log)$/i;
// Do not turn a malformed, clearly intended address into a web search.
function checkedWebAddress(target) {
  // WHATWG URL silently removes tabs and newlines; never open a different address.
  if (/[\u0000-\u001f\u007f]/u.test(target)) return null;
  try {
    const url = new URL(target);
    const host = url.hostname.replace(/\.$/, '');
    if (!host || host.startsWith('.') || host.includes('..')) return null;
    return target;
  } catch { return null; }
}
// A link copied with what stood around it: <https://...>, "https://..." or with signs nobody can see. As a search it would
// only tell the search engine where you wanted to go
function bareLink(input) {
  const text = input.replace(/[\u200b\u2060\ufeff]/g, '').trim();
  const inner = /^(?:<(.+)>|"(.+)"|'(.+)'|\u201e(.+)[\u201c\u201d]|\u201c(.+)\u201d|\u00ab(.+)\u00bb)$/.exec(text)?.slice(1).find(Boolean).trim();
  return inner && /^https?:\/\/\S+$/i.test(inner) ? inner : text;
}
function toUrl(input) {
  const text = bareLink(input);
  if (!text) return START_PAGE;
  const match = siteShortcut(text);
  if (match !== undefined) return match ? SultanSearch.url(match.provider, match.query) : null;
  if (/^https?:\/\//i.test(text)) return checkedWebAddress(text);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^(about:blank$|view-source:https?:\/\/)/i.test(text)) return text;
  if (/^[a-z]:[\\/]/i.test(text)) { // a file on this PC
    if (!text.isWellFormed()) return null; // do not open a different local file
    return 'file:///' + encodeURI(text.replace(/\\/g, '/')).replace(/[#?]/g, encodeURIComponent);
  }
  const search = SultanSearch.url(engine(), text);
  if (LOCAL_ADDRESS.test(text) || LOCAL_NAME.test(text)) return checkedWebAddress('http://' + text); // also nas:5000 and router/
  if (/^[^\s@/]+@[^\s@/]+$/.test(text) || NOT_SITES.test(text)) return search;
  // BARE_DOMAIN excludes whitespace in the host; a path/query/fragment can contain spaces.
  if (BARE_DOMAIN.test(text)) return checkedWebAddress('https://' + text);
  return search;
}

// The menu and palette only register this command. Clipboard access begins
// inside the user's action and the destination is confirmed before navigation.
function pasteTarget(value) {
  const text = value.trim();
  if (!text || text.length > 8192) return null;
  const hostPort = LOCAL_ADDRESS.test(text) || LOCAL_NAME.test(text) || BARE_DOMAIN.test(text);
  if (!hostPort && /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\/\//i.test(text)) return null;
  try {
    const target = toUrl(text);
    const url = new URL(target);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    // A configured search may have query parameters after the user's terms.
    // Show the actual destination host, including for site-specific shortcuts.
    const provider = engine();
    const search = text.startsWith('@') || target === SultanSearch.url(provider, text);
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
  function refresh() {
    const dest = pasteTarget(field.value);
    submit.disabled = !dest;
    submit.textContent = dest?.search ? T('Search the web') : T('Open');
    status.textContent = dest ? dest.host : (field.value.trim() ? T('That doesn’t look like a web address.') : '');
    return dest;
  }
  const active = () => field.isConnected && mode === 'real' && !bossOn && current() === tab;
  field.oninput = () => { edited = true; refresh(); };
  form.onsubmit = e => {
    e.preventDefault();
    const dest = refresh();
    if (!dest || !active()) return;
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
    field.value = text.trim().replace(/[\t\r\n]+/gu, ' ');
    refresh();
    field.select();
  } catch {
    // Manual paste into the field still works when clipboard access is denied.
    if (active() && !edited) status.textContent = T('Paste') + ' (Ctrl+V)';
  }
}

// Like other browsers: clicking the address bar selects it all, so typing replaces the address
let selectOnMouseUp = false;
urlEl.addEventListener('input', () => { urlEl.dataset.edited = '1'; urlEl.dataset.fresh = '0'; urlEl.dir = 'auto'; });
urlEl.addEventListener('mousedown', () => { urlEl.dataset.fresh = '0'; });
urlEl.addEventListener('blur', () => { urlEl.dataset.edited = '0'; });
urlEl.addEventListener('mousedown', () => { selectOnMouseUp = document.activeElement !== urlEl; });
urlEl.addEventListener('focus', () => urlEl.select());
urlEl.addEventListener('mouseup', (e) => { if (selectOnMouseUp) { e.preventDefault(); selectOnMouseUp = false; } });

document.getElementById('url-form').addEventListener('submit', (e) => { e.preventDefault(); openAddress(); });
function openAddress(inNewTab = false) {
  const pick = suggestions[suggestSel] || calculationRow(urlEl.value);
  hideSuggest();
  urlEl.dataset.edited = '0';
  if (pick && !(inNewTab && pick.url)) { openSuggestion(pick); return; }
  const t = current();
  const target = pick ? pick.url : toUrl(urlEl.value);
  if (!target) { toast('Not available.'); return; }
  if (inNewTab) { refreshCommittedAddress(); newTab(target); focusPage(); return; }
  if (t) { go(t.view, target); t.view.focus(); }
}
// A link that a letter or a chat broke over several lines is one link again
urlEl.addEventListener('paste', (e) => {
  const text = e.clipboardData.getData('text/plain'), link = /[\r\n]/.test(text) ? bareLink(text.replace(/\s*[\r\n]+\s*/g, '')) : '';
  if (!/^https?:\/\/\S+$/i.test(link) || /https?:\/\//i.test(link.slice(8))) return; // (several links stay as they are)
  e.preventDefault();
  document.execCommand('insertText', false, link);
});
// As in other browsers: Alt+Enter opens it in a new tab, Ctrl+Enter makes "example" www.example.com
urlEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.metaKey || e.altKey === e.ctrlKey) return;
  const name = urlEl.value.trim();
  if (e.ctrlKey && !/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(name)) return;
  e.preventDefault();
  if (e.altKey) return openAddress(true);
  hideSuggest();
  urlEl.value = 'www.' + name + '.com';
  openAddress();
});

/* ---------- address suggestions: open tabs, favorites, this session's history, Google search ---------- */
const urlWrap = document.getElementById('url-wrap');
const suggestEl = document.getElementById('suggest');
let suggestions = [];
let suggestSel = -1;

function calculationRow(text) {
  const value = SultanMath.solve(text);
  if (value === undefined) return null;
  return { kind: 'math', label: value ?? T('Not available.'), detail: text.trim(), value };
}

const ICONS = {
  math: '<svg viewBox="0 0 24 24"><path d="M5 9h14M5 15h14"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>',
  go: '<svg viewBox="0 0 24 24"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
  tab: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 9h18"/></svg>',
  fav: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
  hist: '<svg viewBox="0 0 24 24"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 8v4.5l3 2"/></svg>',
  later: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M10 8.5v7l5.5-3.5z"/></svg>',
};

const dismissedSuggestions = new Set();
// Cache derived strings by live source record, never by URL in a global Map.
// A removed visit/bookmark/tab can be collected, and in-place updates invalidate it.
const suggestionIndex = new WeakMap();
const suggestionFold = value => value.toLowerCase().normalize('NFC');
const suggestionUnaccent = value => value.normalize('NFD').replace(/\p{M}/gu, '');
function suggestionRank(name, addr, entire, query) {
  return name === query || addr === query ? 0 : name.startsWith(query) || addr.startsWith(query) ? 1 :
    name.includes(query) || addr.includes(query) || entire.includes(query) ? 2 : -1;
}
function indexedSuggestion(record, title, raw) {
  const name = typeof title === 'string' ? title : '';
  let item = suggestionIndex.get(record);
  if (!item || item.name !== name || item.raw !== raw) {
    const full = suggestionFold(raw);
    item = { name, raw, label: suggestionFold(name), full,
      address: full.replace(/^https?:\/\/(www\.)?/, ''), nonAscii: /[^\x00-\x7f]/.test(name + raw) };
    suggestionIndex.set(record, item);
  }
  return item;
}

function buildSuggestions(text) {
  const match = siteShortcut(text);
  if (match === null) return [];
  if (match) return [{ kind: 'search', label: match.query, detail: match.provider.name,
    url: SultanSearch.url(match.provider, match.query) }];
  // Compare canonically equivalent titles and URLs without changing the query or destination.
  const q = suggestionFold(text.trim());
  if (!q) return [];
  // Accent-insensitive Latin matches are a fallback, always below ordinary matches.
  const plainQuery = /\p{Script=Latin}/u.test(q) ? suggestionUnaccent(q) : '';
  const calculation = calculationRow(text);
  if (calculation) return [calculation];
  const target = toUrl(text);
  if (!target) return [];
  const primary = target.startsWith(engine().q)
    ? { kind: 'search', label: text.trim(), detail: engine().name, url: target }
    : { kind: 'go', label: target, detail: '', url: target };
  let canonical = target;
  try { canonical = new URL(target).href; } catch { /* still allow editing */ }

  // Sources are ordered by the preferred action for a duplicated URL. Keep
  // open tabs switchable and prefer saved links over a visit to the same page.
  const matches = new Map();
  function add(kind, record, title, raw, tabId) {
    if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw)) return;
    const item = indexedSuggestion(record, title, raw);
    const { name, label, full, address } = item;
    let rank;
    rank = suggestionRank(label, address, full, q);
    if (rank < 0 && plainQuery && (item.nonAscii || plainQuery !== q)) {
      item.plain ??= [suggestionUnaccent(label), suggestionUnaccent(address), suggestionUnaccent(full)];
      const weak = suggestionRank(...item.plain, plainQuery);
      if (weak >= 0) rank = weak + 3;
    }
    if (rank < 0) return;
    if (item.href === undefined) {
      // Parse lazily, once per matching record revision; credential-bearing destinations stay ineligible.
      try {
        const url = new URL(raw);
        item.href = url.username || url.password ? null : url.href;
      } catch { item.href = null; }
    }
    const href = item.href;
    if (!href || href === canonical || dismissedSuggestions.has(href)) return;
    const duplicate = matches.get(href);
    if (duplicate) {
      duplicate.rank = Math.min(duplicate.rank, rank);
      return;
    }
    matches.set(href, { kind, name, href, tabId, rank });
  }
  for (const t of tabs) {
    if (t.id !== activeId) add('tab', t, t.title, knownTabUrl(t), t.id); // the known address: asking 100 tabs would stop the typing
  }
  for (const f of favorites) add('fav', f, f.title, f.url);
  for (const w of watchLater) add('later', w, w.title, w.url);
  if (settings.keepHistory !== false) {
    for (const h of history) add('hist', h, h.title, h.url);
  }
  // Stable ties retain tab order, bookmark order and newest-first history.
  // A single traversal of the de-duplicated results; retain only seven
  // entries per rank, then construct the at-most-seven display rows.
  const buckets = Array.from({ length: 6 }, () => []);
  for (const candidate of matches.values()) {
    const bucket = buckets[candidate.rank];
    if (bucket.length < 7) bucket.push(candidate);
  }
  const ranked = [primary];
  for (const bucket of buckets) for (const candidate of bucket) {
    const {kind, name, href, tabId, rank} = candidate;
    ranked.push({kind, label: name || href, detail: name ? href : '', url: href, tabId, rank});
    if (ranked.length === 8) return ranked;
  }
  return ranked;
}

const KIND_LABEL = { math: '', search: '', go: '', tab: 'Switch to tab', fav: 'Favorite', later: 'Watch later', hist: 'Visited' };

function drawSuggest() {
  urlEl.removeAttribute('aria-activedescendant');
  suggestEl.replaceChildren();
  const owner = current();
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
    bindSavedLink(b, saved && sg.url, () => {
      // A late pointer action on another tab's results must not navigate this page.
      if (current() !== owner || !suggestions.includes(sg)) return;
      hideSuggest(); urlEl.dataset.edited = '0'; openSuggestion(sg);
    }, () => current() === owner && suggestions.includes(sg));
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
  if (sg.kind === 'tab') {
    // Switching to a result is not a request to navigate the current tab.
    if (tabs.some((t) => t.id === sg.tabId)) { activate(sg.tabId); focusPage(); }
    else { showUrl(safeUrl(current()?.view)); toast('Not available.'); }
    return;
  }
  const t = current();
  if (t) { go(t.view, sg.url); t.view.focus(); }
}

urlEl.addEventListener('input', () => { suggestions = buildSuggestions(urlEl.value); suggestSel = suggestions.length ? 0 : -1; drawSuggest(); }); // what you type wins over what the arrows chose before
urlEl.addEventListener('keydown', (e) => {
  if (suggestEl.hidden) {
    // Esc puts the page's own address back and returns to the page
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); urlEl.dataset.edited = '0'; urlEl.blur(); refreshCommittedAddress(); focusPage(); }
    return;
  }
  if (e.isComposing) return;
  if (e.key === 'Delete' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && suggestSel > 0) {
    e.preventDefault();
    if (e.repeat) return;
    dismissedSuggestions.add(suggestions[suggestSel].url);
    if (dismissedSuggestions.size > 256) dismissedSuggestions.delete(dismissedSuggestions.values().next().value);
    suggestions = buildSuggestions(urlEl.value);
    suggestSel = Math.min(suggestSel, suggestions.length - 1);
    drawSuggest();
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = suggestions.length;
    suggestSel = (suggestSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    drawSuggest();
  } else if (e.key === 'Escape') { e.preventDefault(); hideSuggest(); }
});
urlEl.addEventListener('focus', () => urlWrap.classList.add('focus'));
urlEl.addEventListener('blur', () => { urlWrap.classList.remove('focus'); setTimeout(hideSuggest, 120); });

// Back and Forward look faint when there is nowhere to go; right-click lists the pages, middle-click opens one in a new tab
const navButtons = [[document.getElementById('btn-back'), -1, 'canGoBack'], [document.getElementById('btn-forward'), 1, 'canGoForward']];
let tooltipTab;
const reloadControl = document.getElementById('btn-reload');
function updateLoadTooltip() {
  const t = current();
  const loading = t && !t.sleeping && t.tab.classList.contains('loading');
  reloadControl.title = loading ? T('Cancel') + ' · ' + T('Loading…') : T('Reload (F5)');
}
const loadTooltipObserver = new MutationObserver(updateLoadTooltip);
function updateNav() {
  const t = current();
  const view = t?.view;
  if (tooltipTab !== t?.tab) {
    loadTooltipObserver.disconnect();
    if (tooltipTab) tooltipTab.querySelector('.close').title = T('Close tab');
    tooltipTab = t?.tab;
    if (tooltipTab) {
      tooltipTab.querySelector('.close').title = T('Close tab') + ' (Ctrl+W)';
      loadTooltipObserver.observe(tooltipTab, { attributes: true, attributeFilter: ['class'] });
    }
  }
  updateLoadTooltip();
  for (const [button, , can] of navButtons) {
    let on = false;
    try { on = !!view && view[can](); } catch { /* the page isn't ready yet */ }
    button.classList.toggle('nowhere', !on);
    button.setAttribute('aria-disabled', String(!on));
  }
}
for (const [button, step] of navButtons) {
  const list = (open) => { const t = current(); try { if (t && !t.sleeping) window.sultan.navMenu(t.view.getWebContentsId(), step, open); } catch { /* not ready */ } };
  button.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); list(false); });
  button.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
  button.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); list(true); } });
}
document.getElementById('btn-back').addEventListener('click', () => { const t = current(); if (t && t.view.canGoBack()) move(t, () => t.view.goBack()); });
document.getElementById('btn-forward').addEventListener('click', () => { const t = current(); if (t && t.view.canGoForward()) move(t, () => t.view.goForward()); });
document.getElementById('btn-reload').addEventListener('click', () => { const t = current(); if (t && t.tab.classList.contains('loading') && !t.sleeping) t.view.stop(); else if (t) move(t, () => reloadView(t.view)); });
document.getElementById('btn-newtab').addEventListener('click', () => newTab());
// A link dropped on the tabs or the + opens in a new tab there
document.querySelector('.top').addEventListener('dragover', (e) => { if (mode === 'real' && e.dataTransfer.types.includes('text/uri-list')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
document.querySelector('.top').addEventListener('drop', (e) => {
  const url = e.dataTransfer.getData('text/uri-list').split(/\r?\n/).find((line) => /^https?:\/\//i.test(line));
  if (!url || bossOn) return;
  e.preventDefault();
  newTab(url, { opener: current(), background: true });
});
document.getElementById('btn-home').addEventListener('click', () => { const t = current(); if (t) go(t.view, START_PAGE); });
document.getElementById('btn-lock').addEventListener('click', () => manualLock());
