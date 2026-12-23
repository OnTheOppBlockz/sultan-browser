// Shared by the main process and trusted browser UI. This module only builds URLs.
const SultanSearch = (() => {
  const engines = {
    google: { name: 'Google', home: 'https://www.google.com/', q: 'https://www.google.com/search?q=' },
    duckduckgo: { name: 'DuckDuckGo', home: 'https://duckduckgo.com/', q: 'https://duckduckgo.com/?q=' },
    brave: { name: 'Brave Search', home: 'https://search.brave.com/', q: 'https://search.brave.com/search?q=' },
    bing: { name: 'Bing', home: 'https://www.bing.com/', q: 'https://www.bing.com/search?q=' },
    startpage: { name: 'Startpage', home: 'https://www.startpage.com/', q: 'https://www.startpage.com/do/search?query=' },
    ecosia: { name: 'Ecosia', home: 'https://www.ecosia.org/', q: 'https://www.ecosia.org/search?q=' },
  };

  function custom(value) {
    if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value) ||
        /[\s\\#\u0000-\u001f\u007f]/u.test(value) || /%(?!s|[a-f0-9]{2})/i.test(value)) return null;
    const parts = value.split('%s');
    // Exactly one substitution, inside a query value. Neither origin nor path
    // can depend on the user's search terms.
    if (parts.length !== 2 || !/[?&][^?&=]+=[^&]*$/.test(parts[0]) || !parts[0].includes('?')) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password || !url.search.includes('%s')) return null;
      const [q, suffix] = url.href.split('%s');
      return { name: url.host, home: url.origin + '/', q, suffix };
    } catch { return null; }
  }

  function selected(settings) {
    const key = settings.searchEngine;
    if (key === 'custom') return custom(settings.searchTemplate) || engines.google;
    return Object.hasOwn(engines, key) ? engines[key] : engines.google;
  }

  function url(provider, text) {
    return provider.q + encodeURIComponent(text.trim().toWellFormed()) + (provider.suffix || '');
  }

  const limit = 20;
  const keyOf = value => typeof value === 'string' ? value.trim().normalize('NFKC').toLowerCase() : '';
  const hasKeyShape = key => /^[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]{0,31}$/u.test(key);
  // Reject invisible letters and marks (fillers and variation selectors).
  const validKey = key => hasKeyShape(key) && !/\p{Default_Ignorable_Code_Point}/u.test(key);
  const shortcuts = list => readShortcuts(list, validKey);
  // Keep old rows editable without letting one invalid key disable other sites.
  const editableShortcuts = list => readShortcuts(list, hasKeyShape);
  function readShortcuts(list, accepts) {
    if (!Array.isArray(list) || list.length > limit) return null;
    const seen = new Set();
    const clean = [];
    for (const item of list) {
      const key = keyOf(item?.key);
      if (!accepts(key) || seen.has(key) || !custom(item?.template)) return null;
      seen.add(key);
      clean.push({ key, template: item.template });
    }
    return clean;
  }

  // An unrecognized or incomplete shortcut stays local. A doubled @ escapes
  // the prefix when searching for a literal handle with the default provider.
  function shortcut(settings, raw) {
    const text = raw.trim();
    if (!text.startsWith('@')) return undefined;
    if (text.startsWith('@@')) return { provider: selected(settings), query: text.slice(1) };
    const match = /^@(\S+)\s+(.+)$/su.exec(text);
    if (!match) return null;
    const key = keyOf(match[1]);
    if (!validKey(key)) return null;
    const entry = editableShortcuts(settings.siteSearch)?.find(item => item.key === key);
    return entry ? { provider: custom(entry.template), query: match[2] } : null;
  }

  function preferences(patch) {
    if (patch.searchEngine === 'custom' && custom(patch.searchTemplate)) {
      return { searchEngine: 'custom', searchTemplate: patch.searchTemplate };
    }
    if (typeof patch.searchEngine === 'string' && Object.hasOwn(engines, patch.searchEngine)) {
      return { searchEngine: patch.searchEngine };
    }
    return {};
  }

  return { engines, custom, selected, url, preferences, limit, keyOf, validKey, editableShortcuts, shortcuts, shortcut };
})();
if (typeof module !== 'undefined') module.exports = SultanSearch;
