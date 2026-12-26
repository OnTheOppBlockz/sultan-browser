// Settings > Downloads: where files are saved.
// A native preference change may finish after its page was replaced.
// Only the currently mounted group can refresh; detached nodes are not retained.
const downloadLocationRefreshers = new WeakMap();
function downloadLocationControls() {
  const controls = el('div', { className:'download-location', role:'group', tabIndex:-1 });
  controls.setAttribute('aria-label', T('Folder'));
  const choose = el('button', { className:'btn small', textContent:T('Folder') + '…' });
  const reset = el('button', { className:'btn small ghost', textContent:T('Reset to default') });
  const ask = el('input', { type:'checkbox', className:'sw', checked:true });
  const label = el('label', {}, ask, ' ', T('Ask each time'));
  const status = el('div', { role:'status', className:'hint', dir:'auto', translate:false });
  status.style.overflowWrap = 'anywhere';
  controls.append(el('div', { className:'row' }, choose, reset), status, label);
  let pref = { folder:'', ask:true }, known = false;
  let busy = false, refreshQueued = false;
  function refresh() {
    if (!controls.isConnected) return;
    if (busy) refreshQueued = true;
    else update('read');
  }
  downloadLocationRefreshers.set(controls, refresh);
  async function update(command) {
    if (busy) return;
    busy = true;
    // Do not lose keyboard focus when the whole preference group is disabled.
    const focused = document.activeElement;
    const restore = [choose, reset, ask].includes(focused) ? focused : null;
    if (restore) controls.focus({ preventScroll: true });
    choose.disabled = reset.disabled = ask.disabled = true;
    try {
      const result = await window.sultan.downloadLocation(command);
      if (!result) throw Error();
      pref = result; known = true;
      status.textContent = (pref.folder || T('Default')) + (pref.available === false ? ' — ' + T('The download folder is not available.') : '');
      if (command !== 'read' && !controls.isConnected) {
        const live = document.querySelector('.download-location');
        if (live) downloadLocationRefreshers.get(live)?.();
      }
    } catch {
      // Keep the last confirmed folder and checkbox visible, not the failed choice.
      status.textContent = known && command !== 'read'
        ? (pref.folder || T('Default')) + ' — ' + T('The download preference could not be saved.')
        : T('Not available.');
      if (command !== 'read' && !controls.isConnected) {
        const live = document.querySelector('.download-location');
        if (live) downloadLocationRefreshers.get(live)?.();
      }
    }
    finally {
      ask.checked = pref.ask;
      choose.disabled = false;
      ask.disabled = false;
      reset.disabled = pref.standard ?? !pref.folder;
      // Do not steal focus if the user moved elsewhere or closed the panel.
      if (restore && controls.isConnected && document.activeElement === controls && document.hasFocus())
        (restore.disabled ? choose : restore).focus({ preventScroll: true });
      busy = false;
      if (refreshQueued) {
        refreshQueued = false;
        refresh();
      }
    }
  }
  choose.onclick = () => update('choose');
  reset.onclick = () => update('reset');
  ask.onchange = () => update(ask.checked ? 'ask' : 'automatic');
  update('read');
  return controls;
}
