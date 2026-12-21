// The visible text of native buttons is their name. Keep icon-only controls
// and search fields in sync with their translated tooltip or placeholder.
(() => {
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
  const names = new MutationObserver(changes => {
    for (const { target, attributeName } of changes) label(target, attributeName);
  });
  function label(element, attr) {
    const value = element.getAttribute(attr);
    if (value) element.setAttribute('aria-label', T(value));
  }
  for (const element of document.querySelectorAll('button[title]:not(#crest), input[placeholder]')) {
    const attr = element.matches('button') ? 'title' : 'placeholder';
    label(element, attr);
    names.observe(element, { attributes: true, attributeFilter: [attr] });
  }
  for (const icon of document.querySelectorAll('button svg')) icon.setAttribute('aria-hidden', 'true');
})();
