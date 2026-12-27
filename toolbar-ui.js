// Keep the original controls and event handlers. Mark their slots so reset
// also restores the inline translation button and the original media group.
const toolbarEditor = (() => {
  const { ids, valid } = SultanToolbar;
  const bar = document.querySelector('.toolbar');
  const tools = bar.querySelector('.tools');
  const address = bar.querySelector('.url-wrap');
  const nodes = new Map(ids.map(id => {
    const button = document.getElementById(id);
    const slot = document.createComment(id);
    button.before(slot);
    const title = id.startsWith('mp-') ? T('Mini player') + ' · ' + T(button.title) : T(button.title);
    return [id, { button, slot, title }];
  }));
  for (const [id, label, keys, shortcut] of [
    ['btn-home', 'Start page', 'Alt+Home', 'Alt+Home'],
    ['btn-history', 'History', 'Ctrl+H', 'Control+H'],
    ['btn-downloads', 'Downloads', 'Ctrl+J', 'Control+J'],
    ['btn-snapshot', 'Page snapshot', 'Ctrl+Shift+S', 'Control+Shift+S'],
  ]) {
    const button = document.getElementById(id);
    button.title = T(label) + ' (' + keys + ')';
    button.setAttribute('aria-keyshortcuts', shortcut);
  }
  let last = '';
  function apply(value) {
    const order = valid(value) ? value : ids;
    const key = order.join('|');
    if (last === key && bar.dataset.layoutReady) return;
    last = key;
    const focus = document.activeElement;
    const preserveFocus = bar.contains(focus) && document.hasFocus() &&
      !bossOn && !document.body.matches('.boss, .covered, .modal, .plain');
    document.getElementById('mp-next')?.remove();
    bar.dataset.layoutReady = '1';
    const custom = key !== ids.join('|');
    bar.classList.toggle('custom-toolbar', custom);
    for (const [id, { button, slot }] of nodes) {
      button.classList.toggle('toolbar-off', !order.includes(id));
      if (!custom || !order.includes(id)) {
        if (slot.nextSibling !== button) slot.after(button);
      }
    }
    if (custom) {
      // Keep four standard navigation slots before the address field. Contextual
      // media and translation buttons retain their own visibility conditions.
      let leading = 0;
      for (const id of order) {
        const button = nodes.get(id).button;
        if (leading < 4) bar.insertBefore(button, address);
        else tools.append(button);
        if (!id.startsWith('mp-') && id !== 'btn-translate') leading++;
      }
    }
    // Moving a focused DOM node can blur it, and hiding a button can leave
    // focus on the body (or on a now-hidden node until the next render).
    if (preserveFocus) {
      const available = node => node?.isConnected && !node.disabled && !node.hidden &&
        node.getClientRects().length;
      if (available(focus)) {
        if (document.activeElement !== focus && document.activeElement === document.body)
          focus.focus({ preventScroll: true });
      } else if (document.activeElement === focus || document.activeElement === document.body) {
        const candidates = focus.id === 'mp-next'
          ? ['mp-play', 'mp-title', 'url'] : ['url'];
        for (const id of candidates) {
          const fallback = document.getElementById(id);
          if (!available(fallback)) continue;
          fallback.focus({ preventScroll: true });
          if (document.activeElement === fallback) break;
        }
      }
    }
  }

  function open() {
    if (mode !== 'real' || bossOn) return;
    closePanel();
    closeQuick();
    const fromToolbar = bar.contains(document.activeElement);
    openModal(T('Customise toolbar'), body => {
      const current = valid(settings.toolbarButtons) ? settings.toolbarButtons : ids;
      const list = el('ol', { className: 'toolbar-options' });
      const reset = el('button', { className: 'btn ghost', textContent: T('Reset to default') });
      const save = el('button', { className: 'btn', textContent: T('Save') });
      const cancel = el('button', { className: 'btn ghost', textContent: T('Cancel') });
      const feedback = el('div', { className: 'hint', role: 'status' });
      let dragging;
      function updateSteps() {
        // Keep focus on the activating arrow when a move reaches either end.
        // Skip unavailable directions on subsequent keyboard traversal.
        function step(button, available) {
          button.tabIndex = available ? 0 : -1;
          button.setAttribute('aria-disabled', available ? 'false' : 'true');
        }
        for (const row of list.children) {
          const [up, down] = row.querySelectorAll('button');
          step(up, row.previousElementSibling);
          step(down, row.nextElementSibling);
          const index = [...list.children].indexOf(row);
          const name = T('Move list item') + ' · ' + nodes.get(row.dataset.id).title;
          up.setAttribute('aria-label', name + ' · ↑ ' + Math.max(1, index) + ' / ' + list.children.length);
          down.setAttribute('aria-label', name + ' · ↓ ' + Math.min(list.children.length, index + 2) + ' / ' + list.children.length);
        }
      }
      function move(row, target, after) {
        if (!target || target === row) return;
        const focus = row.contains(document.activeElement) ? document.activeElement : row.querySelector('input');
        if (after) target.after(row); else target.before(row);
        updateSteps();
        focus.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
        feedback.textContent = nodes.get(row.dataset.id).title + ' · ' + ([...list.children].indexOf(row) + 1) + ' / ' + ids.length;
      }
      function draw(order) {
        list.replaceChildren();
        for (const id of [...order, ...ids.filter(id => !order.includes(id))]) {
          const { title } = nodes.get(id);
          const check = el('input', { type: 'checkbox', className: 'sw', checked: order.includes(id) });
          const label = el('label', {}, check, el('span', { textContent: title }));
          const row = el('li', { draggable: true }, el('span', { ariaHidden: 'true', textContent: '⠿' }), label);
          row.dataset.id = id;
          for (const [direction, arrow] of [[-1, '↑'], [1, '↓']]) {
            const step = el('button', { className: 'btn ghost small', textContent: arrow, ariaLabel: T('Move list item') + ' · ' + arrow + ' ' + title });
            step.onclick = () => move(row, direction < 0 ? row.previousElementSibling : row.nextElementSibling, direction > 0);
            row.append(step);
          }
          row.ondragstart = e => {
            dragging = row;
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', id);
          };
          row.ondragover = e => {
            if (!dragging || dragging === row) return;
            e.preventDefault();
            const rect = row.getBoundingClientRect();
            row.dataset.drop = e.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
          };
          row.ondragleave = e => { if (!row.contains(e.relatedTarget)) delete row.dataset.drop; };
          row.ondrop = e => {
            e.preventDefault();
            if (dragging) move(dragging, row, row.dataset.drop === 'after');
            delete row.dataset.drop;
            dragging = null;
          };
          row.ondragend = () => {
            dragging = null;
            for (const item of list.children) delete item.dataset.drop;
          };
          list.append(row);
        }
        updateSteps();
      }
      draw(current);
      reset.onclick = () => { draw(ids); feedback.textContent = T('Reset to default'); };
      cancel.onclick = closeModal;
      save.onclick = async () => {
        if (save.getAttribute('aria-disabled') === 'true') return;
        const toolbarButtons = [...list.children].filter(row => row.querySelector('input').checked).map(row => row.dataset.id);
        save.setAttribute('aria-disabled', 'true');
        feedback.textContent = T('Loading…');
        try {
          if (!await saveSetting({ toolbarButtons })) throw new Error('not saved');
          if (save.isConnected) {
            closeModal();
            // The chosen layout may have hidden the button that opened the editor.
            if (fromToolbar && document.activeElement === document.body) document.getElementById('url').focus();
          }
        } catch { feedback.textContent = T('Not available.'); }
        finally { save.removeAttribute('aria-disabled'); }
      };
      body.append(list, feedback, el('div', { className: 'row toolbar-actions' }, reset, cancel, save));
    });
  }
  bar.addEventListener('contextmenu', event => {
    if (mode !== 'real' || event.target.closest('input')) return;
    event.preventDefault();
    open();
  });
  return { apply, open };
})();
