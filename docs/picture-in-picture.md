# Picture-in-picture on Windows

Use **Alt+P** or the video’s pop-out button. Drag the native player near an edge and release it. Within 16 logical pixels it snaps to the usable desktop edge, leaving space for the taskbar. Move farther away to leave it wherever you like.

Resize the player, let it settle, then close and reopen it. Sultan keeps only its width and height in local shell storage. It uses the current display’s scale and work area. Clearing the shell’s local storage forgets the size.

## Review checklist

- Run `node test/pip-window.js <path-to-chromium>` for the controller, storage and local canvas video tests.
- On a Windows x64 desktop with the project dependencies installed, run `node_modules\.bin\electron.cmd test\pip-native.js`. It opens an isolated Electron window and a local canvas video. The test uses a temporary profile, exercises real window discovery, moves and resizes its own player and checks the next opening. Remove the printed temporary profile after Electron exits.
- In the packaged browser try both entry points. Check each corner, a drag beyond the threshold, a monitor left of the primary screen, 125% and 150% scaling, disconnecting a display, reopening after restart, locking and boss mode. Check that the normal window keeps focus and sign-in windows stay put.

## Scope

Chromium owns video playback. The Windows x64 adapter uses Koffi to call Windows APIs on Sultan’s UI thread. It excludes Electron windows and requires a unique visible topmost Chromium widget matching the trusted PiP event’s size. If detection or native loading fails, Chromium keeps its normal behavior. Other platforms keep Chromium’s default placement. Windows or Chromium may enforce further size constraints.
