'use strict';
// The heavy work of a list refresh: turning megabytes of text into the ad blocker's and the site check's finished form.
// It runs in a process of its own that ends right after, so the browser never stutters and gets all the memory back.
const siteLists = require('./site-lists'), filterLists = require('./filter-lists'), urlSkip = require('./url-skip');

/* ---------- pop-up ad rules, as uBlock Origin and Brave use them ---------- */
// "||ads.example^$popup": a new tab or window to that site is an ad, even after a real click
// (the see-through link laid over a video player is the classic one). Only site-wide rules are used.
function parsePopupRules(texts) {
  const block = new Set(), allow = new Set(), third = new Set();
  const HOST = /^[a-z0-9.-]+\.[a-z0-9-]+$/;
  for (const text of texts) {
    for (let line of String(text).split(/\r?\n/)) {
      line = line.trim();
      if (!line || line[0] === '!' || line[0] === '[' || line.includes('#')) continue;
      const m = /^(@@)?\|\|([^/^$*|]+)\^?(?:\|)?\$(.+)$/.exec(line);
      if (!m) continue;
      const opts = m[3].split(',').map((o) => o.trim().toLowerCase());
      if (!opts.includes('popup') || opts.some((o) => o.startsWith('domain=') || o.startsWith('from=') || o === '~popup' || o.startsWith('redirect') || o.startsWith('csp') || o.startsWith('removeparam'))) continue;
      const host = m[2].toLowerCase();
      if (!HOST.test(host)) continue;
      if (m[1]) allow.add(host);
      else if (opts.includes('third-party') || opts.includes('3p')) third.add(host);
      else block.add(host);
    }
  }
  for (const h of block) third.delete(h);
  return { block, allow, third };
}

// Players and pages that wait for one of these get uBlock's quiet copy wherever the lists stop the real one (redirect-rule
// never stops anything by itself). Without it a film may never start.
const QUIET = ['||imasdk.googleapis.com/js/sdkloader/ima3.js$script,redirect-rule=google-ima.js', '||securepubads.g.doubleclick.net/tag/js/gpt.js$script,redirect-rule=googletagservices_gpt.js',
  '||googletagservices.com/tag/js/gpt.js$script,redirect-rule=googletagservices_gpt.js', '||pagead2.googlesyndication.com/pagead/js/adsbygoogle.js$script,redirect-rule=googlesyndication_adsbygoogle.js'];

const jobs = {
  // texts: [[address, text]], resources: uBlock Origin's script library
  ads({ texts, resources }) {
    const { FiltersEngine } = require('@ghostery/adblocker');
    const clean = texts.map(([url, text]) => filterLists.clean(text, url));
    const engine = FiltersEngine.parse([...clean, ...(resources ? QUIET : [])].join('\n'), { loadExtendedSelectors: true, loadCosmeticFilters: true, loadNetworkFilters: true });
    if (resources) engine.updateResources(resources, '' + resources.length);
    const { block, allow, third } = parsePopupRules(clean);
    return { engine: engine.serialize(), popups: { block: [...block], allow: [...allow], third: [...third], skip: urlSkip.parse(texts.map((t) => t[1])) } }; // (clean leaves those rules out: the engine would misread them)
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
