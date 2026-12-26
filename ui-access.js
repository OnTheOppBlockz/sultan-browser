// IME Enter commits text, not the form. SubmitEvent has no isComposing flag.
// Keep the committing key guarded even if compositionend arrives before keyup.
function guardSearchForm(field) {
  let composing = false;
  let committing = false;
  field.addEventListener('compositionstart', () => { composing = true; });
  field.addEventListener('compositionend', () => { composing = false; });
  field.addEventListener('keydown', event => {
    const ime = composing || event.isComposing || event.keyCode === 229;
    if (ime) {
      if (event.key === 'Enter' || event.keyCode === 229) committing = true;
      event.stopImmediatePropagation(); // don't consume the IME's native key action
    } else {
      // A fresh non-composing Enter after an IME commit is an explicit submit.
      if (event.key === 'Enter') committing = false;
      if (event.key === 'Escape' && field.type === 'search') event.preventDefault();
    }
  }, true);
  field.addEventListener('keyup', event => {
    if (event.key === 'Enter' || event.keyCode === 229) committing = false;
  });
  field.addEventListener('blur', () => { composing = committing = false; });
  field.form.addEventListener('submit', event => {
    if (!composing && !committing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

// The visible text of native buttons is their name. Keep icon-only controls
// and search fields in sync with their translated tooltip or placeholder.
(() => {
  const address = document.querySelector('#url-form #url');
  if (address) guardSearchForm(address);
  // The inline history confirmation disables the list until a decision.
  // Keep keyboard focus on its actions without changing the history module.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const group = event.target.closest?.('.history-question:not([hidden])');
    if (!group) return;
    const actions = group.querySelectorAll('button:enabled');
    if (!actions.length) return;
    const edge = event.shiftKey ? actions[0] : actions[actions.length - 1];
    if (event.target !== edge) return;
    event.preventDefault();
    (event.shiftKey ? actions[actions.length - 1] : actions[0]).focus();
  });
  // The toolbar editor can move these buttons outside the mini player.
  // Recover only when disabling or hiding a control strands focus on the body.
  document.addEventListener('focusout', event => {
    const button = event.target;
    if (event.relatedTarget || !button.matches?.('#mp-play, #mp-title, #mp-next')) return;
    const player = document.getElementById('miniplayer');
    if (!player.hidden && !button.disabled && !button.hidden) return;
    queueMicrotask(() => {
      if (document.activeElement !== document.body || !document.hasFocus() ||
          document.body.matches('.boss, .covered, .modal, .plain')) return;
      if (!player.hidden) {
        const play = document.getElementById('mp-play');
        const title = document.getElementById('mp-title');
        const next = document.getElementById('mp-next');
        for (const target of [play, title, next]) {
          if (!target || target.disabled || !target.getClientRects().length) continue;
          target.focus({ preventScroll: true });
          if (document.activeElement === target) return;
        }
      }
      document.getElementById('url').focus({ preventScroll: true });
    });
  });
  const generated = new WeakMap();
  const names = new MutationObserver(changes => {
    for (const { target, attributeName } of changes) label(target, attributeName);
  });
  function label(element, attr) {
    const value = element.getAttribute(attr);
    if (!value) return;
    const name = T(value);
    const existing = element.getAttribute('aria-label');
    // Keep an explicit name from another controller. Only update labels we
    // created (or an initially matching tooltip/placeholder name).
    if (element.getAttribute('aria-labelledby') ||
        (existing && existing !== generated.get(element) && T(existing) !== name)) return;
    if (existing !== name) element.setAttribute('aria-label', name);
    generated.set(element, name);
  }
  for (const element of document.querySelectorAll('button[title]:not(#crest), input[placeholder]')) {
    const attr = element.matches('button') ? 'title' : 'placeholder';
    label(element, attr);
    // drawMini composes translated action + original track title. The
    // generic tooltip observer must not overwrite those richer names.
    if (element.id === 'mp-play' || element.id === 'mp-title') {
      element.setAttribute('translate', 'no');
      continue;
    }
    names.observe(element, { attributes: true, attributeFilter: [attr] });
  }
  for (const icon of document.querySelectorAll('button svg')) icon.setAttribute('aria-hidden', 'true');
})();
