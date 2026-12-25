// Two swords clash when Sultan starts: once per start, never in the way of the password, and only if wanted. Run: node test/startup-swords.js
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, start, step, done } = require('./app');
const folder = (settings) => { const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-swords-')); fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ idleMinutes: 0, ...settings })); return ud; };
const asked = (lock) => lock.evaluate(() => new URLSearchParams(location.search).get('swords'));
// Plays the lock page again from its first frame, with motion allowed (test machines often have it off) and the sound listened to
const replay = async (lock, motion = 'no-preference') => {
  await lock.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion }]);
  await lock.evaluateOnNewDocument(() => { window.heard = []; const real = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { heard.push(performance.now()); return real.call(this); }; });
  await lock.reload({ waitUntil: 'domcontentloaded' });
};
const there = (lock) => lock.evaluate(() => !!document.getElementById('swords'));
(async () => {
  const ud = folder({ uiSoundVolume: 20 });
  let s = await start(ud);
  let lock = await s.find('lock.html');
  await step('a start asks for the swords, at the chosen volume', async () => (await asked(lock)) === '20');
  await step('they clash with sound and are gone within two seconds', async () => {
    await replay(lock);
    if (!await there(lock)) return 'no swords';
    if (process.env.SHOTS) for (const ms of [200, 380, 480, 700]) { await lock.evaluate((t) => { for (const a of document.querySelector('#swords').getAnimations({ subtree: true })) { a.pause(); a.currentTime = t; } }, ms); await lock.screenshot({ path: path.join(process.env.SHOTS, 'swords-' + ms + '.png') }); }
    if (process.env.SHOTS) await replay(lock);
    await sleep(2000);
    const heard = await lock.evaluate(() => heard.length);
    return (!await there(lock) && heard > 0) || { there: await there(lock), heard };
  });
  await step('typing goes into the password box and ends them without a sound', async () => {
    await replay(lock);
    await lock.waitForFunction(() => document.activeElement?.id === 'pw');
    await lock.keyboard.type('a');
    const now = await lock.evaluate(() => [document.getElementById('pw').value, !!document.getElementById('swords')]);
    await sleep(600);
    return (now[0] === 'a' && !now[1] && await lock.evaluate(() => heard.length) === 0) || now;
  });
  await step('no swords when Windows asks for less motion', async () => { await replay(lock, 'reduce'); return !await there(lock); });
  await step('no swords when Animations is off', async () => {
    await lock.evaluate(() => localStorage.setItem('sultan-motion', 'off')); await replay(lock);
    const shown = await there(lock); await lock.evaluate(() => localStorage.removeItem('sultan-motion')); return !shown;
  });
  await s.unlock('swords-test-12', true);
  await step('the switch is in Settings and is saved', () => s.main.evaluate(async () => { await saveSetting({ startupSwords: false }); return settings.startupSwords === false && TOGGLES.some((t) => t[0] === 'startupSwords'); }));
  await s.main.evaluate(() => saveSetting({ startupSwords: true }));
  await step('locking brings no swords', async () => { s.main.evaluate(() => window.sultan.lock()).catch(() => {}); lock = await s.find('lock.html'); return (await asked(lock)) === null; });
  await s.kill();
  for (const [why, settings] of [['switched off', { startupSwords: false }], ['Sultan shows as Documents', { disguise: true }]]) {
    s = await start(folder(settings));
    lock = await s.find('lock.html');
    await step('no swords when ' + why, async () => (await asked(lock)) === null);
    await s.kill();
  }
  done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
