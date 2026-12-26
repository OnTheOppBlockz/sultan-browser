// Why Sultan locked or closed when nobody pressed "lock": without this, a rare crash leaves nothing to look at.
// One small file on this PC with the time and the technical reason. Never an address, a name or anything you typed, and nothing is
// sent anywhere. "Erase everything" takes it along.
const fs = require('fs');
const KEEP = 20;

module.exports = (file, version) => (why, detail = '') => {
  try {
    let old = [];
    try { old = fs.readFileSync(file(), 'utf8').split('\n').filter(Boolean); } catch { /* the first one */ }
    // of an error only its kind and the places in Sultan's own code: a message may hold what a page was called
    const about = detail instanceof Error ? detail.name + (String(detail.stack).match(/[\w-]+\.js:\d+/g) || []).slice(0, 6).map((x) => ' ' + x).join('') : String(detail);
    old.push([new Date().toISOString().slice(0, 19) + 'Z', 'Sultan ' + version, why, about.replace(/\s+/g, ' ').slice(0, 200)].filter(Boolean).join(' | '));
    fs.writeFileSync(file(), old.slice(-KEEP).join('\n') + '\n');
  } catch { /* a full disk must not make it worse */ }
};
