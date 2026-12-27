// Saved tabs on two PCs that sync through one folder. Run: node test/saved-tabs-two-pcs.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-tabs2-')), folder = path.join(dir, 'cloud'); fs.mkdirSync(folder);
  const pc = async (n) => { const s = await start(path.join(dir, n), { env: { SULTAN_DIALOG_PATH: folder } }); return { s, m: await s.unlock('two-pcs-' + n + '-12', true) }; };
  const [a, b] = await Promise.all([pc('a'), pc('b')]);
  const save = (p, name, ...urls) => p.m.evaluate((name, urls) => window.sultan.savedTabsSave({ name, tabs: urls.map((u) => ({ url: 'https://' + u + '.test/', title: u })) }, true), name, urls);
  const look = (p) => p.m.evaluate(async () => { const out = []; for (const s of await window.sultan.savedTabsList()) out.push(s.name + ':' + (await window.sultan.savedTabsOpen(s.name)).map((t) => t.title).join('+')); return out.sort().join(' '); });
  const both = async (want) => { let x; for (let i = 0; i < 30; i++) { x = [await look(a), await look(b)]; if (x[0] === want && x[1] === want) return true; await sleep(3000); } return x; };
  await save(a, 'Films', 'one', 'two'); await save(b, 'Work', 'mail');
  await step('each gets what the other has', async () => { const r = await a.m.evaluate(() => window.sultan.syncStart()); if (!r.ok) return r; await sleep(1500); const j = await b.m.evaluate((c) => window.sultan.syncStart(c), await a.m.evaluate(() => window.sultan.syncCode())); return j.ok ? both('Films:one+two Work:mail') : j; });
  await step('a newer set of the same name replaces the older one as a whole', async () => { await save(b, 'Films', 'three'); return both('Films:three Work:mail'); });
  await step('what you delete stays deleted on both', async () => { await a.m.evaluate(() => window.sultan.savedTabsRemove('Work')); return both('Films:three'); });
  await step('no errors', () => !a.s.errors.length && !b.s.errors.length || [a.s.errors, b.s.errors]);
  await Promise.all([a.s.kill(), b.s.kill()]); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
