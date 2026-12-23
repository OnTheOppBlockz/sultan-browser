// node test/pip-window.js [Chromium path]
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const { install, place } = require('../pip-window');
const work = { x:-1920, y:40, width:1920, height:1040 };
const frame = { x:-600, y:300, width:400, height:225 };

function fixture() {
  const app = new EventEmitter(), ipcMain = new EventEmitter();
  const calls = [], writes = [], timers = new Set();
  const view = { work, frame, client:frame, scale:1 };
  const host = { mainFrame:{}, getType:() => 'window', isDestroyed:() => false,
    getURL:() => pathToFileURL(path.resolve(__dirname, '../index.html')).href,
    send:(...message) => writes.push(message) };
  const sender = Object.assign(new EventEmitter(), { hostWebContents:host, getType:() => 'webview', isDestroyed:() => false });
  const guest = { sender, senderFrame:{} };
  const api = {
    handles:() => [1,2], read:() => view,
    apply(id, box) { calls.push(id); view.frame = box; return true; },
  };
  const BaseWindow = { getAllWindows:() => [{ getNativeWindowHandle:() => Buffer.from([1,0,0,0,0,0,0,0]) }] };
  install({ ipcMain, BaseWindow, app }, () => api, {
    setInterval(fn) { timers.add(fn); return fn; }, clearInterval(fn) { timers.delete(fn); },
  });
  const tick = (count = 1) => { while (count--) for (const fn of timers) fn(); };
  return { view, calls, writes, timers, tick, api, app, guest, host,
    enter:() => ipcMain.emit('pip:entered', guest, 400, 225),
    leave:event => ipcMain.emit('pip:left', event || guest),
    preference:(w,h,source = host.mainFrame) => ipcMain.emit('pip:preference', { sender:host, senderFrame:source }, w,h) };
}

test('snap on each edge, respect taskbar, threshold and negative origin', () => {
  const move = (x,y) => place({ frame:{ ...frame,x,y }, scale:1, work });
  assert.deepEqual(move(-1904,56), { ...frame, x:-1920, y:40 });
  assert.deepEqual(move(-410,840), { ...frame, x:-400, y:855 });
  assert.deepEqual(move(-1903,57), { ...frame, x:-1903, y:57 });
  assert.deepEqual(move(5000,-3000), { ...frame, x:-400, y:40 });
  assert.deepEqual(place({ frame, scale:1.5, work }, { width:4000,height:2000 }),
    { x:-1920,y:120,width:1920,height:960 });
});

test('restore once, remember user resize and handle display removal without moving during drag', () => {
  const f = fixture();
  f.preference(480,270);
  f.enter(); f.tick(4);
  assert.deepEqual(f.calls,[2]);
  assert.equal(f.view.frame.width,480);
  f.view.moving = true;
  f.view.frame = { x:-515,y:50,width:500,height:300 };
  f.tick(3);
  assert.equal(f.calls.length,1);
  f.view.moving = false;
  f.view.scale = 1.25;
  f.tick(3);
  assert.deepEqual(f.view.frame,{ x:-500,y:40,width:500,height:300 });
  assert.deepEqual(f.writes,[['pip:remember',400,240]]);
  f.view.work = { x:0,y:0,width:1280,height:720 };
  f.tick(3);
  assert.equal(f.view.frame.x,0);
  f.leave();
  f.view.frame = { ...frame, width:600 };
  f.view.scale = 1;
  f.enter(); f.tick(3);
  assert.equal(f.view.frame.height,240);
  f.guest.sender.emit('destroyed');
  assert.equal(f.timers.size,0);
});

test('reject unrelated windows, bad dimensions, unrelated frames and stale callbacks', () => {
  const f = fixture();
  f.preference(0,200);
  f.preference(600,400,{});
  f.enter(); f.tick(3);
  assert.deepEqual(f.calls,[]);
  f.leave({ ...f.guest, senderFrame:{} });
  assert.equal(f.timers.size,1);
  f.enter();
  assert.equal(f.timers.size,1);
  f.guest.senderFrame.detached = true;
  f.tick();
  assert.equal(f.timers.size,0);
  for (const ids of [[1],[2,3],[]]) {
    const a = fixture();
    a.api.handles = () => ids;
    a.enter(); a.tick(10);
    assert.equal(a.timers.size,0);
    assert.deepEqual(a.writes,[]);
  }
  const b = fixture();
  b.host.getURL = () => 'https://example.test/index.html';
  b.enter();
  assert.equal(b.timers.size,0);
});

test('missing native window or adapter failure stops monitoring', () => {
  const f = fixture();
  f.enter(); f.tick();
  f.api.read = () => null;
  f.tick();
  assert.equal(f.timers.size,0);
  f.api.read = () => { throw Error('unavailable'); };
  f.enter();
  assert.equal(f.timers.size,0);
  assert.equal(f.guest.sender.listenerCount('destroyed'),0);
});

test('shell local storage restores only dimensions and tolerates invalid data', () => {
  const source = fs.readFileSync(path.resolve(__dirname,'../preload.js'),'utf8');
  const code = source.slice(source.indexOf('// Store dimensions only'));
  const storage = new Map(), sent = [];
  function launch() {
    const ipcRenderer = Object.assign(new EventEmitter(), { send:(...args) => sent.push(args) });
    require('node:vm').runInNewContext(code, { ipcRenderer, process:{platform:'win32'},
      location:{protocol:'file:', pathname:'/index.html'},
      localStorage:{ getItem:k => storage.get(k), setItem:(k,v) => storage.set(k,v) } });
    return ipcRenderer;
  }
  storage.set('sultan-pip-size','invalid');
  launch().emit('pip:remember', {}, 500,300);
  launch();
  assert.deepEqual(sent,[['pip:preference',500,300]]);
  assert.equal(storage.get('sultan-pip-size'),'{"width":500,"height":300}');
});

if (process.argv[2]) test('Chromium trusted PiP entry and exit, synthetic events ignored', async () => {
  const browser = await require('puppeteer-core').launch({ executablePath:process.argv[2], pipe:true });
  try {
    const page = await browser.newPage();
    await page.setOfflineMode(true);
    await page.setContent('<video muted autoplay></video>');
    const src = fs.readFileSync(path.resolve(__dirname,'../guest-preload.js'),'utf8');
    const messages = await page.evaluate(async code => {
      const sent = [];
      new Function('process','ipcRenderer',code)({ platform:'win32' },{ send:(...args) => sent.push(args) });
      const video = document.querySelector('video');
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 360;
      video.srcObject = canvas.captureStream(10);
      canvas.getContext('2d').fillRect(0,0,10,10);
      await video.play();
      video.dispatchEvent(new Event('enterpictureinpicture'));
      await video.requestPictureInPicture();
      video.dispatchEvent(new Event('leavepictureinpicture'));
      await document.exitPictureInPicture();
      return sent;
    }, src.slice(src.indexOf('// Observe browser-confirmed')));
    assert.deepEqual(messages.map(x => x[0]),['pip:entered','pip:left']);
    assert(messages[0][1] > 0 && messages[0][2] > 0);
  } finally { await browser.close(); }
});
