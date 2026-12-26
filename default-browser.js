'use strict';
// Lets Windows offer Sultan as the default browser, and finds the links other programs hand over.
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const CLIENT = 'HKCU\\Software\\Clients\\StartMenuInternet\\Sultan';
const CLASS = 'HKCU\\Software\\Classes\\SultanHTML';
// "--" ends the options, so a crafted link can never switch anything on in Sultan
const entries = (exe) => {
  const open = '"' + exe + '" -- "%1"', icon = exe + ',0';
  return [
    [CLASS, '', 'Sultan'], [CLASS + '\\DefaultIcon', '', icon], [CLASS + '\\shell\\open\\command', '', open],
    [CLIENT, '', 'Sultan'], [CLIENT + '\\DefaultIcon', '', icon], [CLIENT + '\\shell\\open\\command', '', '"' + exe + '"'],
    [CLIENT + '\\Capabilities', 'ApplicationName', 'Sultan'], [CLIENT + '\\Capabilities', 'ApplicationDescription', 'Private browser with a password'], [CLIENT + '\\Capabilities', 'ApplicationIcon', icon],
    [CLIENT + '\\Capabilities\\URLAssociations', 'http', 'SultanHTML'], [CLIENT + '\\Capabilities\\URLAssociations', 'https', 'SultanHTML'],
    ['HKCU\\Software\\RegisteredApplications', 'Sultan', 'Software\\Clients\\StartMenuInternet\\Sultan\\Capabilities'],
  ];
};
async function register(exe) {
  const reg = promisify(execFile);
  for (const [key, name, value] of entries(exe)) await reg('reg', ['add', key, ...(name ? ['/v', name] : ['/ve']), '/t', 'REG_SZ', '/d', value, '/f'], { windowsHide: true });
}
// The web addresses in a start command. Do not repair malformed authority text
// into a different address; keep the existing single-link entry point for callers.
function linksIn(argv) {
  const links = [];
  if (!Array.isArray(argv)) return links;
  for (const arg of argv.slice(1)) {
    if (typeof arg !== 'string' || arg.length >= 8192 || /[\x00-\x1f\x7f\\]/.test(arg)) continue;
    if (!/^https?:\/\/[^/?#\s]+(?:[/?#]|$)/i.test(arg)) continue;
    try {
      const url = new URL(arg);
      if (!url.hostname || url.username || url.password || url.href.length >= 8192) continue;
      links.push(url.href);
      if (links.length === 10) break; // matches the in-memory queue limit
    } catch { /* not an address */ }
  }
  return links;
}
const linkIn = argv => linksIn(argv)[0] || '';
module.exports = { entries, register, linkIn, linksIn };
