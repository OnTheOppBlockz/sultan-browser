'use strict';
// The heavy work of a list refresh: turning megabytes of text into the ad blocker's and the site check's finished form.
// It runs in a process of its own that ends right after, so the browser never stutters and gets all the memory back.
const siteLists = require('./site-lists'), filterLists = require('./filter-lists'), urlSkip = require('./url-skip'), popupAds = require('./popup-ads');

// Players and pages that wait for one of these get uBlock's quiet copy wherever the lists stop the real one (redirect-rule
// never stops anything by itself). Without it a film may never start.
const QUIET = ['||imasdk.googleapis.com/js/sdkloader/ima3.js$script,redirect-rule=google-ima.js', '||securepubads.g.doubleclick.net/tag/js/gpt.js$script,redirect-rule=googletagservices_gpt.js',
  '||googletagservices.com/tag/js/gpt.js$script,redirect-rule=googletagservices_gpt.js', '||pagead2.googlesyndication.com/pagead/js/adsbygoogle.js$script,redirect-rule=googlesyndication_adsbygoogle.js'];

const jobs = {
  // texts: [[address, text]], resources: uBlock Origin's script library
  ads({ texts, resources, refresh }) {
    const choice = refresh && filterLists.chooseSources({ ...refresh, texts });
    if (choice) texts = choice.texts;
    const { FiltersEngine } = require('@ghostery/adblocker');
    const clean = texts.map(([url, text]) => filterLists.clean(text, url));
    const engine = FiltersEngine.parse([...clean, ...(resources ? QUIET : [])].join('\n'), { loadExtendedSelectors: true, loadCosmeticFilters: true, loadNetworkFilters: true });
    if (resources) engine.updateResources(resources, '' + resources.length);
    return { engine: engine.serialize(), popups: { ...popupAds.parse(clean), skip: urlSkip.parse(texts.map((t) => t[1])) }, ...(choice ? { sourceSnapshot: choice.sourceSnapshot, incomplete: choice.incomplete, usedUrls: texts.map(t => t[0]) } : {}) }; // (clean leaves those rules out: the engine would misread them)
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
