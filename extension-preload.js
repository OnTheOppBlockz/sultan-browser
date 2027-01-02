// Gives extensions the parts of Chrome's extension API that the engine leaves out (tabs, windows, menus,
// cookies, page events). Runs in extension pages and service workers only; websites never get any of it.
const { contextBridge, ipcRenderer } = require('electron');

if (process.type === 'service-worker' || location.protocol === 'chrome-extension:') {
  const bridge = {
    call: (name, args) => ipcRenderer.invoke('ext:call', name, args),
    listen: (name) => { ipcRenderer.send('ext:listen', name); },
    onEvent: (fn) => { ipcRenderer.on('ext:event', (_e, name, args) => { fn(name, args); }); },
  };
  contextBridge.executeInMainWorld({ args: [bridge, process.type === 'service-worker'], func: (bridge, worker) => {
    const chrome = globalThis.chrome;
    if (!chrome || !chrome.runtime || !chrome.runtime.getManifest) return;
    // Newer engines offer the same functions a second time under the name "browser"
    if (globalThis.browser) Object.defineProperty(globalThis, 'browser', { value: chrome, configurable: true, writable: true });
    const manifest = chrome.runtime.getManifest();
    const may = new Set([...(manifest.permissions || []), ...(manifest.optional_permissions || [])]);

    // Callback style and promise style both work, as in Chrome
    let lastError = null;
    const nativeError = Object.getOwnPropertyDescriptor(chrome.runtime, 'lastError');
    try {
      Object.defineProperty(chrome.runtime, 'lastError', { configurable: true,
        get: () => lastError || (nativeError && (nativeError.get ? nativeError.get.call(chrome.runtime) : nativeError.value)) || undefined });
    } catch (e) { /* stays the engine's own */ }
    const run = (promise, callback) => {
      if (typeof callback !== 'function') return promise;
      promise.then((value) => callback(value), (error) => {
        lastError = { message: error.message };
        try { callback(); } finally { lastError = null; }
      });
    };
    const send = async (name, args) => {
      const answer = await bridge.call(name, args);
      if (answer && answer.error) throw new Error(answer.error);
      return answer ? answer.value : undefined;
    };
    const method = (name) => (...args) => {
      const callback = typeof args[args.length - 1] === 'function' ? args.pop() : undefined;
      return run(send(name, args.map((a) => (a === undefined ? null : a))), callback);
    };

    const events = new Map();
    const event = (name) => {
      const listeners = new Map();
      events.set(name, listeners);
      return {
        addListener(fn, filter) { listeners.set(fn, filter); bridge.listen(name); },
        removeListener(fn) { listeners.delete(fn); },
        hasListener: (fn) => listeners.has(fn),
        hasListeners: () => listeners.size > 0,
      };
    };
    // webNavigation listeners can ask for certain addresses only
    const wanted = (filter, details) => {
      if (!filter || !Array.isArray(filter.url) || !details || !details.url) return true;
      let u; try { u = new URL(details.url); } catch (e) { return false; }
      return filter.url.some((f) => (!f.hostEquals || u.hostname === f.hostEquals) && (!f.hostSuffix || u.hostname.endsWith(f.hostSuffix))
        && (!f.hostContains || ('.' + u.hostname).includes(f.hostContains)) && (!f.urlPrefix || details.url.startsWith(f.urlPrefix))
        && (!f.urlContains || details.url.includes(f.urlContains)) && (!f.urlEquals || details.url === f.urlEquals)
        && (!f.pathPrefix || u.pathname.startsWith(f.pathPrefix)) && (!f.schemes || f.schemes.includes(u.protocol.slice(0, -1))));
    };
    bridge.onEvent((name, args) => {
      for (const [fn, filter] of [...(events.get(name) || [])]) {
        if (!wanted(filter, args[0])) continue;
        try { fn(...args); } catch (e) { console.error(e); }
      }
    });

    const put = (space, methods, eventNames = [], extra = {}) => {
      if (!chrome[space]) Object.defineProperty(chrome, space, { value: {}, configurable: true, writable: true, enumerable: true });
      const own = { ...extra };
      for (const m of methods) own[m] = method(space + '.' + m);
      for (const e of eventNames) own[e] = event(space + '.' + e);
      for (const [key, value] of Object.entries(own)) {
        try { Object.defineProperty(chrome[space], key, { value, configurable: true, writable: true, enumerable: true }); } catch (e) { /* the engine's own stays */ }
      }
    };

    put('tabs', ['query', 'get', 'getCurrent', 'create', 'update', 'remove', 'reload', 'goBack', 'goForward', 'duplicate', 'move', 'highlight', 'captureVisibleTab', 'detectLanguage'],
      ['onCreated', 'onUpdated', 'onActivated', 'onRemoved', 'onReplaced', 'onMoved', 'onAttached', 'onDetached', 'onHighlighted'], { TAB_ID_NONE: -1, TAB_INDEX_NONE: -1 });
    put('windows', ['get', 'getAll', 'getCurrent', 'getLastFocused', 'create', 'update', 'remove'],
      ['onCreated', 'onRemoved', 'onFocusChanged', 'onBoundsChanged'], { WINDOW_ID_NONE: -1, WINDOW_ID_CURRENT: -2 });
    put('runtime', ['openOptionsPage'], ['onInstalled', 'onStartup'], {
      // The engine's own version stumbles over Sultan's windows
      getContexts: (filter, callback) => run((async () => {
        const all = await send('runtime.getContexts', []);
        if (chrome.offscreen && await chrome.offscreen.hasDocument()) all.push({ contextType: 'OFFSCREEN_DOCUMENT', contextId: 'offscreen', tabId: -1, windowId: -1, frameId: -1, incognito: false, documentOrigin: 'chrome-extension://' + chrome.runtime.id });
        return all.filter((c) => Object.entries(filter || {}).every(([key, values]) => !Array.isArray(values) || values.includes(c[{ contextTypes: 'contextType', contextIds: 'contextId', tabIds: 'tabId', windowIds: 'windowId', frameIds: 'frameId', documentUrls: 'documentUrl', documentOrigins: 'documentOrigin', documentIds: 'documentId' }[key]])));
      })(), callback),
    });
    // The engine knows these too, but always answers no
    put('permissions', ['getAll', 'contains', 'request', 'remove'], ['onAdded', 'onRemoved']);
    put('commands', ['getAll'], ['onCommand']);
    if (may.has('cookies')) put('cookies', ['get', 'getAll', 'set', 'remove', 'getAllCookieStores'], ['onChanged']);
    if (may.has('webNavigation')) {
      put('webNavigation', ['getFrame', 'getAllFrames'], ['onBeforeNavigate', 'onCommitted', 'onDOMContentLoaded', 'onCompleted', 'onErrorOccurred',
        'onHistoryStateUpdated', 'onReferenceFragmentUpdated', 'onCreatedNavigationTarget', 'onTabReplaced']);
    }
    if (may.has('downloads')) {
      put('downloads', ['search', 'cancel', 'erase'], ['onCreated', 'onChanged'], {
        // A file made in the extension itself has an address only the extension can read
        download(options, callback) {
          return run((async () => {
            const o = { ...options };
            if (/^blob:/.test(o.url)) {
              const file = await (await fetch(o.url)).blob();
              if (file.size > 64 * 1024 * 1024) throw new Error('The file is too large.');
              o.url = await new Promise((done, no) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => no(r.error); r.readAsDataURL(file); });
            }
            return send('downloads.download', [o]);
          })(), callback);
        },
      });
    }
    if (may.has('notifications')) put('notifications', ['create', 'update', 'clear', 'getAll', 'getPermissionLevel'], ['onClicked', 'onClosed', 'onButtonClicked', 'onPermissionLevelChanged']);

    if (may.has('contextMenus')) {
      const clicks = new Map();
      put('contextMenus', ['update', 'remove', 'removeAll'], ['onClicked'], {
        ACTION_MENU_TOP_LEVEL_LIMIT: 6,
        create(options, callback) {
          const { onclick, ...item } = options || {};
          if (item.id === undefined) item.id = crypto.randomUUID();
          if (onclick) { clicks.set(item.id, onclick); }
          run(send('contextMenus.create', [item]), callback || (() => {}));
          return item.id;
        },
      });
      chrome.contextMenus.onClicked.addListener((info, tab) => { const fn = clicks.get(info.menuItemId); if (fn) fn(info, tab); });
    }

    // The engine keeps an extension's own rules but doesn't apply them, and ignores its built-in lists. Sultan does both.
    const rules = chrome.declarativeNetRequest;
    if (rules && worker) {
      const report = async () => {
        const [dynamic, session] = await Promise.all([rules.getDynamicRules(), rules.getSessionRules()]);
        await send('rules.report', [{ dynamic, session }]);
      };
      report().catch(() => {});
      bridge.onEvent((name) => { if (name === 'rules.changed') report().catch(() => {}); });
    }
    if (rules) {
      put('declarativeNetRequest', ['getEnabledRulesets', 'updateEnabledRulesets']);
      for (const name of ['updateDynamicRules', 'updateSessionRules']) {
        const native = rules[name].bind(rules);
        const wrapped = (options, callback) => run(native(options).then(() => send('rules.changed', [])), callback);
        try { Object.defineProperty(rules, name, { value: wrapped, configurable: true, writable: true, enumerable: true }); } catch (e) { /* the engine's own stays */ }
      }
    }

    if (chrome.action) {
      put('action', ['setBadgeText', 'setBadgeBackgroundColor', 'setTitle', 'setPopup', 'enable', 'disable', 'openPopup',
        'getBadgeText', 'getBadgeBackgroundColor', 'getTitle', 'getPopup', 'isEnabled'], ['onClicked'], {
        setBadgeTextColor: (details, callback) => run(Promise.resolve(), callback),
        setIcon: (details, callback) => run((async () => {
          const { tabId, path, imageData } = details || {};
          let picture = path;
          if (imageData) {
            const one = imageData.data ? imageData : imageData[Object.keys(imageData).sort((a, b) => b - a)[0]];
            const canvas = new OffscreenCanvas(one.width, one.height);
            canvas.getContext('2d').putImageData(one, 0, 0);
            const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
            let text = ''; for (const b of bytes) text += String.fromCharCode(b);
            picture = 'data:image/png;base64,' + btoa(text);
          }
          return send('action.setIcon', [{ tabId, path: picture }]);
        })(), callback),
      });
    }
  } });
}
