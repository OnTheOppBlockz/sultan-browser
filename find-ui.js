const pageFindImpl = (() => {
  const bar = document.getElementById('findbar');
  const input = document.getElementById('find-input');
  const count = document.getElementById('find-count');
  const controls = ['case','word','all'].map(id => document.getElementById('find-' + id));
  let tab, nativeId, custom = false, revision = 0, pending;
  function show(result) {
    count.textContent = result?.matches ? result.activeMatchOrdinal + ' / ' + result.matches : T('No matches');
  }
  function result(target, data) {
    if (tab === target && !custom && data.finalUpdate && data.requestId === nativeId && input.value) show(data);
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
    tab = null;
    bar.hidden = true;
    if (focus && target === current()) target.view?.focus();
  }
  async function run(step = 0, debounce = false) {
    if (!tab || tab !== current()) return;
    clearTimeout(pending);
    const query = input.value;
    if (!query) return clear();
    const [matchCase, whole, all] = controls.map(b => b.getAttribute('aria-pressed') === 'true');
    const useRanges = (whole || !all) && /^https?:/.test(safeUrl(tab.view));
    if (custom !== useRanges) clear();
    custom = useRanges;
    const token = ++revision;
    if (!step) count.textContent = '';
    try {
      if (!custom) {
        nativeId = tab.view.findInPage(query, { forward: step >= 0, findNext: !step, matchCase });
        return;
      }
      if (debounce) { pending = setTimeout(() => run(), 100); return; }
      const data = await window.sultan.findRanges(tab.view.getWebContentsId(), { query, matchCase, whole, all, step });
      if (token === revision) show(data);
    } catch { if (token === revision) show(null); }
  }
  function open() {
    const target = current();
    if (!target?.view || bossOn) return;
    tab = target;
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
  return { open, close, result };
})();
