'use strict';
const assert = require('node:assert/strict');
const { pressChord } = require('./native-keyboard-chord-350');
async function check(chord, expected, failDown, failUp) {
  const calls = [];
  const keyboard = {
    async press(key) { calls.push('press:' + key); },
    async down(key) { calls.push('down:' + key); if (key === failDown) throw Error('down failed'); },
    async up(key) { calls.push('up:' + key); if (key === failUp) throw Error('up failed'); },
  };
  if (failDown || failUp) await assert.rejects(pressChord(keyboard, chord));
  else await pressChord(keyboard, chord);
  assert.deepEqual(calls, expected);
}
(async () => {
  await check('Control+l', ['down:Control','down:l','up:l','up:Control']);
  await check('Control+Shift+x', ['down:Control','down:Shift','down:x','up:x','up:Shift','up:Control']);
  await check('Tab', ['down:Tab','up:Tab']);
  await check('Shift+Tab', ['down:Shift','down:Tab','up:Tab','up:Shift']);
  await check('Control+Shift+x', ['down:Control','down:Shift','down:x','up:Shift','up:Control'], 'x');
  await check('Control+Shift+x', ['down:Control','down:Shift','down:x','up:x','up:Shift','up:Control'], null, 'x');
  console.log('PASS physical chord order, single keys, and cleanup despite dispatch failure');
})().catch(error => { console.error(error); process.exitCode = 1; });
