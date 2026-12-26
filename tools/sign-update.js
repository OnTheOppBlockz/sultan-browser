'use strict';
// Release build: signs the finished installer and writes the signature into latest.yml.
// Run: SULTAN_UPDATE_KEY=<secret key> node tools/sign-update.js dist
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { sign, problem } = require('../update-check');
(async () => {
  const { version, updateKeys } = require('../package.json'), dir = process.argv[2], secret = process.env.SULTAN_UPDATE_KEY;
  if (!updateKeys.length) { console.log('No update key made yet: this release is not signed'); return; }
  if (!secret) throw new Error('SULTAN_UPDATE_KEY is missing. Without a signature no installed Sultan would take this update');
  const yml = path.join(dir, 'latest.yml'), text = fs.readFileSync(yml, 'utf8').replace(/^sultanSignature:.*\n?/m, '');
  const name = /^path: (.+)$/m.exec(text)[1].trim().replace(/^'|'$/g, '');
  if (!new RegExp(`^version: '?${version.replace(/\./g, '\\.')}'?\\r?$`, 'm').test(text)) throw new Error('latest.yml is for another version');
  const file = path.join(dir, name), key = crypto.createPrivateKey({ key: Buffer.from(secret.trim(), 'base64'), format: 'der', type: 'pkcs8' });
  const sultanSignature = await sign(file, version, key), wrong = await problem(file, { version, sultanSignature }, updateKeys);
  if (wrong) throw new Error('The key does not belong to updateKeys in package.json');
  fs.writeFileSync(yml, text.replace(/\n*$/, '\n') + 'sultanSignature: ' + sultanSignature + '\n');
  console.log('Signed ' + name);
})().catch((e) => { console.error('FAIL ' + e.message); process.exit(1); });
