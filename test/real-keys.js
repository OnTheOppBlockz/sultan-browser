// Keys as the system sends them: they go where the focus really is, also into a page. Names as in "Control+Shift+t", "Tab", "Enter".
const { execFileSync, spawn } = require('child_process');
const win = process.platform === 'win32';
const X = { Control: 'ctrl', Shift: 'shift', Alt: 'alt', Enter: 'Return', ArrowDown: 'Down', ArrowUp: 'Up', ArrowLeft: 'Left', ArrowRight: 'Right', Space: 'space', Delete: 'Delete', Backspace: 'BackSpace' };
const W = { Control: '^', Shift: '+', Alt: '%', Enter: '{ENTER}', Escape: '{ESC}', Tab: '{TAB}', ArrowDown: '{DOWN}', ArrowUp: '{UP}', ArrowLeft: '{LEFT}', ArrowRight: '{RIGHT}', Home: '{HOME}', End: '{END}', Space: ' ', Delete: '{DEL}', Backspace: '{BS}' };
const literal = (text) => text.replace(/[+^%~(){}[\]]/g, '{$&}');
let shell;
function send(keys) { // one PowerShell for the whole test: starting it takes a second
  if (!shell) { shell = spawn('powershell', ['-NoProfile', '-Command', '-'], { stdio: ['pipe', 'ignore', 'inherit'] }); shell.unref(); shell.stdin.write('Add-Type -AssemblyName System.Windows.Forms\n'); }
  shell.stdin.write("[System.Windows.Forms.SendKeys]::SendWait('" + keys.replace(/'/g, "''") + "')\n");
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function press(chord) {
  const keys = chord.split('+');
  if (win) send(keys.map((k) => W[k] || literal(k)).join('')); else execFileSync('xdotool', ['key', '--clearmodifiers', keys.map((k) => X[k] || k).join('+')]);
  await wait(win ? 90 : 50);
}
async function type(text) {
  if (win) send(literal(text)); else execFileSync('xdotool', ['type', '--delay', '12', text]);
  await wait(win ? 250 + text.length * 8 : 120);
}
module.exports = { press, type };
