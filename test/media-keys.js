// The play and skip keys of a keyboard work for the tab that plays. Run: node test/media-keys.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { sleep, start, step, done } = require('./app');
const win = process.platform === 'win32';
const press = (key) => {
  if (!win) return execFileSync('xdotool', ['key', { play: 'XF86AudioPlay', next: 'XF86AudioNext' }[key]]);
  const vk = { play: '0xB3', next: '0xB0' }[key];
  execFileSync('powershell', ['-NoProfile', '-Command', "Add-Type -Name K -Namespace W -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);'; [W.K]::keybd_event(" + vk + ',0,0,[UIntPtr]::Zero); [W.K]::keybd_event(' + vk + ',0,2,[UIntPtr]::Zero)']);
};
(async () => {
  const clip = fs.readFileSync(path.join(__dirname, 'clip.webm'));
  const server = http.createServer((q, r) => {
    if (q.url === '/clip.webm') { r.writeHead(200, { 'Content-Type': 'video/webm', 'Content-Length': clip.length }); return r.end(clip); }
    r.setHeader('Content-Type', 'text/html');
    if (q.url === '/part') return r.end('<title>Part</title><x-player></x-player><script>customElements.define("x-player", class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: "open" }).innerHTML = \'<video src="/clip.webm" loop></video>\'; } })</script>');
    r.end('<title>Music</title><video id="v" src="/clip.webm" loop></video><script>window.skipped = 0; navigator.mediaSession.setActionHandler("nexttrack", () => { skipped++; });</script>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const site = 'http://localhost:' + server.address().port + '/';
  const s = await start(fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-media-'))), m = await s.unlock('media-test-1234', true);
  await m.bringToFront(); await m.evaluate((u) => { newTab(u); }, site); await sleep(1800);
  const id = await m.evaluate(() => activeId), at = (code) => m.evaluate((i, c) => tabs.find((t) => t.id === i).view.executeJavaScript(c), id, code);
  await m.evaluate(() => { current().view.executeJavaScript('document.getElementById("v").play().then(() => 1)', true); }); await sleep(1200);
  await m.evaluate(() => { newTab(); }); await sleep(900); // you are reading something else
  await step('it plays in the background', async () => (await at('document.getElementById("v").paused')) === false);
  await step('play/pause stops it', async () => { press('play'); await sleep(900); return (await at('document.getElementById("v").paused')) === true; });
  await step('... and starts it again', async () => { press('play'); await sleep(900); return (await at('document.getElementById("v").paused')) === false; });
  await step('skip reaches the site', async () => { press('next'); await sleep(700); const n = await at('window.skipped'); return n === 1 || n; });
  await at('document.getElementById("v").pause()');
  await m.evaluate((u) => { newTab(u); }, site + 'part'); await sleep(1500);
  const inside = (c) => m.evaluate((x) => current().view.executeJavaScript('(() => { const v = document.querySelector("x-player").shadowRoot.querySelector("video"); return ' + x + '; })()', true), c);
  await inside('v.play().then(() => 1)'); await sleep(900);
  await step('a player built as a page component stops too', async () => { press('play'); await sleep(900); return (await inside('v.paused')) === true; });
  await step('no errors', async () => s.errors.length === 0 || s.errors);
  await s.kill(); server.close(); done();
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
