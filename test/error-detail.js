'use strict';
// Preserve an error message and source location without dumping fixture objects.
function errorDetail(error, limit = 300) {
  const message = String(error?.message ?? error).replace(/\r?\n/g, ' ').slice(0, limit);
  const stack = String(error?.stack ?? '');
  const match = stack.match(/(?:^|[\\/])(test[\\/][^\s():]+\.(?:c?js|mjs)):(\d+):(\d+)/m);
  const fallback = stack.match(/\b([^\\/\s():]+\.(?:c?js|mjs)):(\d+):(\d+)/);
  const location = match || fallback;
  return (error?.name || 'Error') + ': ' + message +
    (location ? ' [' + location[1].replace(/\\/g, '/') + ':' + location[2] + ':' + location[3] + ']' : '');
}
module.exports = { errorDetail };
