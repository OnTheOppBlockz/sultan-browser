// electron-builder hook: Widevine ("VMP") signing of the packaged app with castLabs EVS, so Netflix & co.
// accept Sultan as a production client. Runs after code signing (on Windows it has to come after).
// Without EVS credentials (EVS_ACCOUNT_NAME / EVS_PASSWD) the build keeps castLabs' development signature:
// Sultan still works, but strict streaming services may refuse to play.
const { execFileSync } = require('child_process');

exports.default = async function vmpSign(context) {
  const platform = context.electronPlatformName;
  if (platform !== 'win32' && platform !== 'darwin') return;
  if (!process.env.EVS_ACCOUNT_NAME || !process.env.EVS_PASSWD) {
    console.log('  \u2022 Widevine VMP signing skipped (no EVS account set up); keeping the development signature');
    return;
  }
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  console.log('  \u2022 Widevine VMP signing with castLabs EVS: ' + context.appOutDir);
  execFileSync(python, ['-m', 'castlabs_evs.vmp', 'sign-pkg', context.appOutDir], {
    stdio: 'inherit',
    env: { ...process.env, EVS_NO_ASK: '1' },
  });
  execFileSync(python, ['-m', 'castlabs_evs.vmp', 'verify-pkg', context.appOutDir], { stdio: 'inherit', env: { ...process.env, EVS_NO_ASK: '1' } });
};
