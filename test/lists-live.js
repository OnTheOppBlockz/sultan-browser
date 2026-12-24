// Every filter list Sultan uses can be fetched and read:  node test/lists-live.js   (needs the internet)
const fs = require('fs');
const path = require('path');
const { FiltersEngine } = require('@ghostery/adblocker');
const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
const block = main.slice(main.indexOf('const FILTER_LISTS = ['), main.indexOf('];', main.indexOf('const FILTER_LISTS = [')));
const lists = [...block.matchAll(/^\s*'(https:[^']+)'/gm)].map((m) => m[1]);
(async () => {
  let failed = lists.length < 10;
  for (const url of lists) {
    try {
      const res = await fetch(url), text = await res.text();
      const engine = FiltersEngine.parse(text, { loadExtendedSelectors: true });
      const { networkFilters, cosmeticFilters } = engine.getFilters();
      const good = res.ok && networkFilters.length + cosmeticFilters.length > 20;
      console.log((good ? 'PASS' : 'FAIL') + `  ${url}  ${Math.round(text.length / 1024)} KB, ${networkFilters.length} blocking and ${cosmeticFilters.length} hiding rules`);
      failed ||= !good;
    } catch (e) { console.log('FAIL  ' + url + '  ' + e.message); failed = true; }
  }
  process.exit(failed ? 1 : 0);
})();
