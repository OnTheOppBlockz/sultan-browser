// Original two-note cues. Only Sultan's own two windows load this script.
(() => {
  // Start Hz, end Hz, length in ms, peak gain, optional onset in ms.
  const cues = {
    newTab: [[494, 554, 84, .070], [740, 831, 94, .044, 28]],
    closeTab: [[659, 494, 80, .060], [415, 370, 68, .035, 19]],
    lock: [[370, 277, 110, .085], [247, 185, 90, .064, 54]],
    done: [[554, 554, 116, .072], [831, 831, 146, .060, 66]],
    blocked: [[294, 247, 60, .058], [294, 247, 60, .040, 71]],
    error: [[392, 330, 116, .065], [311, 262, 118, .050, 62]],
    toggle: [[640, 920, 43, .055], [1280, 1440, 28, .012]],
    hover: [[1175, 1245, 34, .010]],
    click: [[860, 680, 38, .042]],
    tab: [[660, 740, 48, .036]],
    open: [[415, 554, 86, .054]],
    close: [[554, 415, 69, .044]],
    key: [[1300, 970, 23, .019]],
  };
  let context, output, pending = null, generation = 0;
  const last = new Map(), active = new Set();
  const VOICE_LIMIT = 12;
  function release(voice, stop = false) {
    active.delete(voice);
    try { if (stop) voice.tone.stop(); } catch { /* already stopped */ }
    try { voice.tone.disconnect(); voice.envelope.disconnect(); } catch { /* graph no longer available */ }
  }
  function silence() {
    generation++;
    pending = null;
    if (output) { try { output.gain.value = 0; } catch { /* device gone */ } }
    for (const voice of active) release(voice, true);
  }
  function ensureContext() {
    if (context && context.state !== 'closed' && output) return true;
    silence();
    let next;
    try {
      next = new AudioContext();
      const gain = next.createGain();
      gain.connect(next.destination);
      context = next; output = gain;
      next.addEventListener('statechange', () => {
        if (context !== next || next.state === 'running') return;
        for (const voice of active) release(voice, true);
        if (next.state === 'closed') silence();
      });
      return true;
    } catch {
      try { next?.close()?.catch(() => {}); } catch { /* optional audio */ }
      context = output = null;
      return false;
    }
  }
  function emit(kind, level) {
    if (context.state !== 'running' || active.size + cues[kind].length > VOICE_LIMIT) return;
    const now = context.currentTime;
    output.gain.value = Math.min(1, level / 100);
    for (const [from, to, length, peak, offset = 0] of cues[kind]) {
      const start = now + offset / 1000, end = start + length / 1000;
      const tone = context.createOscillator(), envelope = context.createGain();
      const voice = { tone, envelope };
      active.add(voice);
      tone.onended = () => release(voice);
      try {
        tone.type = kind === 'key' || kind === 'lock' ? 'triangle' : 'sine';
        tone.frequency.setValueAtTime(from, start);
        tone.frequency.exponentialRampToValueAtTime(to, end);
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(peak, start + .004);
        envelope.gain.exponentialRampToValueAtTime(.0001, end);
        envelope.gain.linearRampToValueAtTime(0, end + .003);
        tone.connect(envelope).connect(output);
        tone.start(start);
        tone.stop(end + .004);
      } catch { release(voice, true); }
    }
  }
  function play(kind, level) {
    if (!Number.isFinite(level) || !(level > 0) || !Object.hasOwn(cues, kind)) return;
    const time = performance.now();
    const gap = { hover: 135, blocked: 600, error: 600, key: 30 }[kind] || 55;
    if (time - last.get(kind) < gap) return;
    last.set(kind, time);
    try {
      if (!ensureContext()) return;
      if (context.state === 'running') { pending = null; emit(kind, level); return; }
      // Never schedule into a stopped audio clock. Drop repeat events while the
      // device resumes, and discard cues that would arrive late or after mute.
      for (const voice of active) release(voice, true);
      if (pending) return;
      const attempt = { context, generation, time };
      pending = attempt;
      Promise.resolve(context.resume()).then(() => {
        if (pending !== attempt || generation !== attempt.generation || context !== attempt.context) return;
        pending = null;
        if (performance.now() - attempt.time <= 250) emit(kind, level);
      }).catch(() => { if (pending === attempt) pending = null; });
    } catch { pending = null; /* Audio is optional. A missing device cannot block a command. */ }
  }

  // The main window is destroyed immediately on locking. Hand a single short-lived
  // cue to the arriving window, without holding the lock open or touching auth.
  const key = 'sultan-manual-lock-cue';
  function queueLock(level) {
    try {
      if (level > 0) localStorage.setItem(key, JSON.stringify([Date.now(), level]));
      else localStorage.removeItem(key);
    } catch { /* storage disabled */ }
  }
  if (location.pathname.endsWith('/lock.html')) {
    try {
      const cue = localStorage.getItem(key);
      localStorage.removeItem(key);
      if (cue) {
        const [at, level] = JSON.parse(cue);
        // The lock document can load just before its window receives focus.
        // Allow that first focus event, but never chime when returning later.
        const loaded = Date.now();
        const expires = Math.min(at + 5000, loaded + 750);
        const onFocus = () => {
          const now = Date.now();
          if (now >= loaded && now < expires && document.hasFocus()) play('lock', level);
        };
        if (Number.isFinite(at) && loaded >= at && loaded < expires) {
          if (document.hasFocus()) onFocus();
          else window.addEventListener('focus', onFocus, { once: true });
        }
      }
    } catch { /* no pending cue */ }
    return;
  }
  window.SultanSounds = { play, queueLock, silence };
})();

