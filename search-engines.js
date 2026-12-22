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

  function preferences(patch) {
    if (patch.searchEngine === 'custom' && custom(patch.searchTemplate)) {
      return { searchEngine: 'custom', searchTemplate: patch.searchTemplate };
    }
    if (typeof patch.searchEngine === 'string' && Object.hasOwn(engines, patch.searchEngine)) {
      return { searchEngine: patch.searchEngine };
    }
    return {};
  }

  return { engines, custom, selected, url, preferences };
})();
if (typeof module !== 'undefined') module.exports = SultanSearch;
