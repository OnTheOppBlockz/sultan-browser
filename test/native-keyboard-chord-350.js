'use strict';
// Puppeteer dispatches each physical key individually, including the final key.
async function pressChord(keyboard, chord) {
  const keys = chord.split('+');
  if (keys.some(key => !key)) throw new Error('Empty key in chord');
  const held = [];
  let failure;
  try {
    for (const key of keys) {
      await keyboard.down(key);
      held.push(key);
    }
  } catch (error) { failure = error; }
  finally {
    for (const key of held.reverse()) {
      try { await keyboard.up(key); }
      catch (error) { failure ||= error; }
    }
  }
  if (failure) throw failure;
}
module.exports = { pressChord };
