'use strict';
// Passwords, keys and encrypted backups. Only calculations: nothing here reads files, settings or windows.
const crypto = require('node:crypto');

// Cost of one password guess. Records without "n" are from Sultan 2.5.0 or older and are
// upgraded at the next unlock. Raising KDF_N upgrades everyone the same way.
const KDF_N = 1 << 17;
const MIN_PASSWORD = 10; // for new passwords only: older, shorter ones keep opening Sultan
function stretch(password, saltHex, size, n = 1 << 14) {
  const salt = Buffer.from(saltHex, 'hex');
  try { return crypto.scryptSync(password, salt, size, { N: n, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }); }
  catch (e) { e.noMemory = true; throw e; } // each guess needs 128 MB
}

// One slow calculation gives 96 bytes: the first 64 are the check that is stored, the last 32 (never stored) lock the vault's
// key as "wrap1". Finding the password costs as much as before; opening Sultan with it needs one calculation, not two.
// The older pair (vaultSalt, wrap) stays in the file: it opens when wrap1 is missing or from before a password change.
const FULL = 96, checkOf = (full) => full.subarray(0, 64), lockOf = (full) => full.subarray(64);

// Is it the password, the key it opens, is it the decoy: all worked out at the same time, so unlocking is quicker, and how
// long it takes doesn't tell which password was typed.
async function stretchAhead(password, auth) {
  const later = (record, salt, size) => (!record || !salt ? null : new Promise((resolve) => {
    crypto.scrypt(password, Buffer.from(salt, 'hex'), size, { N: record.n || 1 << 14, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }, (err, out) => resolve(err ? null : out));
  }));
  const [full, key, duress] = await Promise.all([later(auth, auth.salt, FULL), auth.wrap && !auth.wrap1 ? later(auth, auth.vaultSalt, 32) : null, later(auth.duress, auth.duress && auth.duress.salt, 64)].map((p) => Promise.resolve(p).catch(() => null)));
  return { hash: full && checkOf(full), lock: full && lockOf(full), key, duress }; // null: too little memory for all at once, so it is worked out one by one instead
}

function makeRecord(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, n: KDF_N, hash: stretch(password, salt, 64, KDF_N).toString('hex') };
}

function matches(record, password, ready) {
  try {
    const attempt = ready || stretch(password, record.salt, 64, record.n);
    return crypto.timingSafeEqual(attempt, Buffer.from(record.hash, 'hex'));
  } catch (e) {
    if (e.noMemory) throw e; // a full PC must never count as a wrong password (five of those erase everything)
    return false;
  }
}

function deriveVaultKey(password, auth) {
  return stretch(password, auth.vaultSalt, 32, auth.n);
}

// Favorites and logins are encrypted with their own random key. That key is stored twice, each copy
// locked (AES-256-GCM): once with your password and, if you create one, once with your recovery key.
function wrapKey(key, kek) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', kek, iv);
  const enc = Buffer.concat([c.update(key), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('hex');
}
function unwrapKey(hex, kek) {
  try {
    const buf = Buffer.from(String(hex), 'hex');
    const d = crypto.createDecipheriv('aes-256-gcm', kek, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  } catch { return null; }
}
// Password record + the vault key locked with that password
function passwordRecord(password, key) {
  const salt = crypto.randomBytes(16).toString('hex'), full = stretch(password, salt, FULL, KDF_N);
  const rec = { salt, n: KDF_N, hash: checkOf(full).toString('hex'), wrap1: wrapKey(key, lockOf(full)), vaultSalt: crypto.randomBytes(16).toString('hex') };
  rec.wrap = wrapKey(key, deriveVaultKey(password, rec));
  return rec;
}

/* ---- recovery key: 32 random characters, shown once, never stored by Sultan ---- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
// Forgiving input: any case, any spaces or dashes, and 0/1/8 read as O/I/B (they never appear in a key)
const normalizeRecoveryKey = (text) => String(text || '').toUpperCase().replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B').replace(/[^A-Z2-7]/g, '');
const recoveryKek = (key, salt) => crypto.scryptSync(normalizeRecoveryKey(key), Buffer.from(salt, 'hex'), 32);
function newRecovery(vaultKeyToLock) {
  const key = base32Encode(crypto.randomBytes(20)); // 160 bits
  const salt = crypto.randomBytes(16).toString('hex');
  return { key, record: { salt, wrap: wrapKey(vaultKeyToLock, recoveryKek(key, salt)) } };
}

/* ---- encrypted backup ---- */
const BACKUP_MAGIC = Buffer.from('SULTANBK2'); // BK1 (Sultan 2.6.0 or older) was cheaper to guess; it still opens
const BACKUP_MAGIC_1 = Buffer.from('SULTANBK1');
const backupKey = (password, salt, n) => stretch(password, salt.toString('hex'), 32, n);
function sealBackup(password, payload) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = backupKey(password, salt, KDF_N);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(BACKUP_MAGIC);
  const body = Buffer.concat([c.update(JSON.stringify(payload), 'utf8'), c.final()]);
  return Buffer.concat([BACKUP_MAGIC, salt, iv, c.getAuthTag(), body]);
}
function openBackup(password, file) {
  const m = BACKUP_MAGIC.length;
  const magic = [BACKUP_MAGIC, BACKUP_MAGIC_1].find((x) => file.subarray(0, m).equals(x));
  if (file.length < m + 44 || !magic) throw new Error('format');
  const salt = file.subarray(m, m + 16);
  const iv = file.subarray(m + 16, m + 28);
  const tag = file.subarray(m + 28, m + 44);
  const key = backupKey(password, salt, magic === BACKUP_MAGIC ? KDF_N : 1 << 15);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(magic);
  d.setAuthTag(tag);
  const text = Buffer.concat([d.update(file.subarray(m + 44)), d.final()]).toString('utf8'); // throws on a wrong password
  return JSON.parse(text);
}

module.exports = { KDF_N, MIN_PASSWORD, stretchAhead, makeRecord, matches, deriveVaultKey, wrapKey, unwrapKey, passwordRecord, base32Encode, normalizeRecoveryKey, recoveryKek, newRecovery, sealBackup, openBackup };
