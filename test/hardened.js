// A released Sultan can't be turned into a debugger or a script runner: node test/hardened.js <packaged Sultan>
// Needs a build with a normal version number: 99.0.0 is the build the other tests may look into.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { sleep, ok, done } = require('./app');
const exe = path.resolve(process.argv[2]), PORT = 9377;
const answers = async (url) => { try { await fetch(url, { signal: AbortSignal.timeout(1000) }); return true; } catch { return false; } };
(async () => {
  const run = spawnSync(exe, ['-e', 'console.log("ran as " + "node")'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 8000, encoding: 'utf8' });
  ok(!/ran as node/.test(run.stdout || ''), 'it does not run scripts as Node');
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'hardened-'));
  const trap = path.join(ud, 'trap.js'), mark = path.join(ud, 'loaded.txt');
  fs.writeFileSync(trap, `require('fs').writeFileSync(${JSON.stringify(mark)}, 'x')`);
  const netlog = path.join(ud, 'net.json');
  const app = spawn(exe, ['--remote-debugging-port=' + PORT, '--inspect=' + (PORT + 1), '--log-net-log=' + netlog, '--user-data-dir=' + path.join(ud, 'data'), ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : [])],
    { env: { ...process.env, NODE_OPTIONS: '--require ' + JSON.stringify(trap) }, stdio: 'ignore' });
  let over = false; app.once('exit', () => { over = true; });
  let page = false, node = false;
  for (let i = 0; i < 24; i++) { await sleep(500); page ||= await answers(`http://127.0.0.1:${PORT}/json/version`); node ||= await answers(`http://127.0.0.1:${PORT + 1}/json/version`); }
  ok(!over && fs.existsSync(path.join(ud, 'data')), 'it starts normally all the same');
  ok(!page, 'nobody can connect a debugger to its windows');
  ok(!node, 'nor to its main process');
  ok(!fs.existsSync(mark), 'NODE_OPTIONS loads nothing into it');
  ok(!fs.existsSync(netlog), 'it writes no record of your connections');
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F']); else app.kill('SIGKILL');
  await sleep(500); done();
})();
