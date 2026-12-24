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
// The web address in a start command, if there is one
function linkIn(argv) {
  const arg = argv.slice(1).find((a) => /^https?:\/\//i.test(a));
  try { return arg && arg.length < 8192 ? new URL(arg).href : ''; } catch { return ''; }
}
module.exports = { entries, register, linkIn };
