// What web pages are shown about the browser. Used by sign-in popup windows, and copied into
// guest-preload.js for tabs (between the IDENTITY markers; keep both the same).
const { ipcRenderer, contextBridge } = require('electron');
/* IDENTITY-START */
(function sultanIdentity() {
  // Everywhere: a complete, ordinary Google Chrome (the engine underneath really is Chrome's), so Sultan
  // doesn't stand out and Google's sign-in doesn't take it for an "embedded" app browser.
  // Optional (Settings): on Google's sign-in pages only, an ordinary Firefox instead.
  let id = { google: 'chrome' };
  const googleSignIn = location.protocol === 'https:' && /^(accounts\.google\.com|accounts\.youtube\.com)$/i.test(location.hostname);
  if (googleSignIn) try { id = ipcRenderer.sendSync('sultan:identity') || id; } catch { /* keep the default */ } // no other page waits
  const win = process.platform === 'win32', mac = process.platform === 'darwin';

  if (googleSignIn && id.google === 'firefox') {
    const v = 128 + Math.max(0, Math.floor((Date.now() - Date.UTC(2024, 6, 9)) / (28 * 864e5)));
    const plat = win ? ['Windows NT 10.0; Win64; x64', 'Win32', 'Windows NT 10.0; Win64; x64']
      : mac ? ['Macintosh; Intel Mac OS X 10.15', 'MacIntel', 'Intel Mac OS X 10.15'] : ['X11; Linux x86_64', 'Linux x86_64', 'Linux x86_64'];
    const ua = `Mozilla/5.0 (${plat[0]}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
    const ff = (ua, platform, oscpu) => {
      const P = Navigator.prototype;
      const set = (k, val) => { try { Object.defineProperty(P, k, { get: () => val, configurable: true }); } catch (e) { /* ignore */ } };
      set('userAgent', ua); set('appVersion', '5.0 (' + ua.slice(ua.indexOf('(') + 1, ua.indexOf(';')) + ')');
      set('platform', platform); set('vendor', ''); set('productSub', '20100101'); set('oscpu', oscpu);
      try { delete P.userAgentData; } catch (e) { /* ignore */ }
      try { delete window.chrome; } catch (e) { /* ignore */ }
    };
    try { contextBridge.executeInMainWorld({ func: ff, args: [ua, plat[1], plat[2]] }); } catch { /* the server still sees Firefox */ }
    return;
  }

  const chrome = (platformName) => {
    // functions made here look like the browser's own when a page inspects them
    const nativeToString = Function.prototype.toString;
    const disguised = new WeakMap();
    const fakeToString = function toString() { return disguised.has(this) ? 'function ' + disguised.get(this) + '() { [native code] }' : nativeToString.call(this); };
    disguised.set(fakeToString, 'toString');
    try { Object.defineProperty(Function.prototype, 'toString', { value: fakeToString, configurable: true, writable: true }); } catch (e) { /* ignore */ }
    const nat = (fn, name) => { disguised.set(fn, name || fn.name); return fn; };
    // The same for everything Sultan wraps below, until the page itself starts (see the last lines of this file)
    const RealProxy = Proxy;
    window.Proxy = function (target, handler) { const p = new RealProxy(target, handler); if (typeof target === 'function') disguised.set(p, disguised.get(target) || target.name); return p; };
    window.Proxy.real = RealProxy;

    // navigator.userAgentData: the brand list of Google Chrome
    const major = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || '0';
    const n = Number(major), signs = ' (:-./);=?_', brands = []; // the made-up third name and the order change with every version (as in web-session.js)
    const order = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]][n % 6];
    [{ brand: 'Not' + signs[n % 11] + 'A' + signs[(n + 1) % 11] + 'Brand', version: ['8', '99', '24'][n % 3] }, { brand: 'Chromium', version: major }, { brand: 'Google Chrome', version: major }].forEach((b, i) => { brands[order[i]] = b; });
    const full = brands.map((b) => ({ brand: b.brand, version: b.version + '.0.0.0' }));
    if (typeof NavigatorUAData !== 'undefined') {
      const U = NavigatorUAData.prototype;
      try { Object.defineProperty(U, 'brands', { get: nat(function brands_() { return brands.map((b) => ({ ...b })); }, 'get brands'), configurable: true }); } catch (e) { /* ignore */ }
      const high = U.getHighEntropyValues;
      if (high) {
        U.getHighEntropyValues = nat(function getHighEntropyValues(hints) {
          return high.call(this, hints).then((v) => {
            v.brands = brands.map((b) => ({ ...b }));
            if ('fullVersionList' in v || (Array.isArray(hints) && hints.includes('fullVersionList'))) v.fullVersionList = full.map((b) => ({ ...b }));
            if ('uaFullVersion' in v) v.uaFullVersion = major + '.0.0.0';
            if (platformName && 'platform' in v) v.platform = platformName;
            return v;
          });
        });
      }
      const toJSON = U.toJSON;
      if (toJSON) U.toJSON = nat(function toJSON() { const o = toJSON.call(this); o.brands = brands.map((b) => ({ ...b })); return o; });
    }

    // window.chrome: what an ordinary Chrome page has (app, csi, loadTimes)
    const c = window.chrome || {};
    if (!c.app) {
      c.app = {
        isInstalled: false,
        InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
        RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
        getDetails: nat(function getDetails() { return null; }),
        getIsInstalled: nat(function getIsInstalled() { return false; }),
        runningState: nat(function runningState() { return 'cannot_run'; }),
      };
    }
    const t0 = performance.timeOrigin || Date.now();
    if (!c.csi) c.csi = nat(function csi() { return { startE: t0, onloadT: t0 + (performance.timing ? performance.timing.loadEventEnd - performance.timing.navigationStart : 0), pageT: performance.now(), tran: 15 }; });
    if (!c.loadTimes) {
      c.loadTimes = nat(function loadTimes() {
        const n = performance.getEntriesByType('navigation')[0] || {};
        const s = t0 / 1000;
        return { requestTime: s, startLoadTime: s, commitLoadTime: s + (n.responseStart || 0) / 1000, finishDocumentLoadTime: s + (n.domContentLoadedEventEnd || 0) / 1000,
          finishLoadTime: s + (n.loadEventEnd || 0) / 1000, firstPaintTime: s + (n.responseEnd || 0) / 1000, firstPaintAfterLoadTime: 0, navigationType: 'Other',
          wasFetchedViaSpdy: n.nextHopProtocol === 'h2', wasNpnNegotiated: n.nextHopProtocol === 'h2', npnNegotiatedProtocol: n.nextHopProtocol || 'unknown',
          wasAlternateProtocolAvailable: false, connectionInfo: n.nextHopProtocol || 'http/1.1' };
      });
    }
    if (!window.chrome) { try { Object.defineProperty(window, 'chrome', { value: c, writable: true, configurable: true, enumerable: true }); } catch (e) { /* ignore */ } }
  };
  try { contextBridge.executeInMainWorld({ func: chrome, args: [win ? 'Windows' : mac ? 'macOS' : 'Linux'] }); } catch { /* older engine */ }
})();
/* IDENTITY-END */
// Last: pages get the engine's own Proxy (see the identity block)
try { contextBridge.executeInMainWorld({ func: () => { if (window.Proxy.real) window.Proxy = window.Proxy.real; } }); } catch { /* none was put there */ }
