// Real Electron renderer regression; decode/encode failures are deliberately injected.
// No native file dialogs or clipboard data are touched by this helper.
'use strict';
const assert = require('node:assert/strict');

module.exports = async function snapshotNativeRetry(main, expected) {
  const actions = '.snapshot .shot-actions button';
  const canvas = '.shot-stage canvas';
  const wait = predicate => main.waitForFunction(predicate, { timeout: 10000 });
  const stateKey = '__astra7SnapshotFailureFixture';
  await main.evaluate(key => {
    const originalDecode = Image.prototype.decode;
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    const state = window[key] = { originalDecode, originalToBlob, decodeFailures: 0, encodes: 0 };
    Image.prototype.decode = function (...args) {
      if (this.src.startsWith('data:image/png') && !state.decodeFailures) {
        state.decodeFailures++;
        Image.prototype.decode = originalDecode;
        return Promise.reject(new Error('Injected fixture decode failure'));
      }
      return originalDecode.apply(this, args);
    };
  }, stateKey);
  try {
    await main.evaluate(() => HOTKEYS.snapshot());
    await main.waitForSelector(actions, { visible: true, timeout: 10000 });
    await main.focus(actions + ':nth-child(1)');
    await main.keyboard.press('Enter');
    await wait(() => document.querySelector('.snapshot [role=status]')?.textContent === T('Snapshot failed'));
    const failed = await main.evaluate(() => ({
      choices: Array.from(document.querySelectorAll('.snapshot .shot-actions button'), b => b.textContent),
      expected: ['Visible area', 'Select region', 'Full page'].map(key => T(key)),
      focused: document.activeElement?.textContent, expectedFocus: T('Visible area'),
      stageClear: !document.querySelector('.shot-stage canvas')
    }));
    assert.deepEqual(failed.choices, failed.expected);
    assert.equal(failed.focused, failed.expectedFocus);
    assert.equal(failed.stageClear, true);
    assert.equal(await main.evaluate(key => window[key].decodeFailures, stateKey), 1);
    await main.keyboard.press('Enter');
    await main.waitForSelector(canvas, { timeout: 10000 });
    assert.deepEqual(await main.$eval(canvas, c => ({ w: c.width, h: c.height })), expected);
    assert.equal(await main.evaluate(() => document.activeElement?.textContent === T('Pen')), true);
    console.log('PASS  real Electron renderer injected decode failure restores keyboard capture choices and retry canvas');

    // Hold PNG encoding before any native Save call; fail it after checking the actual DOM.
    await main.evaluate(key => {
      const state = window[key];
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
        if (this !== document.querySelector('.shot-stage canvas')) return state.originalToBlob.call(this, callback, ...args);
        state.encodes++;
        state.finishEncode = () => callback(null);
      };
    }, stateKey);
    await main.focus(actions + ':nth-child(5)');
    await main.keyboard.press('Enter');
    await wait(() => {
      const a = document.querySelectorAll('.snapshot .shot-actions button');
      return a.length === 5 && a[3].disabled && a[4].disabled && document.activeElement?.textContent === T('Close');
    });
    await main.$eval(actions + ':nth-child(4)', b => b.click());
    assert.equal(await main.evaluate(key => window[key].encodes, stateKey), 1);
    await main.evaluate(key => window[key].finishEncode(), stateKey);
    await wait(() => {
      const a = document.querySelectorAll('.snapshot .shot-actions button');
      return a.length === 5 && !a[3].disabled && !a[4].disabled && document.activeElement === a[4]
        && document.querySelector('.snapshot [role=status]')?.textContent === T('Snapshot failed');
    });
    console.log('PASS  real Electron renderer pending export disables both controls and restores keyboard focus after injected encode failure');
  } finally {
    await main.evaluate(key => {
      const state = window[key];
      if (state) {
        Image.prototype.decode = state.originalDecode;
        HTMLCanvasElement.prototype.toBlob = state.originalToBlob;
        delete window[key];
      }
      pageSnapshot.cancel();
    }, stateKey);
  }
  await main.waitForSelector('.snapshot', { hidden: true, timeout: 10000 });
};
