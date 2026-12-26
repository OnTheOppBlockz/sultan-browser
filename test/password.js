// node --test test/password.js
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const p = require('../password');

const vaultKey = crypto.randomBytes(32);
test('the right password opens the vault key, a wrong one opens nothing', async () => {
  const auth = p.passwordRecord('right password', vaultKey);
  assert.equal(auth.n, p.KDF_N);
  assert.ok(p.matches(auth, 'right password') && !p.matches(auth, 'wrong password'));
  assert.deepEqual(p.unwrapKey(auth.wrap, p.deriveVaultKey('right password', auth)), vaultKey);
  assert.equal(p.unwrapKey(auth.wrap, p.deriveVaultKey('wrong password', auth)), null);
  // worked out at the same time, the results are the same
  auth.duress = p.makeRecord('decoy password');
  const ahead = await p.stretchAhead('right password', auth), decoy = await p.stretchAhead('decoy password', auth);
  assert.ok(p.matches(auth, 'right password', ahead.hash) && !p.matches(auth.duress, 'right password', ahead.duress));
  assert.deepEqual(p.unwrapKey(auth.wrap1, ahead.lock), vaultKey, 'one calculation gives the check and the key');
  assert.equal(ahead.key, null, 'the second one is not needed');
  assert.ok(!JSON.stringify(auth).includes(ahead.lock.toString('hex')), 'what locks the key is never stored');
  const before = { ...auth }; delete before.wrap1; // from Sultan 3.1.0 or older
  const slow = await p.stretchAhead('right password', before);
  assert.deepEqual(p.unwrapKey(before.wrap, slow.key), vaultKey);
  assert.deepEqual(p.unwrapKey(p.wrapKey(vaultKey, slow.lock), ahead.lock), vaultKey, 'and gets the quick way from then on');
  assert.ok(!p.matches(auth, 'decoy password', decoy.hash) && p.matches(auth.duress, 'decoy password', decoy.duress));
  assert.equal(p.unwrapKey(auth.wrap1, decoy.lock), null);
});
test('records from Sultan 2.5.0 still open', async () => {
  const salt = crypto.randomBytes(16).toString('hex'), old = { salt, hash: crypto.scryptSync('old', Buffer.from(salt, 'hex'), 64).toString('hex') };
  assert.ok(p.matches(old, 'old') && p.matches(old, 'old', (await p.stretchAhead('old', old)).hash) && !p.matches(old, 'other'));
});
test('a damaged record is a wrong password, too little memory is an error', async () => {
  assert.equal(p.matches({}, 'x'), false);
  const big = { ...p.makeRecord('x'), n: 1 << 25 };
  assert.throws(() => p.matches(big, 'x'), (e) => e.noMemory === true);
  assert.equal((await p.stretchAhead('x', big)).hash, null);
});
test('the recovery key opens the vault key however it is typed', () => {
  const { key, record } = p.newRecovery(vaultKey);
  assert.equal(key.length, 32);
  const typed = key.toLowerCase().replace(/o/g, '0').match(/.{4}/g).join(' - ');
  assert.deepEqual(p.unwrapKey(record.wrap, p.recoveryKek(typed, record.salt)), vaultKey);
});
test('backups open with their password, also those from Sultan 2.6.0, and refuse changes', () => {
  const data = { favorites: [{ title: 'ä', url: 'https://a.test/' }] };
  const file = p.sealBackup('backup password', data);
  assert.deepEqual(p.openBackup('backup password', file), data);
  assert.throws(() => p.openBackup('wrong', file));
  const old = Buffer.from('SULTANBK1'), salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', crypto.scryptSync('old', salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }), iv);
  c.setAAD(old);
  const body = Buffer.concat([c.update(JSON.stringify(data)), c.final()]);
  assert.deepEqual(p.openBackup('old', Buffer.concat([old, salt, iv, c.getAuthTag(), body])), data);
  file[file.length - 1] ^= 1;
  assert.throws(() => p.openBackup('backup password', file));
  assert.throws(() => p.openBackup('x', Buffer.from('nonsense')), /format/);
});
test('the key file: damage is noticed, a password changed by an older Sultan counts', () => {
  const fs = require('node:fs'), path = require('node:path'), k = require('../key-file'), file = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'key-')), 'auth.json');
  const put = (f, t) => fs.writeFileSync(f, t), first = p.passwordRecord('first', vaultKey); k.write(file, first, put);
  assert.deepEqual(k.read(file), first);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const field of ['hash', 'salt', 'wrap']) { put(file, JSON.stringify({ ...saved, [field]: (saved[field][0] === 'a' ? 'b' : 'a') + saved[field].slice(1) })); assert.deepEqual(k.read(file), first, field); }
  const { hash, salt, vaultSalt, wrap } = p.passwordRecord('second', vaultKey); put(file, JSON.stringify({ ...saved, hash, salt, vaultSalt, wrap }));
  assert.ok(p.matches(k.read(file), 'second')); k.repair(file, put);
  assert.ok(p.matches(k.read(file), 'second') && fs.readFileSync(file, 'utf8') === fs.readFileSync(file.replace('.json', '.copy.json'), 'utf8'));
});
