'use strict';

require('./main.js');

// The normal Chromium pop-out remains available without the Windows adapter.
if (process.platform === 'win32' && process.arch === 'x64') {
  require('./pip-window').install(require('electron'), () => require('./pip-win32')());
}
