const pageFindImpl = (() => {
  const bar = document.getElementById('findbar');
  const input = document.getElementById('find-input');
  const count = document.getElementById('find-count');
  const controls = ['case','word','all'].map(id => document.getElementById('find-' + id));
  // Keep the query editable when zoom or a narrow pane leaves little space.
  bar.style.flexWrap = 'wrap';
  input.style.flexBasis = '10ch';
  input.setAttribute('aria-label', T('Find in page'));
  for (const id of ['prev', 'next', 'close']) {
    const button = document.getElementById('find-' + id);
    button.setAttribute('aria-label', T(button.title));
  }
  let opener, tab, nativeId, custom = false, revision = 0, pending;
  function show(result) {
    count.textContent = result?.matches ? result.activeMatchOrdinal + ' / ' + result.matches : T('No matches');
  }
  function navigation(e) {
    if (e.isMainFrame) close(false);
  }
  function result(target, data) {
    if (tab === target && !custom && data.finalUpdate && data.requestId === nativeId && input.value) {
      clearTimeout(pending);
      show(data);
    }
  }
  function clear() {
    clearTimeout(pending);
    revision++;
    count.textContent = '';
    nativeId = null;
    if (!tab) return;
    try {
      if (custom) window.sultan.findRanges(tab.view.getWebContentsId(), { query: '' }).catch(() => {});
      else tab.view.stopFindInPage('clearSelection');
    } catch { /* guest already closed */ }
    custom = false;
  }
  function close(focus = true) {
    if (!tab) return;
    const target = tab;
    clear();
    target.view?.removeEventListener('did-start-navigation', navigation);
    tab = null;
    bar.hidden = true;
    if (focus && target === current()) {
      if (opener?.isConnected && opener !== document.body && opener.getClientRects().length) opener.focus();
      else target.view?.focus();
    }
    opener = null;
  }
  async function run(step = 0, debounce = false) {
    if (!tab || tab !== current()) return;
    clearTimeout(pending);
    const query = input.value;
    if (!query) return clear();
    const [matchCase, whole, all] = controls.map(b => b.getAttribute('aria-pressed') === 'true');
    const useRanges = (whole || !all) && /^https?:/.test(safeUrl(tab.view));
    if (useRanges && query.length > 4096) {
      clear();
      count.textContent = T('Not available.');
      return;
    }
    if (custom !== useRanges) clear();
    custom = useRanges;
    const token = ++revision;
    count.textContent = ''; // A new step has no confirmed match count yet.
    try {
      if (!custom) {
        nativeId = null;
        nativeId = tab.view.findInPage(query, { forward: step >= 0, findNext: !step, matchCase });
        pending = setTimeout(() => {
          if (token === revision) count.textContent = T('Not available.');
        }, 2000);
        return;
      }
      if (debounce) { pending = setTimeout(() => run(), 100); return; }
      const data = await window.sultan.findRanges(tab.view.getWebContentsId(), { query, matchCase, whole, all, step });
      if (token !== revision) return;
      if (data) show(data);
      else count.textContent = '';
    } catch { if (token === revision) count.textContent = T('Not available.'); }
  }
  function open() {
    const target = current();
    if (!target?.view || bossOn) return;
    if (!tab) {
      const active = document.activeElement;
      opener = active instanceof HTMLIFrameElement ? active.contentDocument?.activeElement || active : active;
    }
    tab = target;
    tab.view.addEventListener('did-start-navigation', navigation);
    bar.hidden = false;
    const web = /^https?:/.test(safeUrl(tab.view));
    controls[1].disabled = controls[2].disabled = !web;
    input.focus();
    input.select();
    if (input.value) run();
  }
  for (const button of controls) {
    button.setAttribute('aria-label', T(button.title));
    button.onclick = () => {
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
      run();
      input.focus();
    };
  }
  input.addEventListener('input', () => run(0, true));
  bar.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && e.target === input) { e.preventDefault(); run(e.shiftKey ? -1 : 1); }
  });
  document.getElementById('find-next').onclick = () => run(1);
  document.getElementById('find-prev').onclick = () => run(-1);
  document.getElementById('find-close').onclick = () => close();
  // F3 and Ctrl+G: the next match, or the bar if it isn't open yet
  const next = (step) => { if (bar.hidden) open(); else run(step); };
  return { open, close, result, next };
})();
