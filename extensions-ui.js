// Runs in the browser chrome. Extension-provided values must remain literal text.
(() => {
  const button = document.getElementById('btn-extensions');
  const title = T('Extension permissions');
  button.title = title;
  button.setAttribute('aria-label', title);
  button.addEventListener('click', () => togglePanel('extensions', title, body => {
    const pick = el('button', { className: 'btn', textContent: T('Choose folder…') });
    const output = el('section', { className: 'extension-review', tabIndex: -1 });
    output.setAttribute('aria-live', 'polite');
    body.append(el('p', { className: 'hint', textContent: T('Preview only. Extensions cannot run in this private session.') }), pick, output);
    button.setAttribute('aria-expanded', 'true');
    panelCleanup = () => {
      button.setAttribute('aria-expanded', 'false');
      if (drawer.contains(document.activeElement)) button.focus();
      output.replaceChildren();
    };
    pick.addEventListener('click', async () => {
      pick.disabled = true;
      output.replaceChildren();
      try {
        const info = await window.sultan.reviewExtension();
        if (!output.isConnected || !info) return;
        if (info.error) throw Error();
        output.append(el('h3', {}, el('bdi', { translate: false, textContent: info.name }),
          ' ', el('bdi', { translate: false, textContent: info.version })));
        for (const [field, values] of Object.entries(info.groups)) {
          output.append(el('code', { dir: 'ltr', textContent: field }));
          const list = el('ul', { translate: false, dir: 'ltr' });
          for (const value of values.length ? values : ['—']) list.append(el('li', { textContent: value }));
          output.append(list);
        }
      } catch {
        output.textContent = T('That file couldn’t be read.');
      } finally {
        pick.disabled = false;
        if (output.isConnected) (output.childNodes.length ? output : pick).focus();
      }
    });
  }));
})();
