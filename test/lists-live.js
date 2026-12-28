// Every filter list Sultan uses can be fetched and read:  node test/lists-live.js   (needs the internet)
const fs = require('fs');
const path = require('path');
const { FiltersEngine } = require('@ghostery/adblocker');
const { CORE, EXTRA, regional, clean } = require('../filter-lists');
const codes = fs.readdirSync(path.join(__dirname, '../i18n-src')).map((f) => f.slice(0, -4));
const extra = [...EXTRA, ...regional([...codes, 'is', 'mk', 'sq'])], lists = [...CORE, ...extra];
(async () => {
  let failed = lists.length < 40;
  for (const url of lists) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) }), text = await res.text();
      const engine = FiltersEngine.parse(clean(text, url), { loadExtendedSelectors: true });
      const { networkFilters, cosmeticFilters } = engine.getFilters();
      const good = res.ok && networkFilters.length + cosmeticFilters.length > 20;
      console.log((good ? 'PASS' : extra.includes(url) ? 'WARN' : 'FAIL') + `  ${url}  ${Math.round(text.length / 1024)} KB, ${networkFilters.length} blocking and ${cosmeticFilters.length} hiding rules`);
      failed ||= !good && !extra.includes(url); // Sultan works without the extra ones
    } catch (e) { const soft = extra.includes(url); console.log((soft ? 'WARN  ' : 'FAIL  ') + url + '  ' + require('./error-detail').errorDetail(e)); failed ||= !soft; }
  }
  process.exit(failed ? 1 : 0);
})();
