'use strict';
// Sultan only installs updates that its maker signed. Whoever gets hold of the place where the installers lie still can't
// send anything to people's PCs: that takes the secret key, which is not there. The public keys are in package.json
// (updateKeys: the one in use and a spare one); tools/sign-update.js writes the signature into latest.yml. No Electron in here.
const crypto = require('node:crypto'), fs = require('node:fs');

// The version is part of what is signed, so an old installer with old holes can't be passed off as a new version
const message = (version, sha512) => Buffer.from(`sultan update\n${version}\n${sha512}`);
const hashOf = (file) => new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha512');
  fs.createReadStream(file).on('error', reject).on('data', (d) => hash.update(d)).on('end', () => resolve(hash.digest('base64')));
});
const publicKey = (raw) => crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(raw, 'base64')]), format: 'der', type: 'spki' });

const sign = async (file, version, privateKey) => crypto.sign(null, message(version, await hashOf(file)), privateKey).toString('base64');

// '' when the file is genuine, otherwise what is wrong with it
async function problem(file, info, keys) {
  if (!keys.length) return ''; // no key made yet
  if (!info || typeof info.version !== 'string' || typeof info.sultanSignature !== 'string') return 'not signed';
  if (info.packages) return 'an extra package'; // the signature covers the installer alone
  const text = message(info.version, await hashOf(file)), signature = Buffer.from(info.sultanSignature, 'base64');
  return keys.some((k) => { try { return crypto.verify(null, text, publicKey(k), signature); } catch { return false; } }) ? '' : 'wrong signature';
}

// Puts the check into electron-updater: before a download counts as finished, and again before it may be installed
function guard(updater, keys) {
  let offered = null, checked = null; // checked: the only file that may be started
  const install = updater.install.bind(updater);
  updater.install = (...how) => !!checked && updater.installerPath === checked && install(...how);
  updater.on('update-available', (info) => { offered = info; });
  updater.verifySignature = async (file) => (await problem(file, offered, keys)) || null;
  return async (info) => {
    checked = null; // one that lay there already comes here unchecked, and Sultan may be closed at any moment
    const wrong = await problem(info.downloadedFile, info, keys).catch(() => 'not readable');
    if (!wrong) checked = info.downloadedFile;
    updater.autoInstallOnAppQuit = !wrong;
    return !wrong;
  };
}
module.exports = { sign, problem, guard, publicKey };
