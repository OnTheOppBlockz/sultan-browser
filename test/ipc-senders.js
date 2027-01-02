// Every channel into the main process looks at who is asking. A new one without that check fails here.
// (test/taken-over.js then really asks, from a page that has been taken over.) Run: node test/ipc-senders.js
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const files = require('../package.json').build.files.filter((f) => /^[\w-]+\.js$/.test(f) && !/preload/.test(f));
// The checks there are: Sultan's own window or lock screen, Sultan's own pages, a tab, or an extension's own page
const CHECK = /\b(fromUI|fromLock|verifyLock|fromErrorPage|ownPage|ownSender|loginsAllowed|canManageBookmarks|autofillAllowed|guestFrom|tabContents|tabOf|storageOf|extensionsOpen|isPage|owner)\(|\.getType\(\)|e\.senderFrame|e\.sender (===|!==)|e\.sender\.id\b/;
const OPEN = { // these may be asked by any page, and say or do nothing that matters
  'sultan:identity': 'which browser Sultan presents itself as on Google\'s sign-in page, the same for every site',
  'sultan:busy': 'a page answers the question Sultan just asked it: whether it should stay awake',
};
const found = [], bare = [];
for (const f of files) {
  const s = read(f), at = [...s.matchAll(/\bipcMain\.(?:handle|on|once)\(\s*'([^']+)'/g)];
  at.forEach((m, i) => {
    found.push(m[1]);
    // up to the next channel, but only its own statement: a check further down belongs to something else
    const body = s.slice(m.index, Math.min(at[i + 1]?.index ?? s.length, m.index + 900)).split(/\n(?=(?:async )?(?:function|const|let|class) )/)[0];
    if (!CHECK.test(body) && !OPEN[m[1]]) bare.push(f + ': ' + m[1]);
  });
}
assert.deepEqual(bare, [], 'these channels never look at who is asking');
assert.equal(new Set(found).size, found.length, 'a channel is there twice');
assert(found.length > 100, 'the channels were found');
// Pages of the internet run apart from Sultan's code, everywhere
for (const f of files) for (const m of read(f).matchAll(/webPreferences: \{([^}]*)\}/g)) {
  assert.match(m[1], /sandbox: true/, f); assert.match(m[1], /contextIsolation: true/, f); assert.match(m[1], /nodeIntegration: false/, f);
}
// What a website can see of Sultan: nothing by name. Only Sultan's own start and error pages get "sultanPage"
const guest = fs.readdirSync(path.join(__dirname, '..')).filter((f) => /preload\.js$/.test(f) && f !== 'preload.js' && f !== 'extension-preload.js').map(read).join('\n'), shown = [...guest.matchAll(/exposeInMainWorld\('(\w+)'/g)].map((m) => m[1]);
assert.deepEqual(shown, ['sultanPage']);
console.log('PASS ' + found.length + ' channels check who is asking; every page is sandboxed and isolated');
