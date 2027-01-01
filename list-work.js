'use strict';
// The heavy work of a list refresh: turning megabytes of text into the ad blocker's and the site check's finished form.
// It runs in a process of its own that ends right after, so the browser never stutters and gets all the memory back.
const siteLists = require('./site-lists'), filterLists = require('./filter-lists'), urlSkip = require('./url-skip'), popupAds = require('./popup-ads'), aimed = require('./aimed-rules');

// Players and pages that wait for one of these get uBlock's quiet copy wherever the lists stop the real one (redirect-rule
// never stops anything by itself). Without it a film may never start.
const QUIET = ['||imasdk.googleapis.com/js/sdkloader/ima3.js$script,redirect-rule=google-ima.js', '||securepubads.g.doubleclick.net/tag/js/gpt.js$script,redirect-rule=googletagservices_gpt.js',
  '||googletagservices.com/tag/js/gpt.js$script,redirect-rule=googletagservices_gpt.js', '||pagead2.googlesyndication.com/pagead/js/adsbygoogle.js$script,redirect-rule=googlesyndication_adsbygoogle.js'];

const jobs = {
  // texts: [[address, text]], resources: uBlock Origin's script library
  ads({ texts, resources, refresh }) {
    const decision = refresh && filterLists.refreshDecision({ ...refresh, texts });
    if (decision?.hold) return { decision };
    const { FiltersEngine, NetworkFilter } = require('@ghostery/adblocker');
    const left = texts.map(() => []), clean = texts.map(([url, text], i) => filterLists.clean(text, url, left[i]));
    const forEngine = [], aims = [];
    // Most list text has no destination option at all. Keep that string
    // byte-identical; for the rest collect destination rules in the same
    // traversal that excludes engine-misread rules.
    for (let i = 0; i < clean.length; i++) {
      const text = clean[i], url = texts[i][0], destinations = [];
      if (!text.includes('to=')) forEngine.push(text);
      else forEngine.push(text.split('\n').filter(line => {
        if (!line.includes('to=')) return true;
        destinations.push(line);
        return !aimed.misread(line);
      }).join('\n'));
      aims.push([[...left[i], ...destinations], url.startsWith('https://ublockorigin.github.io/uAssets/'), url.includes('/badware')]);
    }
    const unread = new Set(left.flat());
    const readable = (line) => { try { return !unread.has(line) && !aimed.misread(line) && !!NetworkFilter.parse(line); } catch { return false; } };
    const engine = FiltersEngine.parse([...forEngine, ...(resources ? QUIET : [])].join('\n'), { loadExtendedSelectors: true, loadCosmeticFilters: true, loadNetworkFilters: true });
    if (resources) engine.updateResources(resources, '' + resources.length);
    return { decision, engine: engine.serialize(), popups: { ...popupAds.parse(clean), aimed: aimed.parse(aims, readable), skip: urlSkip.parse(texts.map((t) => t[1])) } }; // (clean leaves those rules out: the engine would misread them)
  },
  sites: siteLists.build,
};

// From Sultan's main process. If the helper can't start, the work is done here instead.
function run(job, data) {
  return new Promise((resolve, reject) => {
    let child, settled = false;
    const here = (why) => { if (settled) return; settled = true; console.error('List helper: ' + why); try { resolve(jobs[job](data)); } catch (e) { reject(e); } };
    try { child = require('electron').utilityProcess.fork(__filename, [], { serviceName: 'Sultan lists' }); } catch (e) { here(e.message); return; }
    child.once('spawn', () => child.postMessage({ job, data }));
    child.once('message', (m) => { settled = true; child.kill(); if (m.error) reject(new Error(m.error)); else resolve(m.result); });
    child.once('exit', (code) => here('ended early (' + code + ')'));
  });
}
if (process.parentPort) process.parentPort.once('message', ({ data: { job, data } }) => {
  try { process.parentPort.postMessage({ result: jobs[job](data) }); } catch (e) { process.parentPort.postMessage({ error: e.message }); }
});
module.exports = { run };
