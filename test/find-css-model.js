// Model the Electron insertCSS/removeInsertedCSS contract and navigation races.
// node --test test/find-css-model.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { searchGuest } = require('../find-page');
const query = { query: 'cat', whole: true, all: true };

function fixture() {
  let url = 'https://example.test/#one', count = 0;
  const styles = new Set();
  const wc = {
    mainFrame: {},
    getURL: () => url,
    isDestroyed: () => false,
    async insertCSS() {
      const key = String(++count);
      styles.add(key);
      return key;
    },
    async removeInsertedCSS(key) { styles.delete(key); },
    async executeJavaScriptInIsolatedWorld(_, [{code}]) {
      return code === '!!globalThis.sultanObserver' ? true : { matches: 1 };
    },
  };
  return { wc, styles, navigate(next) { url = next; } };
}

test('repeated searches in one document reuse one registration', async () => {
  const { wc, styles } = fixture();
  await searchGuest(wc, query);
  await searchGuest(wc, query);
  assert.equal(styles.size, 1);
  await searchGuest(wc, { query: '' });
  assert.equal(styles.size, 0);
});

test('URL changes retaining a frame do not leak highlight CSS', async () => {
  const f = fixture();
  await searchGuest(f.wc, query);
  for (let i = 0; i < 10; i++) {
    f.navigate('https://example.test/#' + i);
    await searchGuest(f.wc, query);
    assert.equal(f.styles.size, 1);
  }
  await searchGuest(f.wc, { query: '' });
  assert.equal(f.styles.size, 0);
});

test('expired CSS key after document replacement does not prevent new search', async () => {
  const f = fixture();
  await searchGuest(f.wc, query);
  f.styles.clear();
  f.wc.mainFrame = {};
  f.navigate('https://example.test/other');
  const remove = f.wc.removeInsertedCSS;
  f.wc.removeInsertedCSS = async key => {
    if (!f.styles.has(key)) throw new Error('registration expired');
    return remove(key);
  };
  assert.deepEqual(await searchGuest(f.wc, query), { matches: 1 });
  assert.equal(f.styles.size, 1);
});

test('navigation while removing prior CSS aborts stale queued search', async () => {
  const f = fixture();
  await searchGuest(f.wc, query);
  f.navigate('https://example.test/#two');
  const remove = f.wc.removeInsertedCSS;
  f.wc.removeInsertedCSS = async key => {
    await remove(key);
    f.navigate('https://example.test/#three');
  };
  assert.equal(await searchGuest(f.wc, query), null);
  assert.equal(f.styles.size, 0);
  assert.deepEqual(await searchGuest(f.wc, query), { matches: 1 });
  assert.equal(f.styles.size, 1);
});
