// Google refuses to sign in browsers built on Electron. On Google's sign-in pages (and only there)
// the page's own scripts are shown an ordinary Firefox, matching what Sultan tells Google's server.
// Used by sign-in popup windows, and copied into guest-preload.js for tabs.
const { contextBridge } = require('electron');
(function sultanSignInIdentity() {
  if (!/^(accounts\.google\.com|accounts\.youtube\.com)$/i.test(location.hostname) || location.protocol !== 'https:') return;
  const v = 128 + Math.max(0, Math.floor((Date.now() - Date.UTC(2024, 6, 9)) / (28 * 864e5)));
  const plat = process.platform === 'win32' ? ['Windows NT 10.0; Win64; x64', 'Win32', 'Windows NT 10.0; Win64; x64']
    : process.platform === 'darwin' ? ['Macintosh; Intel Mac OS X 10.15', 'MacIntel', 'Intel Mac OS X 10.15'] : ['X11; Linux x86_64', 'Linux x86_64', 'Linux x86_64'];
  const ua = `Mozilla/5.0 (${plat[0]}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
  const fn = (ua, platform, oscpu) => {
    const P = Navigator.prototype;
    const set = (k, val) => { try { Object.defineProperty(P, k, { get: () => val, configurable: true }); } catch (e) { /* ignore */ } };
    set('userAgent', ua);
    set('appVersion', '5.0 (' + ua.slice(ua.indexOf('(') + 1, ua.indexOf(';')) + ')');
    set('platform', platform);
    set('vendor', '');
    set('productSub', '20100101');
    set('oscpu', oscpu);
    try { delete P.userAgentData; } catch (e) { /* ignore */ }
    try { delete window.chrome; } catch (e) { /* ignore */ }
  };
  try {
    contextBridge.executeInMainWorld({ func: fn, args: [ua, plat[1], plat[2]] });
  } catch { /* older engine: the server still sees Firefox */ }
})();
