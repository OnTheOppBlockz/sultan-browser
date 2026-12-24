// Windows x64 only, from the checkout: node_modules\.bin\electron.cmd test\pip-native.js
// Run interactively with a visible desktop. No Sultan profile or network needed.
'use strict';
const assert = require('node:assert/strict');
const { app, BrowserWindow, BaseWindow } = require('electron');
const { EventEmitter } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { install } = require('../pip-window');
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Run on Windows x64');
const profile = require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(),'sultan-pip-'));
app.setPath('userData',profile);
console.log('Temporary Electron profile', profile);

async function waitFor(read) {
  for (let i = 0; i < 50; i++) {
    const value = read();
    if (value) return value;
    await delay(100);
  }
  throw Error('Timed out waiting for native PiP geometry');
}

async function run() {
  const win = new BrowserWindow({ width:800,height:600,webPreferences:{ sandbox:true,contextIsolation:true } });
  await win.loadURL('data:text/html,<video muted autoplay></video>');
  const wc = win.webContents;
  await wc.executeJavaScript(`(async () => {
    const v = document.querySelector('video');
    const c = document.createElement('canvas');
    c.width = 640; c.height = 360;
    v.srcObject = c.captureStream(10);
    c.getContext('2d').fillRect(0,0,50,50);
    await v.play();
  })()`);
  // Exercise the real Chromium widget and Win32 adapter. Supply the shell
  // events locally so the test never needs an unlocked browser.
  const api = require('../pip-win32')();
  const ipcMain = new EventEmitter();
  let selected, remembered;
  const host = { getURL:() => pathToFileURL(path.resolve(__dirname,'../index.html')).href,
    getType:() => 'window', isDestroyed:() => false, send:(_name,w,h) => { remembered = [w,h]; } };
  const sender = Object.assign(new EventEmitter(), { hostWebContents:host, getType:() => 'webview', isDestroyed:() => false });
  const guest = { sender, senderFrame:{} };
  const previous = new Set(api.handles());
  install({ ipcMain, BaseWindow, app }, () => ({ ...api,
    handles:() => api.handles().filter(h => !previous.has(h)),
    read(h) { const result = api.read(h); if (result) selected = h; return result; },
  }));
  async function enter() {
    const dims = await wc.executeJavaScript(`document.querySelector('video').requestPictureInPicture().then(p => [p.width,p.height])`,true);
    ipcMain.emit('pip:entered',guest,...dims);
  }
  await enter();
  await waitFor(() => remembered);
  const first = api.read(selected);
  const { work, scale } = first;
  const width = Math.round((remembered[0] > 420 ? 360 : 480) * scale);
  const height = Math.round(width * 9 / 16);
  assert(api.apply(selected,{ x:work.x+7,y:work.y+7,width,height }));
  await waitFor(() => {
    const r = api.read(selected).frame;
    return r.x === work.x && r.y === work.y && Math.abs(remembered[0]*scale-width) <= 2;
  });
  const saved = [...remembered];
  ipcMain.emit('pip:left',guest);
  await wc.executeJavaScript('document.exitPictureInPicture()');
  selected = null;
  await enter();
  await waitFor(() => {
    const r = selected && api.read(selected);
    return r && Math.abs(r.frame.width/r.scale-saved[0]) <= 2 && Math.abs(r.frame.height/r.scale-saved[1]) <= 2;
  });
  ipcMain.emit('pip:left',guest);
  await wc.executeJavaScript('document.exitPictureInPicture()');
  console.log('PASS native Chromium PiP discovery, snapping and reopen',saved);
}
app.whenReady().then(run).then(() => app.exit(0), err => { console.error(err); app.exit(1); });
