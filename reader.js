// Article controls run in the same isolated world as Readability. Only five
// validated appearance values cross back to the existing site preference store.
const fonts = ['Georgia', 'Arial', 'Consolas'];
const widths = [540, 640, 720, 840, 960];
const spacing = [1.35, 1.5, 1.65, 1.8, 2];
const themes = {
  dark: ['#16141c', '#e6e1ee', '#aaa4b9'],
  trace: ['#000000', '#f5f5f5', '#c4b5fd'],
  light: ['#fbfaf7', '#1d1b22', '#5b5763'],
  sepia: ['#f4ecd8', '#3b3024', '#6d5c48'],
};
function preferences(value) {
  return {
    font: fonts.includes(value?.font) ? value.font : fonts[0],
    size: Number.isInteger(value?.size) && value.size >= 14 && value.size <= 34 ? value.size : 20,
    width: widths.includes(value?.width) ? value.width : 720,
    spacing: spacing.includes(value?.spacing) ? value.spacing : 1.65,
    theme: typeof value?.theme === 'string' && Object.hasOwn(themes, value.theme) ? value.theme : 'dark',
  };
}

async function showReader({ id, url, lang, labels, prefs, fonts, widths, spacing, themes, motion }) {
  if (location.href !== url) return { none: true };
  if (window.__sultanReader) {
    await window.__sultanReader.close(motion);
    return { closed: true };
  }
  const copy = document.cloneNode(true);
  // Readability sees inline styles but not computed mobile/desktop variants.
  // Compare static source/clone lists before removing anything, including
  // ID-based and classless hidden lists, headings, captions and tables.
  const blocks = 'body :is(main,article,[role="main"],div,section,aside,p,h1,h2,h3,h4,h5,h6,ul,ol,dl,table,figure,figcaption,blockquote,pre)';
  const originals = document.querySelectorAll(blocks);
  copy.querySelectorAll(blocks).forEach((node, i) => {
    if (node.isConnected && originals[i] && getComputedStyle(originals[i]).display === 'none') node.remove();
  });
  copy.querySelectorAll(':is(div,aside,ins)[data-ad-slot],ins.adsbygoogle').forEach(node => node.remove());
  const art = new Readability(copy, { charThreshold: 300, serializer: (el) => el }).parse();
  if (!art?.content || (art.textContent || '').trim().length < 200) return { none: true };
  const host = document.createElement('div');
  host.id = '__sultan_reader';
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'closed' });
  // Built piece by piece, with an adopted sheet: strict pages (YouTube, Google) refuse markup and styles given as text
  const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    :host { all:initial }
    * { box-sizing:border-box }
    .wrap { position:absolute; inset:0; display:flex; flex-direction:column; font:14px system-ui,sans-serif }
    .bar { flex:none; display:flex; flex-wrap:wrap; justify-content:center; align-items:end;
      gap:10px; padding:12px; max-height:40vh; overflow:auto; border-bottom:1px solid currentColor }
    label { display:grid; gap:4px; font-size:12px; font-weight:600; min-width:0; max-width:100%; overflow-wrap:anywhere }
    button, select { min-width:0; font:600 14px system-ui,sans-serif; background:inherit; border:1px solid currentColor;
      color:inherit; border-radius:7px; padding:6px 9px; cursor:pointer; min-height:36px; max-width:100% }
    button { overflow-wrap:anywhere }
    :is(button,select):hover { background:color-mix(in srgb,currentColor 10%,transparent) }
    :focus-visible { outline:2px solid currentColor; outline-offset:2px }
    button:disabled { opacity:.45; cursor:default }
    .size { display:flex; align-items:center; gap:7px; max-width:100% }
    output { min-width:4ch; text-align:center; font-variant-numeric:tabular-nums }
    main { min-height:0; flex:auto; overflow:auto; overscroll-behavior:contain }
    main:focus-visible { outline-offset:-3px }
    main > article { box-sizing:content-box; margin:auto; padding:24px clamp(14px,4vw,36px) 80px; overflow-wrap:anywhere }
    h1 { font-size:1.9em; line-height:1.25; margin:.2em 0 .3em }
    .by { font:14px system-ui,sans-serif; margin-bottom:2em }
    img,video,figure { max-width:100%; height:auto } a { color:inherit }
    pre { white-space:pre-wrap; overflow-wrap:anywhere } table { max-width:100%; overflow:auto; display:block }
    figure { margin-inline:min(40px,4vw) } figcaption { overflow-wrap:anywhere }
    .wrap[data-theme=trace] .bar { border-bottom-color:#8b5cf6 }
    .wrap[data-theme=trace] :is(button,select,a) { color:#c4b5fd }
    .wrap[data-theme=trace] :focus-visible { outline-color:#c4b5fd }
    @media (forced-colors: active) { .wrap[data-theme=trace] :focus-visible { outline-color:Highlight } }
    /* Static, theme-specific details; no moving light behind article text.
       Use the existing four reader themes and leave controls and links intact. */
    .wrap { --reader-edge: #615a70; --reader-light: #c4b5fd; --reader-bar: #201b29 }
    .wrap[data-theme=trace] { --reader-edge: #535353; --reader-light: #c4b5fd; --reader-bar: #0c0c0c }
    .wrap[data-theme=light] { --reader-edge: #b7b2c3; --reader-light: #594186; --reader-bar: #f2eff7 }
    .wrap[data-theme=sepia] { --reader-edge: #b3a58b; --reader-light: #795130; --reader-bar: #ede2ca }
    @media (forced-colors: none) {
      .bar { background:var(--reader-bar); border-bottom-color:var(--reader-edge); padding:14px clamp(8px,2vw,24px); }
      .bar :is(button,select) { border-color:var(--reader-edge); border-radius:6px 0; min-height:40px; }
      .bar :is(button,select):hover:not(:disabled) { background:color-mix(in srgb,var(--reader-light) 9%,var(--reader-bar)); border-color:var(--reader-light); }
      .bar button:hover:not(:disabled) { box-shadow:inset 0 -2px var(--reader-light); }
      .bar :is(button,select):focus-visible { outline-color:var(--reader-light); }
      main > article { padding-block-start:clamp(28px,5vh,56px); }
      h1 { overflow-wrap:anywhere; text-wrap:pretty; }
      .by { padding-block-end:1em; border-block-end:1px solid var(--reader-edge); }
      .body a { text-decoration:underline; text-decoration-color:var(--reader-light); text-underline-offset:.16em; }
      .body a:focus-visible { outline-color:var(--reader-light); }
      .body blockquote { margin-inline:0; padding-inline-start:1em; border-inline-start:2px solid var(--reader-edge); }
      .body :is(pre,table) { max-inline-size:100%; overflow-wrap:anywhere; }
    }
    /* On paper: the whole article, black on white, without the toolbar */
    @media print {
      :host { position:static !important }
      .wrap, main { position:static; display:block; overflow:visible; opacity:1 !important; background:#fff !important; color:#000 !important }
      .bar { display:none }
      :focus-visible { outline:0 !important }
      main > article { margin:0; padding:0; max-width:none !important; font-size:11.5pt !important; line-height:1.5 !important }
      .by { color:#444 !important }
      a { color:#000 !important }
      h1, h2, h3, h4 { break-after:avoid }
      img, figure, blockquote, tr { break-inside:avoid }
      .body table { display:table; width:100%; table-layout:fixed; overflow:visible }
      .body :is(th,td,pre,code) { overflow-wrap:anywhere; word-break:break-word }
      .body pre { white-space:pre-wrap; overflow:visible }

    }`);
  root.adoptedStyleSheets = [sheet];
  const paper = new CSSStyleSheet(); // the page behind stays off the paper
  paper.replaceSync('@media print { body, :root > :not(head, #__sultan_reader) { display:none !important } :root { overflow:visible !important; height:auto !important; background:#fff !important } }');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, paper];
  const sizer = (a, text) => { const b = make('button', { textContent: text }); b.dataset.a = a; return b; };
  root.append(make('div', { className: 'wrap', role: 'dialog', ariaModal: 'true' },
    make('div', { className: 'bar' }, make('div', { className: 'size' }, sizer('smaller', 'A\u2212'), make('output'), sizer('bigger', 'A+'))),
    make('main', { tabIndex: 0 }, make('article', {}, make('h1', { id: 'reader-title' }), make('div', { className: 'by' }), make('div', { className: 'body' })))));
  root.querySelector('.wrap').setAttribute('aria-labelledby', 'reader-title');
  const wrap = root.querySelector('.wrap');
  const bar = root.querySelector('.bar');
  const article = root.querySelector('article');
  const smaller = root.querySelector('[data-a=smaller]');
  const bigger = root.querySelector('[data-a=bigger]');
  const labelButton = (btn, text) => { btn.title = text; btn.setAttribute('aria-label', text); };
  labelButton(smaller, labels.smaller);
  labelButton(bigger, labels.bigger);
  bar.lang = lang;
  bar.dir = /^(ar|fa|he|ur)\b/.test(lang) ? 'rtl' : 'ltr';
  article.dir = art.dir === 'rtl' || art.dir === 'ltr' ? art.dir : 'auto';
  root.querySelector('h1').textContent = art.title || document.title;
  const number = new Intl.NumberFormat(lang);
  root.querySelector('.by').textContent = [art.byline, art.siteName,
    number.format(Math.max(1, Math.round((art.length || 0) / 1100))) + ' ' + labels.min].filter(Boolean).join(' · ');
  const body = root.querySelector('.body');
  art.content.querySelectorAll('script,style,iframe,object,embed,form').forEach(node => node.remove());
  for (const node of [art.content, ...art.content.querySelectorAll('*')]) {
    for (const attr of node.getAttributeNames()) if (attr.startsWith('on')) node.removeAttribute(attr);
  }
  body.append(document.adoptNode(art.content)); // cleaned before it reaches this page

  // A normal fragment jump would scroll the document behind the closed
  // shadow root. Keep same-page footnotes and backlinks inside Reader.
  body.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link?.hash || link.hasAttribute('download') || (link.target && link.target !== '_self') ||
        link.href.split('#')[0] !== location.href.split('#')[0]) return;
    let id;
    try { id = decodeURIComponent(link.hash.slice(1)); } catch { return; }
    const target = root.getElementById(id);
    if (!target || !body.contains(target)) return;
    event.preventDefault();
    target.scrollIntoView({ block: 'start' });
    if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  });

  const paint = () => {
    const [bg, text, secondary] = themes[prefs.theme];
    wrap.dataset.theme = prefs.theme;
    wrap.style.colorScheme = ['dark', 'trace'].includes(prefs.theme) ? 'dark' : 'light';
    wrap.style.background = bg;
    wrap.style.color = text;
    root.querySelector('.by').style.color = secondary;
    const fallback = ['serif', 'sans-serif', 'monospace'][fonts.indexOf(prefs.font)];
    Object.assign(article.style, { fontFamily: prefs.font + ', ' + fallback, maxWidth: prefs.width + 'px',
      fontSize: prefs.size + 'px', lineHeight: String(prefs.spacing) });
    root.querySelector('output').textContent = number.format(prefs.size);
    const focused = root.activeElement;
    smaller.disabled = prefs.size <= 14;
    bigger.disabled = prefs.size >= 34;
    // Disabling a focused button otherwise drops focus back to the page.
    if (focused === smaller && smaller.disabled) bigger.focus();
    if (focused === bigger && bigger.disabled) smaller.focus();
  };
  // Resolve only on a real change or close. No polling and no page-visible IPC bridge.
  let pending = null, changed = false;
  function changedStyle() {
    paint();
    if (pending) { pending({ ...prefs }); pending = null; }
    else changed = true;
  }
  function select(key, title, choices, format) {
    const label = document.createElement('label');
    label.textContent = title;
    const field = document.createElement('select');
    field.dataset.a = key;
    for (const choice of choices) field.append(new Option(format(choice), String(choice)));
    field.value = String(prefs[key]);
    field.onchange = () => {
      const value = choices[field.selectedIndex];
      if (value === undefined) return;
      prefs[key] = value;
      changedStyle();
    };
    label.append(field);
    bar.append(label);
  }
  select('font', labels.font, fonts, name => name);
  select('width', labels.width, widths, value => number.format(value) + ' px');
  select('spacing', labels.spacing, spacing, value => number.format(value));
  select('theme', labels.theme, ['light', 'sepia', 'dark', 'trace'], name => labels[name]);
  smaller.onclick = () => { prefs.size = Math.max(14, prefs.size - 2); changedStyle(); };
  bigger.onclick = () => { prefs.size = Math.min(34, prefs.size + 2); changedStyle(); };
  const previous = document.activeElement;
  const background = document.body, wasInert = background?.inert;
  const overflow = document.documentElement.style.overflow;
  // A finite opacity-only fade. The host still covers the page until teardown;
  // no timer, layout animation or animation that can keep running in the background.
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const forced = matchMedia('(forced-colors: active)');
  const mayFade = () => motion === 'full' && !reduced.matches && !forced.matches && !document.hidden;
  let fade = null, closing = null, closed = false;
  const cancelFade = () => { if (fade) { fade.cancel(); fade = null; } };
  const finishClose = () => {
    if (closed) return;
    closed = true;
    cancelFade();
    host.remove();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== paper);
    document.documentElement.style.overflow = overflow;
    if (background) background.inert = wasInert;
    removeEventListener('keydown', onKey, true);
    removeEventListener('pagehide', finishClose);
    document.removeEventListener('visibilitychange', refreshMotion);
    reduced.removeEventListener('change', refreshMotion);
    forced.removeEventListener('change', refreshMotion);
    observer.disconnect();
    delete window.__sultanReader;
    if (pending) { pending(null); pending = null; }
    if (previous?.isConnected && !document.hidden) previous.focus({ preventScroll: true });
  };
  function refreshMotion() {
    if (mayFade()) return;
    if (closing) finishClose(); else cancelFade();
  }
  function setMotion(value) { motion = value; refreshMotion(); }
  const close = (nextMotion) => {
    if (typeof nextMotion === 'string') setMotion(nextMotion);
    if (closed) return Promise.resolve();
    if (closing) return closing;
    if (!mayFade() || !host.isConnected) { finishClose(); return Promise.resolve(); }
    const opacity = getComputedStyle(wrap).opacity;
    cancelFade();
    fade = wrap.animate([{ opacity }, { opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' });
    closing = fade.finished.catch(() => {}).then(finishClose);
    return closing;
  };
  const onKey = e => {
    if (e.isComposing || e.defaultPrevented) return;
    if (closing) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    const edge = e.shiftKey ? stops.find(canFocus) : stops.findLast(canFocus);
    if (root.activeElement && root.activeElement !== edge) return;
    const target = e.shiftKey ? stops.findLast(canFocus) : stops.find(canFocus);
    if (!target) return;
    e.preventDefault();
    target.focus();
  };
  const observer = new MutationObserver(() => { if (!host.isConnected) finishClose(); });
  const button = document.createElement('button');
  button.textContent = labels.close;
  button.dataset.a = 'close';
  button.onclick = close;
  bar.append(button);
  // The reader tree is built once. Check only the current tab boundary,
  // keeping disabled buttons and collapsed sections out of the cycle.
  const stops = [...root.querySelectorAll('button, select, a[href], [tabindex], summary, audio[controls], video[controls]')];
  const canFocus = node => node.tabIndex >= 0 && !node.disabled && node.getClientRects().length &&
    !node.closest('[inert]') && getComputedStyle(node).visibility === 'visible';
  window.__sultanReader = {
    id, close, setMotion, next: () => {
      if (changed) { changed = false; return { ...prefs }; }
      return new Promise(resolve => { pending = resolve; });
    },
  };
  addEventListener('pagehide', finishClose, { once: true });
  document.addEventListener('visibilitychange', refreshMotion);
  reduced.addEventListener('change', refreshMotion);
  forced.addEventListener('change', refreshMotion);
  addEventListener('keydown', onKey, true);
  document.documentElement.style.overflow = 'hidden';
  paint();
  document.documentElement.appendChild(host);
  if (background) background.inert = true;
  observer.observe(document.documentElement, { childList: true });
  root.querySelector('main').focus();
  if (mayFade()) {
    fade = wrap.animate([{ opacity: .8 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
    fade.finished.catch(() => {});
  }
  return { opened: true };
}

function script(id, url, lang, T, stored, motion = 'off') {
  const labels = {
    smaller: T('Smaller text'), bigger: T('Larger text'), theme: T('Colours'), close: T('Close reader'),
    min: T('min read'), font: T('Font'), width: T('Text width'), spacing: T('Line spacing'),
    dark: T('Dark'), light: T('Light'), sepia: T('Sepia'), trace: T('Trace'),
  };
  const args = { id, url, lang, labels, prefs: preferences(stored), fonts, widths, spacing, themes, motion: motion === 'full' ? 'full' : 'off' };
  return '(' + showReader.toString() + ')(' + JSON.stringify(args) + ')';
}
async function follow(id, execute, save) {
  const next = 'window.__sultanReader?.id === ' + id + ' ? window.__sultanReader.next() : null';
  for (;;) {
    const result = await execute(next);
    if (!result || !save(preferences(result))) return;
  }
}
module.exports = { preferences, script, follow };
