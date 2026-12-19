// Sultan's interface languages: the same 55 languages Chrome's own interface comes in.
// Translations live in i18n/<code>.json as { "English text": "translated text" }; anything missing stays English.
(function (root) {
  const LANGUAGES = [
    ['af', 'Afrikaans'], ['am', '\u12a0\u121b\u122d\u129b'], ['ar', '\u0627\u0644\u0639\u0631\u0628\u064a\u0629'], ['bg', '\u0411\u044a\u043b\u0433\u0430\u0440\u0441\u043a\u0438'],
    ['bn', '\u09ac\u09be\u0982\u09b2\u09be'], ['ca', 'Catal\u00e0'], ['cs', '\u010ce\u0161tina'], ['da', 'Dansk'], ['de', 'Deutsch'],
    ['el', '\u0395\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac'], ['en-GB', 'English (UK)'], ['en-US', 'English (US)'], ['es', 'Espa\u00f1ol'],
    ['es-419', 'Espa\u00f1ol (Latinoam\u00e9rica)'], ['et', 'Eesti'], ['fa', '\u0641\u0627\u0631\u0633\u06cc'], ['fi', 'Suomi'], ['fil', 'Filipino'],
    ['fr', 'Fran\u00e7ais'], ['gu', '\u0a97\u0ac1\u0a9c\u0ab0\u0abe\u0aa4\u0ac0'], ['he', '\u05e2\u05d1\u05e8\u05d9\u05ea'], ['hi', '\u0939\u093f\u0928\u094d\u0926\u0940'],
    ['hr', 'Hrvatski'], ['hu', 'Magyar'], ['id', 'Bahasa Indonesia'], ['it', 'Italiano'], ['ja', '\u65e5\u672c\u8a9e'],
    ['kn', '\u0c95\u0ca8\u0ccd\u0ca8\u0ca1'], ['ko', '\ud55c\uad6d\uc5b4'], ['lt', 'Lietuvi\u0173'], ['lv', 'Latvie\u0161u'],
    ['ml', '\u0d2e\u0d32\u0d2f\u0d3e\u0d33\u0d02'], ['mr', '\u092e\u0930\u093e\u0920\u0940'], ['ms', 'Bahasa Melayu'], ['nb', 'Norsk bokm\u00e5l'],
    ['nl', 'Nederlands'], ['pl', 'Polski'], ['pt-BR', 'Portugu\u00eas (Brasil)'], ['pt-PT', 'Portugu\u00eas (Portugal)'], ['ro', 'Rom\u00e2n\u0103'],
    ['ru', '\u0420\u0443\u0441\u0441\u043a\u0438\u0439'], ['sk', 'Sloven\u010dina'], ['sl', 'Sloven\u0161\u010dina'], ['sr', '\u0421\u0440\u043f\u0441\u043a\u0438'],
    ['sv', 'Svenska'], ['sw', 'Kiswahili'], ['ta', '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd'], ['te', '\u0c24\u0c46\u0c32\u0c41\u0c17\u0c41'], ['th', '\u0e44\u0e17\u0e22'],
    ['tr', 'T\u00fcrk\u00e7e'], ['uk', '\u0423\u043a\u0440\u0430\u0457\u043d\u0441\u044c\u043a\u0430'], ['ur', '\u0627\u0631\u062f\u0648'], ['vi', 'Ti\u1ebfng Vi\u1ec7t'],
    ['zh-CN', '\u4e2d\u6587\uff08\u7b80\u4f53\uff09'], ['zh-TW', '\u4e2d\u6587\uff08\u7e41\u9ad4\uff09'],
  ];
  const CODES = LANGUAGES.map((l) => l[0]);
  const RTL = ['ar', 'fa', 'he', 'ur'];

  // The closest of Sultan's languages to a system language like "de-AT", "es-MX" or "zh-HK"
  function bestLanguage(tag) {
    if (!tag || typeof tag !== 'string') return 'en-US';
    const t = tag.replace('_', '-');
    const exact = CODES.find((c) => c.toLowerCase() === t.toLowerCase());
    if (exact) return exact;
    const [base, region = ''] = t.toLowerCase().split('-');
    const r = region.toUpperCase();
    if (base === 'en') return ['GB', 'IE', 'AU', 'NZ', 'IN', 'ZA'].includes(r) ? 'en-GB' : 'en-US';
    if (base === 'es') return !r || r === 'ES' ? 'es' : 'es-419';
    if (base === 'pt') return r === 'PT' || r === 'AO' || r === 'MZ' ? 'pt-PT' : 'pt-BR';
    if (base === 'zh') return ['TW', 'HK', 'MO', 'HANT'].includes(r) ? 'zh-TW' : 'zh-CN';
    if (base === 'no' || base === 'nn') return 'nb';
    if (base === 'tl') return 'fil';
    if (base === 'iw') return 'he';
    if (base === 'in') return 'id';
    if (base === 'bs' || base === 'sh') return 'hr';
    return CODES.find((c) => c.split('-')[0] === base) || 'en-US';
  }

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isLetter = (ch) => !!ch && /[A-Za-z\u00c0-\u024f]/.test(ch);

  // t(text): the translation of an exact interface text; texts built from pieces (like "Hidden on " + site + ".")
  // get each known piece of two or more words translated in place.
  function makeTranslator(dict) {
    const exact = new Map();
    for (const [k, v] of Object.entries(dict || {})) if (typeof v === 'string' && v && k !== v) exact.set(k, v);
    // pieces of built-up texts: anything of two or more words, and fragments that start or end with a space ("Zoom ", " for \u201c")
    const pieces = [...exact.keys()].filter((k) => (/\S\s+\S/.test(k) && k.trim().length >= 6) || (/^\s|\s$/.test(k) && k.trim().length >= 3)).sort((a, b) => b.length - a.length);
    const re = pieces.length ? new RegExp(pieces.map(esc).join('|'), 'g') : null;
    const cache = new Map();
    const t = function (s) {
      if (typeof s !== 'string' || !s || !exact.size) return s;
      const hit = exact.get(s);
      if (hit !== undefined) return hit;
      const trimmed = s.trim();
      if (trimmed !== s) { const h = exact.get(trimmed); if (h !== undefined) return s.replace(trimmed, () => h); }
      if (!re || !/[A-Za-z]/.test(s)) return s;
      const known = cache.get(s);
      if (known !== undefined) return known;
      // a piece must not sit inside a longer word (only checked on the sides where the piece itself has a letter)
      const out = s.replace(re, (m, at, all) => ((isLetter(m[0]) && isLetter(all[at - 1])) || (isLetter(m[m.length - 1]) && isLetter(all[at + m.length])) ? m : exact.get(m)));
      if (cache.size > 4000) cache.clear();
      cache.set(s, out);
      return out;
    };
    t.size = exact.size;
    return t;
  }

  const api = { LANGUAGES, CODES, RTL, bestLanguage, makeTranslator };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SultanI18n = api;
})(typeof window !== 'undefined' ? window : this);
