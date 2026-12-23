// Node-only model of native disabling and async action binding.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(process.argv[2] || path.join(__dirname, '../downloads-ui.js'), 'utf8');
const code = src.slice(src.indexOf('const pendingDownloadControls ='), src.indexOf('// Progress reports can replace'));
async function main() {
  let passed = 0;
  for (const action of ['cancel', 'retry', 'forget', 'open', 'show', 'clear', 'pause']) {
    const doc = { body: {} };
    const focusable = () => ({ focus() { doc.activeElement = this; } });
    const row = focusable(), search = focusable(), unrelated = focusable();
    let calls = 0, reject, errors = 0, listeners = {}, nodes = [];
    const make = () => {
      const node = Object.assign(focusable(), {
        dataset: action === 'clear' ? {} : { action },
        textContent: action, isConnected: true, attrs: {},
        closest: sel => action === 'clear' ? null : row,
        setAttribute(k,v) { this.attrs[k] = v; },
        addEventListener(k,v) { listeners[k] = v; }
      });
      let disabled = false;
      Object.defineProperty(node,'disabled',{ get: () => disabled, set(v) {
        disabled = v;
        if (v && doc.activeElement === node) doc.activeElement = doc.body;
      }});
      return node;
    };
    const button = make();
    const cx = vm.createContext({ document:doc, drawerBody:{
      querySelector: () => search, querySelectorAll: () => nodes
    }, T: t => t, toast: () => errors++ });
    vm.runInContext(code,cx);
    const run = () => { calls++; return new Promise((_,r) => { reject=r; }); };
    cx.bindDownloadAction(button,action,run);
    button.focus();
    const click = listeners.click;
    const pending = click();
    const expected = action === 'pause' ? button : action === 'clear' ? search : row;
    assert.equal(doc.activeElement, expected, action + ': pending focus');
    assert.equal(button.disabled, action !== 'pause');
    assert.equal(button.attrs['aria-busy'], 'true');
    await click();
    assert.equal(calls,1);
    // Redraw while pending; the replacement retains busy state.
    const replacement = make();
    button.isConnected = false;
    nodes = [replacement];
    unrelated.focus();
    cx.bindDownloadAction(replacement,action,run);
    assert.equal(doc.activeElement,unrelated);
    assert.equal(replacement.attrs['aria-busy'],'true');
    reject(Error('fixture'));
    await pending;
    assert.equal(errors,1);
    assert.equal(replacement.disabled,false);
    assert.equal(replacement.attrs['aria-busy'],'false');
    assert.equal(replacement.textContent,action);
    assert.equal(doc.activeElement,unrelated);
    passed++;
  }
  console.log('PASS ' + passed + '/7 action focus, duplicate suppression, replacement, rejection scenarios');
}
main().catch(e=>{ console.error(e); process.exitCode=1; });
