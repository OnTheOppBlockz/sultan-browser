'use strict';
// What a Chrome extension can call (chrome.tabs, chrome.cookies ...). extensions.js runs the extensions and hands over its
// helpers; `h` also gives the current list, tab and session, because those change.
const crypto = require('node:crypto');
const files = require('./extension-files');

module.exports = function extensionCalls(h) {
  const { allTabs, oneTab, fail, target, guest, go, main, openTab, windowOut, openPage, options, change, picture, look, color, compileRules,
    enabledLists, statics, saveList, emit, menusOf, cleanMenu, findCookie, cookieOut, cookieUrl, needHost, frameOut, real,
    running, dialog, win, T, notify, pages, WINDOW } = h;
  // Extra access an extension may ask for later. Everything it lists as "optional" waits until you say yes
  // (a yes counts only as long as the extension still lists it, so a newer version can't live on an old answer)
  const given = (x) => (h.list[x.dir].allowed || []).filter((n) => (x.m.optional_permissions || []).includes(n));
  const has = (x, name) => (x.m.permissions || []).includes(name) || given(x).includes(name);
  // Saved first: when the disk is full, nothing changes
  const allow = (x, next) => { const entry = h.list[x.dir], was = entry.allowed; entry.allowed = next; try { saveList(); } catch (e) { entry.allowed = was; throw e; } };
  const mayAsk = (x, name) => Object.values(NEEDS).includes(name) && (x.m.optional_permissions || []).includes(name);
  const names = (p, key) => (p && Array.isArray(p[key]) ? p[key].map(String) : []);
  const NEEDS = { cookies: 'cookies', webNavigation: 'webNavigation', contextMenus: 'contextMenus', notifications: 'notifications' };
  const calls = {
    'tabs.query': async (x, q) => {
      q = q || {};
      const patterns = q.url ? [].concat(q.url) : null;
      return (await allTabs(x)).filter((t) => ['active', 'pinned', 'audible', 'highlighted', 'status', 'index'].every((k) => q[k] === undefined || q[k] === null || q[k] === t[k])
        && (q.windowId === undefined || q.windowId === null || q.windowId === WINDOW || q.windowId === -2) && (q.muted === undefined || q.muted === t.mutedInfo.muted)
        && (!patterns || (t.url && patterns.some((p) => files.matches(p, t.url) || p === t.url))) && (!q.title || t.title === q.title));
    },
    'tabs.get': async (x, id) => (await oneTab(x, id)) || fail('No tab with id: ' + id + '.'),
    'tabs.getCurrent': async (x, _a, from) => (from && pages.has(from) && !pages.get(from).popup ? oneTab(x, from) : undefined),
    'tabs.create': async (x, p) => {
      const w = go(x, p && p.url, !p || p.active !== false);
      if (w) return oneTab(x, w.webContents.id);
      await new Promise((r) => setTimeout(r, 300)); // the new tab needs a moment to exist
      const tabs = (await allTabs(x)).filter((t) => !pages.has(t.id));
      return tabs.reduce((a, b) => (!a || b.id > a.id ? b : a), undefined);
    },
    'tabs.update': async (x, id, p) => {
      if (id && typeof id === 'object') { p = id; id = null; }
      const wc = await target(x, id);
      if (p && p.url) { if (!/^https?:/.test(p.url)) go(x, p.url); else wc.loadURL(p.url).catch(() => {}); }
      if (p && (p.active || p.highlighted)) { if (pages.has(wc.id)) pages.get(wc.id).win.focus(); else await main('extensionTab(' + wc.id + ', "activate")'); }
      if (p && typeof p.muted === 'boolean') wc.setAudioMuted(p.muted);
      return oneTab(x, wc.id);
    },
    'tabs.remove': async (x, ids) => { for (const id of [].concat(ids)) { const wc = await target(x, id); if (pages.has(wc.id)) pages.get(wc.id).win.close(); else await main('extensionTab(' + wc.id + ', "close")'); } },
    'tabs.reload': async (x, id, p) => { if (id && typeof id === 'object') { p = id; id = null; } const wc = await target(x, id); if (p && p.bypassCache) wc.reloadIgnoringCache(); else wc.reload(); },
    'tabs.goBack': async (x, id) => (await target(x, id)).navigationHistory.goBack(),
    'tabs.goForward': async (x, id) => (await target(x, id)).navigationHistory.goForward(),
    'tabs.duplicate': async (x, id) => { const wc = await target(x, id); openTab(wc.getURL(), true); },
    'tabs.move': async (x, id) => oneTab(x, [].concat(id)[0]),
    'tabs.highlight': async (x) => windowOut(x),
    'tabs.captureVisibleTab': async (x, _w, o) => {
      const wc = guest(h.active), url = wc && wc.getURL();
      const may = () => files.allowsHost(x.m, url) || x.granted === wc.id;
      if (!wc || !may()) fail('Either the \'<all_urls>\' or \'activeTab\' permission is required.');
      const shot = await wc.capturePage();
      if (!real() || wc.isDestroyed() || h.active !== wc.id || wc.getURL() !== url || !may()) fail('The tab changed.'); // while the picture was taken
      return o && o.format === 'jpeg' ? 'data:image/jpeg;base64,' + shot.toJPEG(Math.min(100, Math.max(1, Number(o.quality) || 90))).toString('base64') : shot.toDataURL();
    },
    'tabs.detectLanguage': async (x, id) => { const wc = await target(x, id); return (await wc.executeJavaScript('document.documentElement.lang').catch(() => '')) || 'und'; },

    'windows.get': async (x, _id, o) => windowOut(x, o),
    'windows.getAll': async (x, o) => [await windowOut(x, o)],
    'windows.getCurrent': async (x, o) => windowOut(x, o),
    'windows.getLastFocused': async (x, o) => windowOut(x, o),
    'windows.create': async (x, p) => {
      const url = [].concat((p && p.url) || '')[0];
      const own = url && new URL(url, 'chrome-extension://' + x.ext.id + '/').href;
      if (own && own.startsWith('chrome-extension://' + x.ext.id + '/')) {
        const size = (n, d) => Math.min(1600, Math.max(200, Number(n) || d));
        const w = openPage(x, own, { width: size(p.width, 900), height: size(p.height, 680) });
        return { ...(await windowOut(x)), tabs: [await oneTab(x, w.webContents.id)] };
      }
      go(x, url);
      return windowOut(x);
    },
    'windows.update': async (x, _id, p) => { if (p && p.focused) win().focus(); return windowOut(x); },
    'windows.remove': async () => undefined, // an extension never closes Sultan

    'runtime.openOptionsPage': async (x) => { if (!options(x)) fail('Could not create an options page.'); },
    'runtime.getContexts': async (x) => {
      const origin = 'chrome-extension://' + x.ext.id, base = { incognito: false, documentOrigin: origin, frameId: 0 };
      const open = [...pages].filter(([, p]) => p.id === x.ext.id && !p.win.isDestroyed()).map(([id, p]) => ({ ...base, contextType: p.popup ? 'POPUP' : 'TAB', contextId: String(id), documentUrl: p.win.webContents.getURL(), tabId: p.popup ? -1 : id, windowId: WINDOW }));
      return x.worker ? [...open, { ...base, contextType: 'BACKGROUND', contextId: 'worker', tabId: -1, windowId: -1, frameId: -1 }] : open;
    },
    'commands.getAll': async (x) => Object.entries(x.m.commands || {}).map(([name, c]) => ({ name, description: String((c && c.description) || ''), shortcut: '' })),

    'action.setBadgeText': async (x, d) => change(x, d.tabId, { badge: String(d.text ?? '').slice(0, 6) }),
    'action.setBadgeBackgroundColor': async (x, d) => change(x, d.tabId, { color: color(d.color) }),
    'action.setTitle': async (x, d) => change(x, d.tabId, { title: String(d.title || '').slice(0, 200) }),
    'action.setPopup': async (x, d) => change(x, d.tabId, { popup: String(d.popup || '') }),
    'action.setIcon': async (x, d) => { const icon = picture(x.root, d.path); if (icon) change(x, d.tabId, { icon }); },
    'action.enable': async (x, id) => change(x, id, { enabled: true }),
    'action.disable': async (x, id) => change(x, id, { enabled: false }),
    'action.getBadgeText': async (x, d) => look(x, (d && d.tabId) ?? null).badge || '',
    'action.getBadgeBackgroundColor': async () => [0, 0, 0, 0],
    'action.getTitle': async (x, d) => look(x, (d && d.tabId) ?? null).title || x.ext.name,
    'action.getPopup': async (x, d) => { const p = look(x, (d && d.tabId) ?? null).popup; return p ? new URL(p, 'chrome-extension://' + x.ext.id + '/').href : ''; },
    'action.isEnabled': async (x, id) => look(x, id).enabled !== false,
    'action.openPopup': async (x) => { const p = look(x).popup; if (p) openPage(x, new URL(p, 'chrome-extension://' + x.ext.id + '/').href, { popup: true }); },

    'rules.report': async (x, r) => compileRules(x, r),
    'declarativeNetRequest.getEnabledRulesets': async (x) => enabledLists(x),
    'declarativeNetRequest.updateEnabledRulesets': async (x, o) => {
      const known = new Set(statics(x).map((r) => r.id)), off = new Set((o && o.disableRulesetIds) || []), on = (o && o.enableRulesetIds) || [];
      for (const id of [...off, ...on]) if (!known.has(id)) fail('Invalid ruleset id: ' + id + '.');
      h.list[x.dir].rulesets = [...new Set([...enabledLists(x).filter((id) => !off.has(id)), ...on])];
      saveList();
      compileRules(x);
    },
    'rules.changed': async (x) => { emit('rules.changed', () => [], x); },

    'contextMenus.create': async (x, m) => {
      const all = menusOf(x);
      if (all.some((o) => o.id === m.id)) fail('Cannot create item with duplicate id ' + m.id);
      if (all.length < 500) { all.push(cleanMenu(m)); saveList(); }
    },
    'contextMenus.update': async (x, id, p) => { const all = menusOf(x), i = all.findIndex((o) => o.id === id); if (i < 0) fail('Cannot find menu item with id ' + id); all[i] = cleanMenu({ ...all[i], ...p, id }); saveList(); },
    'contextMenus.remove': async (x, id) => { h.list[x.dir].menus = menusOf(x).filter((o) => o.id !== id && o.parentId !== id); saveList(); },
    'contextMenus.removeAll': async (x) => { h.list[x.dir].menus = []; saveList(); },

    'cookies.get': async (x, d) => { const c = await findCookie(x, d); return c ? cookieOut(c) : null; },
    'cookies.getAll': async (x, d) => {
      const filter = {};
      for (const k of ['url', 'name', 'domain', 'path', 'secure', 'session']) if (d && d[k] !== undefined && d[k] !== null) filter[k] = d[k];
      return (await h.ses.cookies.get(filter)).filter((c) => files.allowsHost(x.m, cookieUrl(c))).map(cookieOut);
    },
    'cookies.set': async (x, d) => {
      needHost(x, d.url);
      const c = { url: d.url };
      for (const k of ['name', 'value', 'domain', 'path', 'secure', 'httpOnly', 'expirationDate', 'sameSite']) if (d[k] !== undefined && d[k] !== null) c[k] = d[k];
      await h.ses.cookies.set(c);
      return cookieOut(await findCookie(x, d));
    },
    'cookies.remove': async (x, d) => { needHost(x, d.url); await h.ses.cookies.remove(d.url, String(d.name)); return { url: d.url, name: d.name, storeId: '0' }; },
    'cookies.getAllCookieStores': async (x) => [{ id: '0', tabIds: (await allTabs(x)).map((t) => t.id) }],

    'webNavigation.getAllFrames': async (x, d) => { const wc = await target(x, d.tabId); return wc.mainFrame.framesInSubtree.map(frameOut).filter((f) => files.allowsHost(x.m, f.url) || f.url === 'about:blank'); },
    'webNavigation.getFrame': async (x, d) => (await calls['webNavigation.getAllFrames'](x, d)).find((f) => f.frameId === d.frameId) || null,

    'permissions.getAll': async (x) => ({ permissions: [...new Set([...(x.m.permissions || []).filter((p) => !/:|^<all_urls>$/.test(p)), ...given(x)])], origins: files.hostPatterns(x.m) }),
    'permissions.contains': async (x, p) => names(p, 'permissions').every((n) => has(x, n)) && names(p, 'origins').every((o) => files.hostPatterns(x.m).some((h) => h === o || h === '<all_urls>' || h === '*://*/*')),
    'permissions.request': async (x, p) => {
      if (await calls['permissions.contains'](x, p)) return true;
      const extra = names(p, 'permissions').filter((n) => !has(x, n));
      if (!extra.length || !extra.every((n) => mayAsk(x, n)) || !await calls['permissions.contains'](x, { origins: names(p, 'origins') }) || x.asking || x.refused) return false;
      x.asking = true;
      try {
        const yes = process.env.SULTAN_EXTENSION_PATH ? 0 : (await dialog.showMessageBox(win(), { type: 'question', buttons: [T('Allow'), T('Block')], defaultId: 1, cancelId: 1, noLink: true,
          message: x.m.name.slice(0, 80), detail: T('This extension asks for more access:') + ' ' + extra.join(', ') })).response;
        if (yes !== 0) { x.refused = true; return false; } // it can't keep asking until Sultan locks
        if (!real() || running.get(x.ext.id) !== x) return false;
        allow(x, [...given(x), ...extra]);
        emit('permissions.onAdded', () => [{ permissions: extra, origins: [] }], x);
        return true;
      } finally { x.asking = false; }
    },
    'permissions.remove': async (x, p) => {
      const gone = names(p, 'permissions').filter((n) => (h.list[x.dir].allowed || []).includes(n));
      if (!gone.length) return false;
      allow(x, given(x).filter((n) => !gone.includes(n)));
      emit('permissions.onRemoved', () => [{ permissions: gone, origins: [] }], x);
      return true;
    },

    'notifications.create': async (x, id, o) => { if (id && typeof id === 'object') { o = id; id = null; } notify(x.ext.name + ': ' + [o && o.title, o && o.message].filter(Boolean).join(' \u2013 ').slice(0, 200)); return id || crypto.randomUUID(); },
    'notifications.update': async () => true,
    'notifications.clear': async () => true,
    'notifications.getAll': async () => ({}),
    'notifications.getPermissionLevel': async () => 'granted',
  };
  async function answer(x, name, args, from) {
    try {
      const need = NEEDS[String(name).split('.')[0]];
      if (!x || !real() || !Object.hasOwn(calls, name)) fail('Not supported in Sultan: ' + name);
      if (need && !has(x, need)) fail('The extension has no permission for ' + need + '.');
      const list = Array.isArray(args) ? args : [];
      return { value: await (name === 'tabs.getCurrent' ? calls[name](x, null, from) : calls[name](x, ...list)) };
    } catch (e) { return { error: String((e && e.message) || e) }; }
  }
  return { answer, has };
};
