// node --test test/settings-validation.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const i18n = require('../i18n-core');
const toolbar = require('../toolbar');

// Load the production declarations without starting Electron or touching a profile.
const source = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
function declaration(start, end) {
  const offset = source.indexOf('\n' + start);
  const limit = source.indexOf(end, offset);
  assert.ok(offset >= 0 && limit > offset, 'Check declaration for ' + start);
  return source.slice(offset, limit + end.length);
}
const code = [
  declaration('const BOOLEAN_SETTINGS =', '\n];'),
  declaration('const PAGE_FILTERS =', '\n};'),
  declaration('const SIDEBAR_ITEMS =', '];'),
  declaration('function sanitizeSettings(', '\n}'),
  '({ sanitizeSettings, BOOLEAN_SETTINGS })'
].join('\n');
const { sanitizeSettings, BOOLEAN_SETTINGS } = vm.runInNewContext(code, { toolbar, i18n, SultanSearch: require('../search-engines') });
const clean = patch => structuredClone(sanitizeSettings(patch));

for (const key of BOOLEAN_SETTINGS) {
  test(key + ' accepts booleans only', () => {
    for (const value of [true,false]) assert.deepEqual(clean({ [key]:value }), { [key]:value });
    for (const value of [1,0,'true','false',null]) assert.deepEqual(clean({ [key]:value }), {});
  });
}

const choices = {
  cornerStyle:['sharp','soft','round'], uiDensity:['compact','normal','roomy'],
  sidebarPosition:['left','right'], animations:['full','reduced','off'],
  idleMinutes:[0,5,10,20,60], startPage:['google','sultan'],
  searchEngine:['google','duckduckgo','brave','bing','startpage','ecosia'],
  googleIdentity:['chrome','firefox'], videoSave:['ask','private','file'],
  netLimit:[0,1,5,10,25], autoSleepMinutes:[0,5,10,30],
  ramLimitMB:[0,1024,2048,3072,4096,6144], cpuLimit:[0,25,50,75],
  pageFilter:['none','night','mono','vivid','retro'],
  wallpaper:['grid','particles','aurora','rain','orbit','weave','dunes','none','mine'],
  language:['auto',...i18n.CODES], translateTo:['',...i18n.CODES],
  seenVersion:['1.2.3'], panelWidth:[320,420,1000]
};
for (const [key, values] of Object.entries(choices)) {
  test(key + ' accepts supported values and drops unknown ones', () => {
    for (const value of values) assert.deepEqual(clean({ [key]:value }), { [key]:value });
    for (const value of [null,false,-1,'0','invalid']) assert.deepEqual(clean({ [key]:value }), {});
  });
}
test('width, version and language boundaries', () => {
  for (const panelWidth of [319,320.5,1001,'420']) assert.deepEqual(clean({ panelWidth }), {});
  for (const seenVersion of ['1.2','v1.2.3','1.2.3-beta']) assert.deepEqual(clean({ seenVersion }), {});
  assert.deepEqual(clean({ language:'', translateTo:'auto', extra:1 }), {});
});
test('volume limits and rounding', () => {
  for (const [value,result] of [[-1,10],[45.5,46],[110,100]]) {
    assert.deepEqual(clean({ volumeCap:value }), { volumeCap:result });
  }
  for (const [value,result] of [[0,0],[45.5,46],[100,100]]) {
    assert.deepEqual(clean({ uiSoundVolume:value }), { uiSoundVolume:result });
  }
  for (const value of [-1,-0.1,100.1,101,110]) {
    assert.deepEqual(clean({ uiSoundVolume:value }), {});
  }
  for (const key of ['volumeCap','uiSoundVolume']) {
    for (const value of [NaN,Infinity,'50']) assert.deepEqual(clean({ [key]:value }), {});
  }
});
test('toolbar and sidebar lists are copied and validated independently', () => {
  const toolbarButtons = ['btn-home'];
  const sidebarHide = ['history','history','unknown','downloads'];
  const result = sanitizeSettings({ toolbarButtons, sidebarHide });
  toolbarButtons.length = sidebarHide.length = 0;
  assert.deepEqual(structuredClone(result), { toolbarButtons:['btn-home'], sidebarHide:['history','downloads'] });
  assert.deepEqual(clean({ toolbarButtons:['bad'], sidebarHide:42, uiDensity:'compact' }), { uiDensity:'compact' });
});

test('site search updates are bounded and atomic', () => {
  const a = { key: 'Docs', template: 'https://docs.test/?q=%s' };
  const b = { ...a, key: 'docs' };
  assert.deepEqual(clean({ siteSearch: [a] }), { siteSearch: [b] });
  assert.deepEqual(clean({ siteSearch: [a, b] }), {});
  assert.deepEqual(clean({ siteSearch: [] }), { siteSearch: [] });
});

test('appearance and restore choices survive a fresh settings load from disk', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sultan-prefs-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const defaultsAndWrite = [
    declaration('const DEFAULT_SETTINGS =', '\n};'),
    declaration('function writeFileSafe(', '\n}'),
  ].join('\n');
  const modular = fs.existsSync(path.join(__dirname, '../main-preferences.js'));
  // Each launch starts with fresh globals and only the temporary directory in common.
  function launch(patch) {
    const context = { fs, userFile: name => path.join(dir, name), toolbar,
      LOCK_KEY: '', BOSS_KEY: '', patch: patch && clean(patch) };
    if (modular) {
      // Invoke the actual CommonJS factory, with fresh dependency state per launch.
      const storage = vm.runInNewContext(defaultsAndWrite +
        '\n({ DEFAULT_SETTINGS, writeFileSafe })', context);
      const deps = { ...context, ...storage, settings: undefined };
      const preferences = require('../main-preferences')(deps);
      preferences.loadSettings();
      if (context.patch) {
        Object.assign(deps.settings, context.patch);
        preferences.saveSettings();
      }
      return structuredClone(deps.settings);
    }
    const storage = [
      defaultsAndWrite,
      declaration('function loadSettings(', '\n}'),
      declaration('function saveSettings(', '\n}'),
      'let settings; loadSettings();',
    ].join('\n');
    return structuredClone(vm.runInNewContext(storage + `
      if (patch) { Object.assign(settings, patch); saveSettings(); }
      settings;
    `, context));
  }
  const appearance = { animations: 'reduced', cornerStyle: 'round', uiDensity: 'compact',
    sidebarPosition: 'right', wallpaper: 'dunes' };
  assert.equal(launch().restoreTabs, false);
  launch({ ...appearance, restoreTabs: true });
  const restored = launch();
  assert.equal(restored.restoreTabs, true);
  for (const [key, value] of Object.entries(appearance)) assert.equal(restored[key], value, key);
  launch({ restoreTabs: false });
  const disabled = launch();
  assert.equal(disabled.restoreTabs, false);
  for (const [key, value] of Object.entries(appearance)) assert.equal(disabled[key], value, key);
  assert.deepEqual(fs.readdirSync(dir), ['settings.json']);
});

