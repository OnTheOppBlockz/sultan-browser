'use strict';
// Removable-volume simulation: move a real directory out of view, leave its
// empty mountpoint present, then reconnect. All data is synthetic.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const journal = require('../unfinished');
function fixture(work) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sultan-stage-volume-'));
  const volume = path.join(dir,'volume'), disconnected = path.join(dir,'disconnected');
  const note = () => path.join(dir,'unfinished.json');
  fs.mkdirSync(volume);
  const unplug = () => { fs.renameSync(volume,disconnected); fs.mkdirSync(volume); };
  const reconnect = () => { fs.rmdirSync(volume); fs.renameSync(disconnected,volume); };
  try { work({volume,note,unplug,reconnect}); } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
test('restart while volume is disconnected retains cleanup responsibility', () => fixture(f => {
  const stage = path.join(f.volume,'.sultan-part-'+'a'.repeat(32));
  fs.writeFileSync(stage,'synthetic stage');
  journal(f.note).begin(stage);
  f.unplug();
  journal(f.note).clean();
  assert.equal(fs.existsSync(f.note()),true);
  f.reconnect();
  journal(f.note).clean();
  assert.equal(fs.existsSync(stage),false);
  assert.equal(fs.existsSync(f.note()),false);
}));
test('aborting export on a disconnected volume retains note for next restart', () => fixture(f => {
  const ctx = {unfinished:journal(f.note)};
  const { FileSink } = require('../private-video-files')(ctx);
  const stage = new FileSink(path.join(f.volume,'normal.mp4'));
  stage.append(Buffer.from('synthetic stage'));
  stage.closeHandle();
  f.unplug();
  stage.abort();
  assert.equal(fs.existsSync(f.note()),true);
  f.reconnect();
  journal(f.note).clean();
  assert.equal(fs.existsSync(stage.tmp),false);
  assert.equal(fs.existsSync(f.note()),false);
}));
test('missing stage on original volume clears its note, but a replacement file is not removed',()=>fixture(f=>{
  const stage = path.join(f.volume,'.sultan-part-'+'b'.repeat(32));
  fs.writeFileSync(stage,'stage'); journal(f.note).begin(stage);
  fs.renameSync(stage,stage+'.old'); fs.writeFileSync(stage,'not Sultan’s file');
  journal(f.note).clean(); assert.equal(fs.readFileSync(stage,'utf8'),'not Sultan’s file');
  fs.unlinkSync(stage); journal(f.note).clean(); assert.equal(fs.existsSync(f.note()),false);
}));
