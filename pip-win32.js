'use strict';

// Chromium owns the native video overlay. Its HWND is never sent over IPC.
// x64 only. All coordinates here are physical pixels on the same monitor.
module.exports = function windows(koffi = require('koffi')) {
  const user = koffi.load('user32.dll');
  const thread = koffi.load('kernel32.dll').func('uint32_t GetCurrentThreadId()')();
  const visitor = koffi.proto('int SultanVisitor(uintptr_t, intptr_t)');
  const enumerate = user.func('EnumThreadWindows', 'int', ['uint32_t', koffi.pointer(visitor), 'intptr_t']);
  const owner = user.func('uint32_t GetWindowThreadProcessId(uintptr_t, void *)');
  const visible = user.func('int IsWindowVisible(uintptr_t)');
  const iconic = user.func('int IsIconic(uintptr_t)');
  const getClass = user.func('int GetClassNameW(uintptr_t, void *, int)');
  const style = user.func('int32_t GetWindowLongW(uintptr_t, int)');
  const bounds = user.func('int GetWindowRect(uintptr_t, void *)');
  const client = user.func('int GetClientRect(uintptr_t, void *)');
  const dpi = user.func('uint32_t GetDpiForWindow(uintptr_t)');
  const monitor = user.func('uintptr_t MonitorFromWindow(uintptr_t, uint32_t)');
  const info = user.func('int GetMonitorInfoW(uintptr_t, void *)');
  const gui = user.func('int GetGUIThreadInfo(uint32_t, void *)');
  const position = user.func('int SetWindowPos(uintptr_t, uintptr_t, int, int, int, int, uint32_t)');

  function eligible(hwnd) {
    if (owner(hwnd, null) !== thread || !visible(hwnd) || iconic(hwnd) ||
        !(style(hwnd, -20) & 8)) return false; // GWL_EXSTYLE, WS_EX_TOPMOST
    const name = Buffer.alloc(128);
    const length = getClass(hwnd, name, 64);
    return /^Chrome_WidgetWin_\d+$/.test(name.toString('utf16le', 0, length * 2));
  }
  function rect(bytes, offset = 0) {
    const x = bytes.readInt32LE(offset), y = bytes.readInt32LE(offset + 4);
    return { x, y, width:bytes.readInt32LE(offset + 8) - x, height:bytes.readInt32LE(offset + 12) - y };
  }
  return {
    handles() {
      const result = [];
      enumerate(thread, hwnd => { result.push(hwnd); return 1; }, 0);
      return result;
    },
    read(hwnd) {
      if (!eligible(hwnd)) return null;
      const frame = Buffer.alloc(16), content = Buffer.alloc(16);
      const screen = Buffer.alloc(40), state = Buffer.alloc(72);
      screen.writeUInt32LE(screen.length);
      state.writeUInt32LE(state.length);
      const scale = dpi(hwnd) / 96;
      if (!scale || !bounds(hwnd, frame) || !client(hwnd, content) ||
          !info(monitor(hwnd, 2), screen) || !gui(thread, state)) return null;
      return { frame:rect(frame), client:rect(content), work:rect(screen, 20), scale,
        moving:!!(state.readUInt32LE(4) & 2) }; // GUI_INMOVESIZE
    },
    apply(hwnd, box) {
      // Preserve activation, owner order and z-order.
      return eligible(hwnd) && !!position(hwnd, 0, box.x, box.y, box.width, box.height, 0x214);
    },
  };
};
