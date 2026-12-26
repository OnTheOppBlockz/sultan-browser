// Unencrypted copies being written to a folder you chose (a video or page export). They are noted here until they are
// complete, so if Sultan is cut off halfway, the next start removes the half-finished piece.
const fs = require('fs');
const path = require('path');

const OURS = /^\.sultan-export-\w{6}$|\.sultan-part$/; // never touches anything else, whatever the note says

module.exports = (note) => {
  let open = [];
  const save = () => { try { if (open.length) fs.writeFileSync(note(), JSON.stringify(open)); else fs.rmSync(note(), { force: true }); } catch { /* best effort */ } };
  return {
    begin(file) { open.push(file); save(); },
    end(file) { open = open.filter((f) => f !== file); save(); },
    clean() {
      let left = []; try { left = JSON.parse(fs.readFileSync(note(), 'utf8')); } catch { return; }
      open = (Array.isArray(left) ? left : []).filter((f) => {
        if (typeof f !== 'string' || !path.isAbsolute(f) || !OURS.test(path.basename(f))) return false;
        if (!fs.existsSync(path.dirname(f))) return true; // a USB stick that isn't plugged in: next time
        try { fs.rmSync(f, { recursive: true, force: true }); return false; } catch { return true; }
      });
      save();
    },
  };
};
