// Run with node_modules/.bin/electron test/extension-session.js.
// Probe the installed engine without opening Sultan or loading any third-party code.
const { app, session } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-extension-test-'));
app.setPath('userData', root);
app.whenReady().then(async () => {
  const ses = session.fromPartition('sultan-private');
  if (ses.isPersistent()) throw Error('Expected an in-memory session');
  const dir = path.join(root, 'fixture');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    manifest_version: 3, name: 'Sultan test', version: '1.0',
  }));
  console.log('Electron', process.versions.electron, 'persistent', ses.isPersistent());
  const extension = await ses.extensions.loadExtension(dir);
  ses.extensions.removeExtension(extension.id);
  console.log('Native load and removal succeeded');
  finish(0);
}).catch(error => {
  console.error(error.message);
  finish(1);
});
function finish(code) {
  try { fs.rmSync(root, { recursive: true, force: true }); }
  catch { console.warn('Temporary test profile remains at', root); }
  app.exit(code);
}
